import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {faceAttendanceFeedback} from '../../utils/faceAttendanceFeedback';
import OfflineReadiness from "../../components/attendance/OfflineReadiness";
import StudentAttendanceRecords from "../../components/attendance/StudentAttendanceRecords";
// src/screens/student/AttendanceScreen.tsx
// Streamlined: server-side face matching + location. No session code entry.

import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Alert,
  ActivityIndicator,
  StatusBar,
} from "react-native";
import { Camera, useCameraPermission } from "react-native-vision-camera";
import * as Location from "expo-location";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";

import { api } from "../../api/client";
import { useAuth } from "../../contexts/AuthContext";
import { submitCheckIn } from "../../lib/offline/faceCheckIn";
import { useFaceOfflineState } from "../../lib/offline/faceSync";
import {
  cacheActiveSession,
  clearCachedSession,
  getCachedSession,
} from "../../lib/offline/faceStore";
import { useFaceRecognition } from "../../hooks/useFaceRecognition";
import { colors, spacing, typography } from "../../styles";

import {
  LocationService,
  getAccurateLocation,
  describeLocationFailure,
} from "../../services/LocationService";

interface AttendanceSession {
  id: number;
  component: string;
  course: string;
  section: string;
  description: string;
  start_time: string;
  status: "active" | "closed";
  require_location?: boolean;
  latitude?: number | null;
  longitude?: number | null;
  geofence_radius?: number;
}

interface AttendanceLog {
  id: number;
  session_id: number;
  session: AttendanceSession;
  check_in_at: string;
  status: string;
}

const AttendanceScreen: React.FC = ({ navigation }: any) => {
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const { user } = useAuth() as any;
  const offlineState = useFaceOfflineState(user?.id);
  const { hasPermission, requestPermission } = useCameraPermission();

  const [isScanning, setIsScanning] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [sessionValidation, setSessionValidation] = useState<{
    isValid: boolean;
    message: string;
    canCheckIn: boolean;
    session?: AttendanceSession;
  }>({ isValid: false, message: "", canCheckIn: false });

  useEffect(() => {
    if (!hasPermission) requestPermission();
  }, [hasPermission]);

  const {
    data: history,
    isLoading,
    refetch,
  } = useQuery<AttendanceLog[]>({
    queryKey: ["student", "attendance", "history"],
    queryFn: async () => ((await api.get("/attendance/my-history")).data.data || []).map((log: AttendanceLog & { attendance_mark?: string; review_status?: string }) => ({ ...log, status: log.review_status === "pending" ? "pending" : log.review_status === "rejected" ? "rejected" : log.attendance_mark || log.status })),
  });

  // Auto-detect active broadcast from any of the student's classes
  useEffect(() => {
    let cancelled = false;

    const detectActiveSession = async () => {
      try {
        const classesRes = await api.get("/student/classes");
        const classes = classesRes.data.data || [];

        for (const cls of classes) {
          try {
            const res = await api.post(
              "/attendance/check-active-broadcast",
              { class_id: cls.id },
            );
            if (res.data.has_active_broadcast && res.data.session_id) {
              const sessionRes = await api.get(
                `/attendance/sessions/${res.data.session_id}`,
              );
              if (cancelled) return;
              cacheActiveSession(sessionRes.data.data).catch(() => {});
              setSessionValidation({
                isValid: true,
                message: `Active session detected for ${cls.name}`,
                canCheckIn: true,
                session: sessionRes.data.data,
              });
              return;
            }
          } catch (err: any) {
            if (err.response?.status !== 429) {
              // silent
            }
          }
        }

        if (!cancelled) {
          clearCachedSession().catch(() => {}); // server says nothing is active
          setSessionValidation({
            isValid: false,
            message: "No active session right now",
            canCheckIn: false,
          });
        }
      } catch (err: any) {
        if (!err.response) {
          // Offline: fall back to the last session the server told us about.
          const cached = await getCachedSession();
          if (!cancelled && cached) {
            setSessionValidation({
              isValid: true,
              message: "Offline · using your last known active session",
              canCheckIn: true,
              session: cached,
            });
            return;
          }
        }
        if (err.response?.status !== 429) {
          console.warn("detectActiveSession error:", err.message);
        }
      }
    };

    detectActiveSession();
    const intervalId = setInterval(detectActiveSession, 30000);

    return () => {
      cancelled = true;
      clearInterval(intervalId);
    };
  }, []);

  const handleEmbedding = async (embedding: Float32Array) => {
  if (isProcessing || !sessionValidation.session) return;
  const capturedAt=Date.now();
  setIsProcessing(true);

  try {
    let latitude: number | undefined;
    let longitude: number | undefined;
    let accuracy: number | undefined;

    if (sessionValidation.session.require_location) {
      const loc = await getAccurateLocation({
        targetAccuracy: 10,
        maxAcceptable: 25,
        timeoutMs: 20000,
          geofenceRadius: Number(sessionValidation.session?.geofence_radius) || undefined,
      });

      if (!loc.ok) {
        Alert.alert(
          "Location Problem",
          describeLocationFailure(loc.reason, loc.accuracy),
        );
        return;
      }

      latitude = loc.latitude;
      longitude = loc.longitude;
      accuracy = loc.accuracy;
    }

      const session: any = sessionValidation.session;
      // NOTE: original code sent session.id as class_id. The modal uses
      // sessionData.class_id, so prefer that and keep the old value as fallback.
      const response = await submitCheckIn({
        capturedAt,
        userId: user?.id,
        classId: session.class_id ?? session.id,
        sessionId: session.id,
        embedding,
        session,
        location:
          latitude !== undefined && longitude !== undefined
            ? { latitude, longitude, accuracy }
            : undefined,
      });

      if(response?.queued===true){
        setIsScanning(false);
        Alert.alert("Pending verification","Your scan is stored on this phone. The server must verify your identity before attendance can be accepted.");
        return;
      }
      if (response?.match === true) {
        queryClient.invalidateQueries({
          queryKey: ["student", "attendance", "history"],
        });
        Alert.alert(
          response.queued ? "Saved offline" : "Success",
          response.queued ? "Face matched locally. Attendance will sync when online." : "Face matched. Check-in recorded.",
          [
            {
              text: "OK",
              onPress: () => {
                setIsScanning(false);
                setSessionValidation({
                  isValid: false,
                  message: "No active session right now",
                  canCheckIn: false,
                });
              },
            },
          ],
        );
        return;
      }

      const locStatus = response?.location_status;
      if (locStatus?.enabled && locStatus.within === false) {
        Alert.alert(
          "Outside Attendance Zone",
          response.message ||
          `You are ${Math.round(
            Number(locStatus.distance ?? 0),
          )}m away. Please move within ${locStatus.radius ?? 100}m.`,
        );
        return;
      }

      Alert.alert(
        "Not Recognized",
        faceAttendanceFeedback(response,user),
      );
    } catch (err: any) {
      Alert.alert(
        "Check-in Failed",
        err?.response?.data?.message || err?.message || "Try again.",
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const [previewSize,setPreviewSize] = useState({width:0,height:0});
  const { device, frameOutput, livenessPrompt } = useFaceRecognition({
    mode: "recognize",
    captureOwner: user?.id,
    previewSize,
    autoScan: isScanning,
    minIntervalMs: 700,
    onEmbedding: handleEmbedding,
  });

  const getStatusColor = (s: string) =>
    s === "present"
      ? colors.green[500]
      : s === "late"
        ? colors.yellow[500]
        : s === "absent"
          ? colors.red[500]
          : colors.gray[500];

  if (isScanning) {
    return (
      <View style={styles.container} onLayout={event => setPreviewSize(event.nativeEvent.layout)}>
        <StatusBar barStyle="light-content" />
        {device && (
          <Camera
            style={StyleSheet.absoluteFill}
            device={device}
            isActive={isScanning}
            outputs={[frameOutput]} resizeMode="cover"
          />
        )}
        <View style={styles.scanFrameWrap} pointerEvents="none">
          <View style={styles.scanFrame} />
        </View>

        <View style={[styles.scanHud,{paddingTop:insets.top+8}]}>
        <View style={styles.scanTopBar}>
          <TouchableOpacity
            onPress={() => setIsScanning(false)}
            disabled={isProcessing}
          >
            <Ionicons name="close" size={26} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.scanTopTitle}>Verify Face</Text>
          <View style={{ width: 26 }} />
        </View>

        <ScrollView style={{maxHeight: Math.max(96,(previewSize.height-320)/2-insets.top-80)}} contentContainerStyle={styles.scanMessage}>
          {isProcessing ? (
            <View style={{alignItems:"center",gap:8}}><ActivityIndicator size="small" color="#fff" /><Text style={styles.scanPromptText}>Checking your face and attendance…</Text></View>
          ) : (
            <Text accessibilityLiveRegion="polite" style={styles.scanPromptText}>
              {livenessPrompt}
            </Text>
          )}
        </ScrollView>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <ScrollView
        refreshControl={
          <RefreshControl refreshing={isLoading} onRefresh={refetch} />
        }
      >
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Attendance</Text>
        </View>

        <View style={styles.checkinCard}>
          <Text style={styles.cardTitle}>Live Attendance</Text>
          <Text style={styles.cardSubtitle}>
            {sessionValidation.canCheckIn
              ? sessionValidation.message
              : "Waiting for your instructor to start a session…"}
          </Text>

          <TouchableOpacity
            style={[
              styles.scanButton,
              (!sessionValidation.canCheckIn || !hasPermission) &&
              styles.scanButtonDisabled,
            ]}
            onPress={() => setIsScanning(true)}
            disabled={!sessionValidation.canCheckIn || !hasPermission}
          >
            <Ionicons name="scan" size={20} color="#fff" />
            <Text style={styles.scanButtonText}>Scan Face</Text>
          </TouchableOpacity>

          {(offlineState.pending > 0 || offlineState.rejected > 0) && (
            <Text style={styles.syncNote}>
              {offlineState.pending > 0
                ? `${offlineState.pending} check-in(s) waiting to sync`
                : ""}
              {offlineState.pending > 0 && offlineState.rejected > 0 ? " · " : ""}
              {offlineState.rejected > 0
                ? `${offlineState.rejected} rejected by server`
                : ""}
            </Text>
          )}
        </View>

        <View style={styles.historySection}>
          <Text style={styles.historyTitle}>History</Text>
          {history?.length === 0 ? (
            <Text style={styles.emptyText}>No attendance records yet</Text>
          ) : (
            history?.slice(0, 15).map((log) => (
              <View key={log.id} style={styles.historyItem}>
                <View>
                  <Text style={styles.historyCode}>
                    Session #{log.session_id}
                  </Text>
                  <Text style={styles.historyDesc}>
                    {log.session?.description || "Attendance"}
                  </Text>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <View
                    style={[
                      styles.historyDot,
                      { backgroundColor: getStatusColor(log.status) },
                    ]}
                  />
                  <Text style={styles.historyTime}>
                    {log.check_in_at ? new Date(log.check_in_at).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    }) : log.status}
                  </Text>
                </View>
              </View>
            ))
          )}
        </View>
        <OfflineReadiness/>
        <StudentAttendanceRecords/>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.gray[50] },
  header: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl,
    paddingBottom: spacing.md,
    backgroundColor: "#fff",
  },
  headerTitle: { ...typography.h2, color: colors.navy[900] },
  checkinCard: {
    backgroundColor: "#fff",
    margin: spacing.lg,
    padding: spacing.lg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.gray[200],
  },
  cardTitle: { ...typography.h3, color: colors.navy[900] },
  cardSubtitle: {
    ...typography.bodySmall,
    color: colors.gray[500],
    marginTop: 4,
    marginBottom: spacing.md,
  },
  scanButton: {
    flexDirection: "row",
    gap: 6,
    backgroundColor: colors.primary[500],
    paddingHorizontal: spacing.md,
    minHeight: 48,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  scanButtonDisabled: { opacity: 0.5 },
  syncNote: {
    ...typography.caption,
    color: colors.gray[500],
    marginTop: spacing.sm,
    textAlign: "center",
  },
  scanButtonText: { color: "#fff", fontWeight: "600" },
  historySection: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xl,
  },
  historyTitle: {
    ...typography.h3,
    color: colors.navy[900],
    marginBottom: spacing.sm,
  },
  historyItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.gray[100],
  },
  historyCode: {
    ...typography.bodySmall,
    fontWeight: "600",
    color: colors.navy[900],
  },
  historyDesc: { ...typography.caption, color: colors.gray[500] },
  historyDot: { width: 8, height: 8, borderRadius: 4 },
  historyTime: { ...typography.caption, color: colors.gray[400], marginTop: 4 },
  emptyText: {
    ...typography.bodySmall,
    color: colors.gray[400],
    textAlign: "center",
    paddingVertical: spacing.lg,
  },
  scanHud: {position:"absolute",top:0,left:0,right:0,zIndex:2,paddingHorizontal:16,paddingBottom:8},
  scanTopBar: {
    paddingBottom: spacing.md,
    paddingHorizontal: spacing.md,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.5)",
  },
  scanTopTitle: { color: "#fff", fontWeight: "600", fontSize: 16 },
  scanFrameWrap: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },
  scanFrame: {
    width: 260,
    height: 320,
    borderRadius: 160,
    borderWidth: 3,
    borderColor: "rgba(255,255,255,0.85)",
  },
  scanMessage: {
    padding: 14,
    marginTop: 8,
    borderRadius: 16,
    backgroundColor: "rgba(0,0,0,0.85)",
    alignItems: "center",
  },
  scanPromptText: { color: "#fff", fontSize: 17,lineHeight:24,textAlign:"center",fontWeight:"600" },
});

export default AttendanceScreen;
