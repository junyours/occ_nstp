import {FACE_PIPELINE_VERSION} from '../ml/facePipeline';
import {resolveApiEndpoint} from './apiEndpoint';
import {authEvents,AUTH_SESSION_EVENT} from "../lib/authEvents";
import { getAuthSnapshot } from '../lib/offline/account';
// src/api/client.ts
import axios, { type AxiosRequestConfig } from "axios";
import type { User, AttendanceLog } from '../types';
import * as SecureStore from "expo-secure-store";
import NetInfo from "@react-native-community/netinfo";
import {
  queueMutation,
  serializeFormData,
} from "../lib/offline/outbox";

const API_URL = resolveApiEndpoint(process.env.EXPO_PUBLIC_API_URL);

const api = axios.create({
  baseURL: API_URL,
  headers: {
    "Content-Type": "application/json",
    Accept: "application/json",
  },
  timeout: 30000,
});

// ============================================================
// Request interceptor â€” add auth token
// ============================================================
api.interceptors.request.use(
  async (config) => {
    if (!API_URL) throw Object.assign(new Error('This app is missing its server connection settings. Please install the updated APK.'), {code:'API_CONFIGURATION_ERROR'});
    try {
      const token = await SecureStore.getItemAsync("token");
      if (token && !config.headers.Authorization) {
        config.headers.Authorization = `Bearer ${token}`;
      }
    } catch (error) {
      console.error("Error getting token:", error);
    }
    return config;
  },
  (error) => {
    console.error("Request interceptor error:", error);
    return Promise.reject(error);
  },
);

// ============================================================
// Response interceptor â€” log errors
// ============================================================
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const url = error.config?.url ?? "unknown";
    const status = error.response?.status;

    console.log(`ðŸš¨ API ERROR [${status}] ${url}`, {
      method: error.config?.method,
      data: error.response?.data,
      tokenSent: !!error.config?.headers?.Authorization,
    });

    const publicAuth=/^\/(?:login|admin\/login|register|password\/)/.test(url);
    const expired=status===401 && /^(Unauthenticated\.?|Unauthorized)$/i.test(error.response?.data?.message??'');
    if(!publicAuth && (expired || error.response?.data?.code==='PASSWORD_CHANGE_REQUIRED')) {
      const auth=await getAuthSnapshot();
      if(auth && String(error.config?.headers?.Authorization??'')===`Bearer ${auth.token}`)authEvents.emit(AUTH_SESSION_EVENT,{...auth,kind:expired?'expired':'password_required'});
    }
    return Promise.reject(error);
  },
);

// ============================================================
// OFFLINE-AWARE MUTATION HELPER
// ============================================================
export async function mutateWithQueue(
  url: string,
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  options: {
    body?: any;
    formData?: FormData;
    label?: string;
    tag?: string;
    headers?: Record<string, string>;
  } = {},
): Promise<any> {
  const authSnapshot = await getAuthSnapshot();
  const state = await NetInfo.fetch();
  const online = !!state.isConnected && state.isInternetReachable !== false;

  const doFetch = async () => {
    const token = authSnapshot?.token;
    const h: Record<string, string> = {
      Accept: "application/json",
      ...(options.headers || {}),
    };
    if (token) h["Authorization"] = `Bearer ${token}`;

    let body: any = undefined;
    if (options.formData) {
      body = options.formData;
    } else if (options.body !== undefined) {
      h["Content-Type"] = "application/json";
      body = JSON.stringify(options.body);
    }

    const fullUrl = url.startsWith("http") ? url : `${API_URL}${url}`;
    return fetch(fullUrl, { method, headers: h, body });
  };

  if (online) {
    try {
      const res = await doFetch();

      if (res.status === 401) {
        if(authSnapshot)authEvents.emit(AUTH_SESSION_EVENT,{...authSnapshot,kind:"expired"});
        const err: any = new Error("Unauthorized");
        err.response = { status: 401 };
        throw err;
      }

      if (res.ok) {
        return res.json().catch(() => ({}));
      }

      const errorBody = await res.json().catch(() => ({}));
      const err: any = new Error(errorBody.message || `HTTP ${res.status}`);
      err.response = { status: res.status, data: errorBody };
      throw err;
    } catch (err: any) {
      const status = err?.response?.status;
      const isNetworkError =
        !status ||
        err instanceof TypeError ||
        /network|fetch/i.test(err?.message || "");
      if (!isNetworkError) throw err;
      // fall through to queue
    }
  }

  // Queue it â€” may throw QUEUE_FULL
  const id = await queueMutation({
    ownerId: authSnapshot?.userId,
    url,
    method,
    body: options.body,
    formData: options.formData
      ? serializeFormData(options.formData)
      : undefined,
    tag: options.tag || "generic",
    label: options.label,
  });

  return {
    success: true,
    queued: true,
    offline: !online,
    queue_id: id,
    message: online
      ? "Network error â€” change queued for retry."
      : "You're offline â€” change queued and will sync automatically.",
  };
}

// ============================================================
// Types
// ============================================================
interface AttendanceSession {
  id: number;
  component?: "cwts" | "rotc" | "lts";
  course?: string;
  section?: string;
  description?: string;
  start_time: string;
  end_time?: string;
  status: "active" | "closed";
  faculty_id?: number;
  faculty?: User;
  logs?: AttendanceLog[];
  require_location?: boolean;
  latitude?: number | null;
  longitude?: number | null;
  geofence_radius?: number;
}

export interface CheckInPayload {
  event_type?:'time_in'|'time_out';
  clock_suspect?:boolean;
  session_version?:number;
  class_id: number;
  session_id?: number;
  captured_at?: string;
  client_id?: string;
  offline?: boolean;
  embedding: number[];
  pipeline_version?: string;
  latitude?: number;
  longitude?: number;
  accuracy?: number;
}

export interface CheckInResponse {
  verified?: boolean;
  verification_policy?: string;
  match: boolean;
  message: string;
  confidence: number;
  data?: any;
  location_status?: {
    enabled: boolean;
    within?: boolean;
    distance?: number | null;
    radius?: number;
    venue_lat?: number | null;
    venue_lng?: number | null;
  };
}

// ============================================================
// Low-level client
// ============================================================
export const apiClient = {
  get: async <T = any>(url: string, params?: any): Promise<T> => {
    const response = await api.get<T>(url, { params });
    return response.data;
  },

  post: async <T = any>(url: string, data?: any): Promise<T> => {
    const response = await api.post<T>(url, data);
    return response.data;
  },

  put: async <T = any>(url: string, data?: any): Promise<T> => {
    const response = await api.put<T>(url, data);
    return response.data;
  },

  patch: async <T = any>(url: string, data?: any): Promise<T> => {
    const response = await api.patch<T>(url, data);
    return response.data;
  },

  delete: async <T = any>(url: string, data?: unknown): Promise<T> => {
    const response = await api.delete<T>(url, data === undefined ? undefined : { data });
    return response.data;
  },

  upload: async <T = any>(
    url: string,
    formData: FormData,
    onProgress?: (progress: number) => void,
  ): Promise<T> => {
    const response = await api.post<T>(url, formData, {
      headers: { "Content-Type": "multipart/form-data" },
      onUploadProgress: (progressEvent) => {
        if (onProgress && progressEvent.total) {
          const progress = (progressEvent.loaded / progressEvent.total) * 100;
          onProgress(progress);
        }
      },
    });
    return response.data;
  },

  download: async (url: string, params?: any): Promise<Blob> => {
    const response = await api.get(url, {
      params,
      responseType: "blob",
    });
    return response.data;
  },
};

// ============================================================
// AUTH API
// ============================================================
export const authApi = {
  login: async (credential: string, password: string, role?: string) => {
    const isStudent = role !== "faculty" && role !== "admin";
    const endpoint = isStudent ? "/login" : "/admin/login";

    const payload = isStudent
      ? { student_id: credential, password }
      : { email: credential, password };

    const response = await api.post(endpoint, payload);
    const { access_token, token, user } = response.data;
    const authToken = access_token || token;

    await SecureStore.setItemAsync("token", authToken);
    await SecureStore.setItemAsync("user", JSON.stringify(user));

    return { token: authToken, user };
  },

  register: async (data: {
    first_name: string;
    last_name: string;
    email: string;
    password: string;
    student_id: string;
    course?: string;
    year_level?: number;
    section?: string;
  }) => {
    const response = await api.post("/register", data);
    const { token, user } = response.data;
    await SecureStore.setItemAsync("token", token);
    await SecureStore.setItemAsync("user", JSON.stringify(user));
    return { token, user };
  },

  logout: async () => {
    try {
      await api.post("/logout");
    } catch (error) {
      // Ignore logout errors
    } finally {
      await SecureStore.deleteItemAsync("token");
      await SecureStore.deleteItemAsync("user");
      delete api.defaults.headers.Authorization;
    }
  },

  checkEmail: async (email: string): Promise<any> => {
    const response = await api.post("/check-email", { email });
    return response.data;
  },

  checkContactNumber: async (contactNumber: string): Promise<any> => {
    const response = await api.post("/check-contact-number", {
      contact_number: contactNumber,
    });
    return response.data;
  },

  getCurrentUser: async () => {
    const userStr = await SecureStore.getItemAsync("user");
    return userStr ? JSON.parse(userStr) : null;
  },

  getToken: async () => {
    return await SecureStore.getItemAsync("token");
  },

  isAuthenticated: async () => {
    const token = await SecureStore.getItemAsync("token");
    return !!token;
  },

  sendOtp: async (email: string): Promise<any> => {
    const response = await api.post("/password/send-otp", { email });
    return response.data;
  },

  verifyOtp: async (email: string, otp: string): Promise<any> => {
    const response = await api.post("/password/verify-otp", { email, otp });
    return response.data;
  },

  resetPassword: async (
    email: string,
    resetToken: string,
    newPassword: string,
    newPasswordConfirmation: string,
  ): Promise<any> => {
    const response = await api.post("/password/reset", {
      email,
      reset_token: resetToken,
      new_password: newPassword,
      new_password_confirmation: newPasswordConfirmation,
    });
    return response.data;
  },

  resendOtp: async (email: string): Promise<any> => {
    const response = await api.post("/password/resend-otp", { email });
    return response.data;
  },

  changePassword: async (
    currentPassword: string,
    newPassword: string,
    newPasswordConfirmation: string,
  ): Promise<any> => {
    const token = await SecureStore.getItemAsync("token");
    const response = await api.post(
      "/change-password",
      {
        current_password: currentPassword,
        new_password: newPassword,
        new_password_confirmation: newPasswordConfirmation,
      },
      { headers: { Authorization: `Bearer ${token}` } },
    );
    return response.data;
  },

  changePasswordFirstLogin: async (
  currentPassword: string,
  newPassword: string,
  newPasswordConfirmation: string,
): Promise<any> => {
  const response = await api.post("/change-password-first-login", {
    current_password: currentPassword,
    new_password: newPassword,
    new_password_confirmation: newPasswordConfirmation,
  });
  return response.data;
},
};

// ============================================================
// STUDENT API
// ============================================================
export const studentApi = {

  // Dashboard
  getDashboard: () => apiClient.get("/student/dashboard"),
  checkIn: async (payload: CheckInPayload, config?: AxiosRequestConfig): Promise<CheckInResponse> =>
    (await api.post<CheckInResponse>("/attendance/checkin", payload, config)).data,

  // Profile
  getProfile: () => apiClient.get("/student/profile"),
  updateProfile: (data: any) =>
    mutateWithQueue("/student/profile", "PUT", {
      body: data,
      label: "Update profile",
      tag: "profile-update",
    }),

  // Profile photo (must go live â€” no offline queue)
  uploadProfilePhoto: (
    formData: FormData,
    onProgress?: (progress: number) => void,
  ) => apiClient.upload("/student/profile/photo", formData, onProgress),
  deleteProfilePhoto: () => apiClient.delete("/student/profile/photo"),

  registerFace: (faceImage: string) =>
    apiClient.post("/student/register-face", { face_image: faceImage }),

  // Student password endpoints
  requestOtp: () => apiClient.post("/student/request-otp"),
  changePassword: (data: {
    otp: string;
    new_password: string;
    new_password_confirmation: string;
  }) => apiClient.post("/student/change-password", data),

  // Documents
  getDocuments: () => apiClient.get("/student/documents"),
  uploadDocument: (
    formData: FormData,
    onProgress?: (progress: number) => void,
  ) =>
    mutateWithQueue("/student/documents", "POST", {
      formData,
      label: "Upload document",
      tag: "student-doc-upload",
    }),
  deleteDocument: (id: number) =>
    mutateWithQueue(`/student/documents/${id}`, "DELETE", {
      label: `Delete document ${id}`,
      tag: "student-doc-delete",
    }),

  // Certificates
  getCertificates: () => apiClient.get("/student/certificates"),
  downloadCertificate: (id: number) =>
    apiClient.download(`/student/certificates/${id}/download`),

  // Activities
  getActivities: () => apiClient.get("/student/activities"),
  registerActivity: (id: number) =>
    mutateWithQueue(`/student/activities/${id}/register`, "POST", {
      label: `Register for activity #${id}`,
      tag: "activity-register",
    }),

  // Attendance
  getAttendanceHistory: () => apiClient.get("/attendance/my-history"),

  // Announcements
  getAnnouncements: () => apiClient.get("/student/announcements"),

  // Notifications
  getNotifications: (page: number = 1) =>
    apiClient.get(`/student/notifications?page=${page}`),
  markNotificationRead: (id: number) =>
    mutateWithQueue(`/student/notifications/${id}/read`, "POST", {
      label: `Mark notification ${id} read`,
      tag: "notif-read",
    }),
  markAllNotificationsRead: () =>
    mutateWithQueue("/student/notifications/read-all", "POST", {
      label: "Mark all notifications read",
      tag: "notif-read-all",
    }),
  getUnreadCount: () => apiClient.get("/student/notifications/unread-count"),

  // Classes
  getMyClasses: () => apiClient.get("/student/classes"),
  getClassMaterials: (classId: number) =>
    apiClient.get(`/student/classes/${classId}/materials`),
  downloadMaterial: (materialId: number) =>
    apiClient.download(`/student/materials/${materialId}/download`),

  // Component Change
  getComponentRequests: () => apiClient.get("/student/component-requests"),
  requestComponentChange: (data: { to_component: string; reason: string }) =>
    mutateWithQueue("/student/request-component-change", "POST", {
      body: data,
      label: `Request ${data.to_component.toUpperCase()} change`,
      tag: "component-change",
    }),
  cancelComponentRequest: (id: number) =>
    mutateWithQueue(`/student/component-requests/${id}`, "DELETE", {
      label: `Cancel component request #${id}`,
      tag: "component-cancel",
    }),

  startTracking: (activityId: number) =>
    apiClient.post(`/student/activity/${activityId}/start-tracking`),
  stopTracking: (activityId: number) =>
    apiClient.post(`/student/activity/${activityId}/stop-tracking`),
  updateLocation: (data: {
    latitude: number;
    longitude: number;
    accuracy?: number;
    activity_id: number;
    location_source?: string;
  }) => apiClient.post("/student/location/update", data),
  getTrackingStatus: (activityId: number) =>
    apiClient.get(`/student/activity/${activityId}/tracking-status`),
};

// ============================================================
// FACULTY API
// ============================================================
export const facultyApi = {
  getDashboard: () => apiClient.get("/faculty/dashboard"),

  getStudents: (search?: string) => {
    const params = search ? `?search=${encodeURIComponent(search)}` : "";
    return apiClient.get(`/faculty/students${params}`);
  },
  getStudent: (id: number) => apiClient.get(`/faculty/students/${id}`),

  getClasses: () => apiClient.get("/faculty/classes"),
  getClass: (id: number) => apiClient.get(`/faculty/class/${id}`),
  createClass: (data: any) => apiClient.post("/faculty/classes", data),
  updateClass: (id: number, data: any) =>
    apiClient.put(`/faculty/classes/${id}`, data),
  archiveClass: (id: number) =>
    apiClient.patch(`/faculty/classes/${id}/archive`),
  getClassStudents: (id: number) =>
    apiClient.get(`/faculty/classes/${id}/students`),

  getMaterials: (classId: number) =>
    apiClient.get(`/faculty/classes/${classId}/materials`),
  uploadMaterial: (classId: number, formData: FormData) =>
    apiClient.upload(`/faculty/classes/${classId}/materials`, formData),
  updateMaterial: (id: number, data: any) =>
    apiClient.put(`/faculty/materials/${id}`, data),
  deleteMaterial: (id: number) => apiClient.delete(`/faculty/materials/${id}`),

  getAnnouncements: () => apiClient.get("/faculty/announcements"),
  createAnnouncement: (data: any) =>
    apiClient.post("/faculty/announcements", data),
  updateAnnouncement: (id: number, data: any) =>
    apiClient.put(`/faculty/announcements/${id}`, data),
  deleteAnnouncement: (id: number) =>
    apiClient.delete(`/faculty/announcements/${id}`),

  getActivities: () => apiClient.get("/activities"),
  createActivity: (data: any) => apiClient.post("/activities", data),
  updateActivity: (id: number, data: any) =>
    apiClient.put(`/activities/${id}`, data),
  deleteActivity: (id: number) => apiClient.delete(`/activities/${id}`),
  getActivityParticipants: (id: number) =>
    apiClient.get(`/activities/${id}/participants`),
  updateParticipantStatus: (
    activityId: number,
    participantId: number,
    status: string,
  ) =>
    apiClient.put(`/activities/${activityId}/participants/${participantId}`, {
      attendance_status: status,
    }),
  removeParticipant: (activityId: number, participantId: number) =>
    apiClient.delete(`/activities/${activityId}/participants/${participantId}`),

  getAttendanceSessions: () => apiClient.get("/attendance/sessions"),
  createAttendanceSession: (data: any) =>
    apiClient.post("/attendance/session", data),
  closeAttendanceSession: (id: number) =>
    apiClient.patch(`/attendance/session/${id}/close`),
  getSessionLogs: (sessionId: number) =>
    apiClient.get(`/attendance/session/${sessionId}/logs`),

  bulkUploadMaterials: async (classId: number, formData: FormData) => {
    const response = await api.post(
      `/faculty/classes/${classId}/materials/bulk`,
      formData,
      { headers: { "Content-Type": "multipart/form-data" } },
    );
    return response.data;
  },
};

// ============================================================
// ADMIN API
// ============================================================
export const adminApi = {
  getStats: () => apiClient.get("/dashboard/stats"),

  getStudents: (params?: any) => apiClient.get("/admin/students", params),
  getStudent: (id: number) => apiClient.get(`/admin/students/${id}`),
  createStudent: (data: any) => apiClient.post("/admin/students", data),
  updateStudent: (id: number, data: any) =>
    apiClient.put(`/admin/students/${id}`, data),
  deleteStudent: (id: number) => apiClient.delete(`/admin/students/${id}`),
  bulkDeleteStudents: (ids: number[]) =>
    apiClient.delete("/admin/students/bulk", { ids }),
  exportStudents: (params?: any) =>
    apiClient.download("/admin/students/export", params),
  getStudentStats: () => apiClient.get("/admin/students/stats"),

  getDocuments: (params?: any) => apiClient.get("/admin/documents", params),
  verifyDocument: (id: number, status: string, rejection_reason?: string) =>
    apiClient.put(`/admin/documents/${id}/verify`, {
      status,
      rejection_reason,
    }),

  getCertificates: () => apiClient.get("/admin/certificates"),
  getEligibleStudents: (search?: string) => {
    const params = search ? `?search=${encodeURIComponent(search)}` : "";
    return apiClient.get(`/admin/certificates/eligible-students${params}`);
  },
  generateCertificate: (data: any) =>
    apiClient.post("/admin/certificates/generate", data),
  batchGenerateCertificates: (data: any) =>
    apiClient.post("/admin/certificates/batch", data),

  getEnrollmentReport: () => apiClient.get("/admin/reports/compliance"),
  getDeficiencyReport: () => apiClient.get("/admin/reports/deficiency"),
  getAttendanceReport: (params: any) =>
    apiClient.get("/admin/reports/attendance", params),

  getAcademicYears: () => apiClient.get("/admin/academic-years"),
  createAcademicYear: (data: any) =>
    apiClient.post("/admin/academic-years", data),
  updateAcademicYear: (id: number, data: any) =>
    apiClient.put(`/admin/academic-years/${id}`, data),
  deleteAcademicYear: (id: number) =>
    apiClient.delete(`/admin/academic-years/${id}`),
  getCurrentAcademicYear: () => apiClient.get("/admin/academic-years/current"),

  getOfficeDocuments: (params?: any) =>
    apiClient.get("/office-documents", params),
  uploadOfficeDocument: (formData: FormData) =>
    apiClient.upload("/office-documents", formData),
  deleteOfficeDocument: (id: number) =>
    apiClient.delete(`/office-documents/${id}`),
};

// ============================================================
// SUPER ADMIN API
// ============================================================
export const superAdminApi = {
  getUsers: () => apiClient.get("/superadmin/users"),
  getUser: (id: number) => apiClient.get(`/superadmin/users/${id}`),
  createUser: (data: any) => apiClient.post("/superadmin/users", data),
  updateUser: (id: number, data: any) =>
    apiClient.put(`/superadmin/users/${id}`, data),
  deleteUser: (id: number) => apiClient.delete(`/superadmin/users/${id}`),
  toggleUserActive: (id: number, is_active: boolean) =>
    apiClient.patch(`/superadmin/users/${id}/toggle`, { is_active }),
  getStats: () => apiClient.get("/superadmin/stats"),
};

// ============================================================
// OCR API
// ============================================================
export const ocrApi = {
  saveOCR: (data: any) => apiClient.post("/documents/save-ocr", data),
  getOCRHistory: (documentId: number) =>
    apiClient.get(`/documents/${documentId}/ocr-history`),
  downloadOCR: (id: number) => apiClient.download(`/ocr-texts/${id}/download`),
  deleteOCR: (id: number) => apiClient.delete(`/ocr-texts/${id}`),
  getOCRStats: () => apiClient.get("/ocr-stats"),
};

// ============================================================
// BULLETIN API
// ============================================================
export const bulletinApi = {
  getBulletin: () => apiClient.get("/bulletin"),
  createBulletin: (data: any) => apiClient.post("/bulletin", data),
  updateBulletin: (id: number, data: any) =>
    apiClient.put(`/bulletin/${id}`, data),
  deleteBulletin: (id: number) => apiClient.delete(`/bulletin/${id}`),
};

// ============================================================
// SETTINGS API
// ============================================================
export const settingsApi = {
  getSettings: () => apiClient.get("/settings"),
  updateSettings: (data: any) => apiClient.put("/settings", data),
};

// ============================================================
// FACE API
// ============================================================
export const faceApi = {
  registerEmbeddings: async (embeddings: {
    front: Float32Array;
    left: Float32Array;
    right: Float32Array;
  }, config?: AxiosRequestConfig) => {
    const body = {
      pipeline_version: FACE_PIPELINE_VERSION,
      embeddings: {
        front: Array.from(embeddings.front),
        left: Array.from(embeddings.left),
        right: Array.from(embeddings.right),
      },
    };

    const response = await api.post("/student/face-embeddings", body, config);
    return response.data;
  },

  getFaceStatus: async (): Promise<{
    success: boolean;
    data: {
      has_face: boolean;
      registered_at: string | null;
      profile_photo_url: string | null;
      poses_count: number;
    };
  }> => {
    const response = await api.get("/student/face-status");
    return response.data;
  },

  clearFace: async () => {
    const response = await api.delete("/student/face-embeddings");
    return response.data;
  },
};

export { api, API_URL };
export default api;
