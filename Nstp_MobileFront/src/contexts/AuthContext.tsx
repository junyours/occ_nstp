import {loginErrorMessage} from "../utils/loginFeedback";
import {authEvents,AUTH_SESSION_EVENT,type AuthSessionEvent} from "../lib/authEvents";
import {getAuthSnapshot} from "../lib/offline/account";
import { LocationService } from "../services/LocationService";
// src/contexts/AuthContext.tsx
import React, { createContext, useState, useContext, useEffect } from "react";
import * as SecureStore from "expo-secure-store";
import { api } from "../api/client";
import { User } from "../types";
import { Alert } from "react-native";

export type LoginRole = "student" | "faculty";

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isSigningIn: boolean;
  isAuthenticated: boolean;
  /** True when the signed-in user must change their password before using the app */
  mustChangePassword: boolean;
  login: (
    credential: string,
    password: string,
    role: LoginRole,
  ) => Promise<void>;
  register: (data: RegisterData) => Promise<void>;
  logout: () => Promise<void>;
  updateUser: (user: User) => void;
  /** Force a fresh pull of the current user from the API */
  refreshUser: () => Promise<void>;
  /** Called after a successful first-login password change to clear the flag */
  clearMustChangePassword: () => void;
}

interface RegisterData {
  first_name: string;
  last_name: string;
  email: string;
  password: string;
  student_id: string;
  course?: string;
  year_level?: number;
  section?: string;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSigningIn, setIsSigningIn] = useState(false);

  // Derived — recomputed automatically whenever `user` changes
  const mustChangePassword = !!user?.must_change_password;
  const isAuthenticated = !!user;

  // ============================================================
  // BOOTSTRAP — restore session from SecureStore on app start
  // ============================================================
  useEffect(() => {
    loadUser();
  }, []);

  useEffect(()=>{
    let active=true;
    const handling=new Set<string>();
    const onSession=async(event:AuthSessionEvent)=>{
      if(handling.has(event.token))return;handling.add(event.token);
      try{
      const current=await getAuthSnapshot();if(!active||current?.token!==event.token||current.userId!==event.userId)return;
      if(event.kind==='password_required') {setUser(prev=>prev&&String(prev.id)===event.userId?{...prev,must_change_password:true}:prev);return;}
      await LocationService.clearCurrentActivity();
      const latest=await getAuthSnapshot();if(!active||latest?.token!==event.token)return;
      await SecureStore.deleteItemAsync('token');await SecureStore.deleteItemAsync('user');delete api.defaults.headers.Authorization;setUser(null);
      }catch{console.warn('Could not clear the expired session. Sign in again.');}
      finally{handling.delete(event.token);}
    };
    authEvents.on(AUTH_SESSION_EVENT,onSession);return()=>{active=false;authEvents.off(AUTH_SESSION_EVENT,onSession)};
  },[]);

  const loadUser = async () => {
    try {
      const token = await SecureStore.getItemAsync("token");
      const userStr = await SecureStore.getItemAsync("user");

      if (token && userStr) {
        const cachedUser: User = JSON.parse(userStr);

        // Immediately hydrate from cache so the UI can render
        setUser(cachedUser);
        api.defaults.headers.Authorization = `Bearer ${token}`;

        // Quietly refresh the user record in the background so that
        // any server-side changes (e.g. flag cleared by admin) sync.
        try {
          const response = await api.get("/me");
          const fresh: User = response.data.user;

          setUser(fresh);
          await SecureStore.setItemAsync("user", JSON.stringify(fresh));
        } catch (refreshError: any) {
          // 401 → token expired/revoked: log the user out cleanly
          if (refreshError?.response?.status === 401) {
            await SecureStore.deleteItemAsync("token");
            await SecureStore.deleteItemAsync("user");
            delete api.defaults.headers.Authorization;
            setUser(null);
          }
          // Otherwise keep the cached user and continue offline
        }
      }
    } catch (error) {
      console.error("Error loading user:", error);
    } finally {
      setIsLoading(false);
    }
  };

  // ============================================================
  // LOGIN — student (student_id) or faculty (email)
  // ============================================================
  const login = async (
    credential: string,
    password: string,
    role: LoginRole = "student",
  ) => {
    try {
      setIsSigningIn(true);

      const isStudent = role === "student";
      const endpoint = isStudent ? "/login" : "/admin/login";
      const payload = isStudent
        ? { student_id: credential.trim(), password }
        : { email: credential.trim().toLowerCase(), password };

      const response = await api.post(endpoint, payload);

      const { access_token, token, user: userData } = response.data;
      const authToken = access_token || token;

      if (!authToken) {
        throw new Error("No token received from server");
      }

      // Guard: role returned by the server must match the chosen tab
      if (role === "faculty" && userData?.role === "student") {
        throw new Error("This account is not a faculty account");
      }
      if (role === "student" && userData?.role !== "student") {
        throw new Error("This account is not a student account");
      }

      // Persist token + user
      await SecureStore.setItemAsync("token", authToken);
      await SecureStore.setItemAsync("user", JSON.stringify(userData));

      api.defaults.headers.Authorization = `Bearer ${authToken}`;
      setUser(userData);

      // Note: if `userData.must_change_password === true`, AppNavigator
      // will automatically render ChangePasswordFirstLoginScreen —
      // no special handling needed here.
    } catch (error: any) {
      throw new Error(loginErrorMessage(error, role === "student"));
    } finally {
      setIsSigningIn(false);
    }
  };

  // ============================================================
  // REGISTER — self-registration for students
  // ============================================================
  const register = async (data: RegisterData) => {
    try {
      setIsLoading(true);
      const response = await api.post("/register", data);
      const { token, user: userData } = response.data;

      if (!token) throw new Error("No token received from server");

      await SecureStore.setItemAsync("token", token);
      await SecureStore.setItemAsync("user", JSON.stringify(userData));

      api.defaults.headers.Authorization = `Bearer ${token}`;
      setUser(userData);

      Alert.alert("Success", "Registration successful!");
    } catch (error: any) {
      console.error("❌ Register error:", error);
      let errorMessage = "Registration failed";
      if (error.response?.data?.message) {
        errorMessage = error.response.data.message;
      } else if (error.response?.data?.errors) {
        const errors = Object.values(error.response.data.errors).flat();
        errorMessage = errors.join("\n");
      }
      Alert.alert("Registration Failed", errorMessage);
      throw error;
    } finally {
      setIsLoading(false);
    }
  };

  // ============================================================
  // LOGOUT
  // ============================================================
  const logout = async () => {
    await LocationService.clearCurrentActivity();
    try {
      await api.post("/logout");
    } catch (error) {
      // Ignore — the token may already be invalid
    } finally {
      await SecureStore.deleteItemAsync("token");
      await SecureStore.deleteItemAsync("user");
      delete api.defaults.headers.Authorization;
      setUser(null);
    }
  };

  // ============================================================
  // UPDATE USER — persists an updated user locally
  // ============================================================
  const updateUser = (updatedUser: User) => {
    setUser(updatedUser);
    SecureStore.setItemAsync("user", JSON.stringify(updatedUser));
  };

  // ============================================================
  // REFRESH USER — pulls the latest user from the API
  // ============================================================
  const refreshUser = async () => {
    try {
      const owner=await getAuthSnapshot();
      if(!owner)return;
      const response = await api.get("/me",{headers:{Authorization:`Bearer ${owner.token}`}});
      const fresh: User = response.data.user;
      const current=await getAuthSnapshot();
      if(!current||current.userId!==owner.userId||current.token!==owner.token||String(fresh?.id)!==owner.userId)return;
      setUser(fresh);
      await SecureStore.setItemAsync("user", JSON.stringify(fresh));
    } catch (error) {
      console.error("Failed to refresh user:", error);
    }
  };

  // ============================================================
  // CLEAR MUST_CHANGE_PASSWORD — convenience helper
  // ============================================================
  const clearMustChangePassword = () => {
    if (!user) return;
    const updated: User = {
      ...user,
      must_change_password: false,
    };
    setUser(updated);
    SecureStore.setItemAsync("user", JSON.stringify(updated));
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isSigningIn,
        isAuthenticated,
        mustChangePassword,
        login,
        register,
        logout,
        updateUser,
        refreshUser,
        clearMustChangePassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};