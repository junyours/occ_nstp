// src/components/navigation/AppNavigator.tsx
import React from "react";
import { View, ActivityIndicator, StyleSheet } from "react-native";
import { useAuth } from "../../contexts/AuthContext";
import AuthNavigator from "./AuthNavigator";
import StudentNavigator from "./StudentNavigator";
import FacultyNavigator from "./FacultyNavigator";
import ChangePasswordFirstLoginScreen from "../../screens/auth/ChangePasswordFirstLoginScreen";
import OfflineBanner from "../common/OfflineBanner";
import { colors } from "../../styles";

const AppNavigator = () => {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.gold[500]} />
      </View>
    );
  }

  // Not signed in → auth flow
  if (!user) {
    return (
      <View style={styles.container}>
        <OfflineBanner />
        <AuthNavigator />
      </View>
    );
  }

  // ✅ FORCED FIRST-LOGIN PASSWORD CHANGE
  if (user.must_change_password) {
    return (
      <View style={styles.container}>
        <OfflineBanner />
        <ChangePasswordFirstLoginScreen />
      </View>
    );
  }

  // Normal flow
  return (
    <View style={styles.container}>
      <OfflineBanner />
      {user.role === "faculty" ? <FacultyNavigator /> : <StudentNavigator />}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#FFFFFF" },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    paddingTop: 44,
  },
});

export default AppNavigator;