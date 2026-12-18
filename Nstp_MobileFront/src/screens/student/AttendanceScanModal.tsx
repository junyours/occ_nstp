import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {faceAttendanceFeedback} from '../../utils/faceAttendanceFeedback';
// src/screens/student/AttendanceScanModal.tsx
import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Modal,
  ActivityIndicator,
  ScrollView,
  TouchableOpacity,
  Alert,
} from "react-native";
import { Camera, useCameraPermission } from "react-native-vision-camera";
import { Ionicons } from "@expo/vector-icons";

import { useFaceRecognition } from "../../hooks/useFaceRecognition";
import { useAuth } from "../../contexts/AuthContext";
import { submitCheckIn } from "../../lib/offline/faceCheckIn";
import {
  LocationService,
  getAccurateLocation,
  describeLocationFailure,
} from "../../services/LocationService";
import { colors, spacing, typography } from "../../styles";
import { attendanceCache } from "../../utils/attendanceCache";

interface AttendanceScanModalProps {
  eventType?:"time_in"|"time_out";
  visible: boolean;
  sessionData: any;
  onSuccess: (log: any) => void;
  onClose: () => void;
  onError?: (message: string) => void;
}

type ScanStatus = "idle" | "scanning" | "processing" | "pending" | "success" | "failed";

const AttendanceScanModal: React.FC<AttendanceScanModalProps> = ({
  visible,
  eventType="time_in",
  sessionData,
  onSuccess,
  onClose,
  onError = (msg) => Alert.alert("Error", msg),
}) => {
  const permission = useCameraPermission();
  const insets = useSafeAreaInsets();
  const { user } = useAuth() as any;

  const [status, setStatus] = useState<ScanStatus>("idle");
  const [message, setMessage] = useState("Position your face in the frame");
  const [error, setError] = useState<string | null>(null);
  const [attempts, setAttempts] = useState(0);
  const [screenLight, setScreenLight] = useState(true);
  const lastSubmitRef = useRef(0);
  const isSubmittingRef = useRef(false);
  const captureContext = JSON.stringify([visible, user?.id, sessionData?.id, eventType]);
  const generationRef = useRef({ key: captureContext, active: visible });
  const timersRef = useRef(new Set<ReturnType<typeof setTimeout>>());
  // Invalidate before effects run so an old promise cannot update a new scan.
  if (generationRef.current.key !== captureContext) {
    generationRef.current = { key: captureContext, active: false };
  }
  const clearTimers = () => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current.clear();
  };
  const closeModal = () => {
    generationRef.current.active = false;
    clearTimers();
    onClose();
  };

  useEffect(() => {
    if (visible && !permission.hasPermission) {
      permission.requestPermission();
    }
  }, [visible, permission.hasPermission]);

  useEffect(() => {
    const generation = generationRef.current;
    generation.active = visible;
    clearTimers();
    isSubmittingRef.current = false;
    lastSubmitRef.current = 0;
    if (visible) {
      setStatus("scanning");
      setMessage("Position your face in the frame");
      setError(null);
      setAttempts(0);
      setScreenLight(true);
    }
    return () => {
      generation.active = false;
      clearTimers();
    };
  }, [captureContext]);

  const handleEmbedding = async (embedding: Float32Array) => {
    const generation = generationRef.current;
    const isCurrent = () => generationRef.current === generation && generation.active;
    if (!isCurrent() || generation.key !== captureContext || status !== "scanning") return;
    if (!sessionData?.class_id) return;
    if (isSubmittingRef.current) return;

    const now = Date.now();
    if (now - lastSubmitRef.current < 1500) return;
    lastSubmitRef.current = now;
    isSubmittingRef.current = true;
    const scheduleCurrent = (callback: () => void, delay: number) => {
      if (!isCurrent()) return;
      const timer = setTimeout(() => {
        timersRef.current.delete(timer);
        if (isCurrent()) callback();
      }, delay);
      timersRef.current.add(timer);
    };

    setStatus("processing");
    setMessage("Verifying your face…");

    try {
      // ============================================================
      // Acquire accurate location BEFORE calling the server
      // ============================================================
      let latitude: number | undefined;
      let longitude: number | undefined;
      let accuracy: number | undefined;

      if (sessionData?.require_location) {
        setMessage("Getting your location…");

        const loc = await getAccurateLocation({
          targetAccuracy: 10, // aim for a fresh, precise fix
          maxAcceptable: 25, // reject weak readings
          timeoutMs: 20000,
          geofenceRadius: Number(sessionData?.geofence_radius) || undefined,
        });
        if (!isCurrent()) return;

        if (!loc.ok) {
          const human = describeLocationFailure(loc.reason, loc.accuracy);
          setStatus("failed");
          setMessage("Location check failed");
          setError(human);
          setAttempts((a) => a + 1);

          // Longer cooldown for GPS failures — user needs to move
          scheduleCurrent(() => {
            setStatus("scanning");
            setMessage("Position your face in the frame");
            setError(null);
          }, 4000);
          return;
        }

        latitude = loc.latitude;
        longitude = loc.longitude;
        accuracy = loc.accuracy;

        if (loc.accuracy > 50) {
          // Warn but continue — server may still accept
          setMessage(`Low GPS accuracy (±${Math.round(loc.accuracy)}m)`);
        } else {
          setMessage("Verifying your face…");
        }
      }

      if (!isCurrent()) return;
      // Only a server decision can accept identity and attendance.
      const response = await submitCheckIn({
        eventType,
        capturedAt: now,
        userId: user?.id,
        classId: sessionData.class_id,
        sessionId: sessionData.id,
        embedding,
        session: sessionData,
        location:
          latitude !== undefined && longitude !== undefined
            ? { latitude, longitude, accuracy }
            : undefined,
      });
      if (!isCurrent()) return;

      // ============================================================
      // Handle response
      // ============================================================
      if (response?.queued === true) {
        setStatus("pending");
        setMessage("Scan saved for server verification. Identity and attendance have not been accepted yet.");
        setError(null);
        // Notify the class page using its pending_sync branch, without marking
        // attendance accepted. The parent can close the scan and show its receipt.
        onSuccess({...response.data,pending_sync:true,offline:true});
        return;
      }
      if (response?.match === true) {
        setStatus("success");
        setMessage(response.data?.review_status === "pending" ? "Saved - Pending faculty approval" : "Face matched - attendance recorded");
        if (sessionData?.id && eventType!=="time_out") {
          await attendanceCache.markCheckedIn(sessionData.id,user?.id);
          if (!isCurrent()) return;
        }
        onSuccess(response.data);
        if (isCurrent()) scheduleCurrent(closeModal, 1400);
        return;
      }

      // Geofence rejection
      const locStatus = response?.location_status;
      if (locStatus?.enabled && locStatus.within === false) {
        const distance = locStatus.distance ?? "?";
        const radius = locStatus.radius ?? 100;
        setStatus("failed");
        setMessage(
          `Outside attendance zone · ${Math.round(
            Number(distance),
          )}m away (max ${radius}m)`,
        );
        setError(response.message);
        setAttempts((a) => a + 1);

        scheduleCurrent(() => {
          setStatus("scanning");
          setMessage("Position your face in the frame");
        }, 3500);
        return;
      }

      // Generic face failure
      setStatus("failed");
      setMessage(
        faceAttendanceFeedback(response,user),
      );
      setAttempts((a) => a + 1);
      scheduleCurrent(() => {
        setStatus("scanning");
        setMessage("Position your face in the frame");
      }, response?.code === 'FACE_NOT_MATCHED' ? 5000 : 2000);
    } catch (err: any) {
      if (!isCurrent()) return;
      const msg =
        err?.response?.data?.message || err?.message || "Check-in failed";
      setStatus("failed");
      setError(msg);
      setMessage("Could not verify face");
      setAttempts((a) => a + 1);
      onError(msg);
      scheduleCurrent(() => {
        setStatus("scanning");
        setMessage("Position your face in the frame");
        setError(null);
      }, 2200);
    } finally {
      if (isCurrent()) isSubmittingRef.current = false;
    }
  };

  const [previewSize,setPreviewSize] = useState({width:0,height:0});
  const { device, frameOutput, livenessPrompt } = useFaceRecognition({
    mode: "recognize",
    captureOwner: captureContext,
    previewSize,
    autoScan: visible && status === "scanning",
    minIntervalMs: 500,
    onEmbedding: handleEmbedding,
  });

  if (!visible) return null;

  if (!permission.hasPermission) {
    return (
      <Modal visible transparent animationType="fade">
        <View style={styles.modalBg}>
          <View style={styles.centerCard}>
            <Ionicons
              name="camera-outline"
              size={48}
              color={colors.primary[500]}
            />
            <Text style={styles.centerTitle}>Camera Access Required</Text>
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={() => permission.requestPermission()}
            >
              <Text style={styles.primaryBtnText}>Grant Permission</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={closeModal}>
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    );
  }

  if (!device) return (
    <Modal visible animationType="fade" onRequestClose={closeModal}>
      <View style={styles.modalBg}><View style={styles.centerCard}>
        <Text style={styles.centerTitle}>Camera unavailable</Text>
        <Text>The front camera is not ready. Close this scan, close other camera apps, and try again.</Text>
        <TouchableOpacity style={styles.primaryBtn} onPress={closeModal}>
          <Text style={styles.primaryBtnText}>Close scan</Text>
        </TouchableOpacity>
      </View></View>
    </Modal>
  );

  const statusColor = {
    idle: colors.gray[500],
    scanning: colors.primary[500],
    processing: colors.yellow[500],
    pending: colors.yellow[500],
    success: colors.green[500],
    failed: colors.red[500],
  }[status];

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={closeModal}>
      <View style={styles.container} onLayout={event => setPreviewSize(event.nativeEvent.layout)}>
        <Camera
          style={StyleSheet.absoluteFill}
          device={device}
          isActive={visible}
          outputs={[frameOutput]} resizeMode="cover"
        />

        {screenLight && (
          <View
            testID="attendance-screen-light"
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, styles.screenLight]}
          />
        )}

        <View style={styles.centerOverlay} pointerEvents="none">
          <View
            style={[
              styles.faceFrame,
              {
                borderColor:
                  status === "failed"
                    ? colors.red[500]
                    : status === "pending"
                    ? colors.yellow[500]
                    : status === "success"
                    ? colors.green[500]
                    : "rgba(255,255,255,0.85)",
              },
            ]}
          >
            {status === "success" && (
              <Ionicons
                name="checkmark-circle"
                size={72}
                color={colors.green[500]}
              />
            )}
            {status === "pending" && (
              <Ionicons name="time-outline" size={72} color={colors.yellow[500]} />
            )}
          </View>
        </View>

        <View style={[styles.topHud,{paddingTop:insets.top+8}]}>
        <View style={styles.topBar}>
          <TouchableOpacity
            style={styles.closeBtn}
            onPress={closeModal}
            disabled={status === "processing"}
          >
            <Ionicons name="close" size={22} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.topTitle}>{eventType==="time_out"?"Attendance Time-out":"Attendance Time-in"}</Text>
          <TouchableOpacity
            style={styles.lightBtn}
            accessibilityRole="switch"
            accessibilityLabel="Screen light"
            accessibilityState={{checked: screenLight}}
            onPress={() => setScreenLight(value => !value)}
          >
            <Ionicons name={screenLight ? "sunny" : "sunny-outline"} size={18} color="#fff" />
            <Text style={styles.lightBtnText}>{screenLight ? "Light on" : "Light off"}</Text>
          </TouchableOpacity>
        </View>

        <ScrollView style={{maxHeight: Math.max(96,(previewSize.height-320)/2-insets.top-80)}} contentContainerStyle={styles.messageArea}>
          <View style={[styles.pill, { borderColor: statusColor }]}>
            {status === "processing" && (
              <ActivityIndicator size="small" color={statusColor} />
            )}
            <Text accessibilityLiveRegion="polite" style={styles.pillText}>{status === "scanning" ? livenessPrompt : message}</Text>
          </View>
          {attempts > 0 && status !== "success" && status !== "pending" && (
            <Text style={styles.attemptsText}>Attempt {attempts + 1}</Text>
          )}
          {error && (
            <Text style={styles.errorText}>
              {error}
            </Text>
          )}
        </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#fff" },
  screenLight: { borderWidth: 18, borderColor: "#fff" },
  modalBg: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.85)",
    justifyContent: "center",
    alignItems: "center",
    padding: spacing.lg,
  },
  centerCard: {
    width: "100%",
    maxWidth: 340,
    backgroundColor: "#fff",
    borderRadius: 24,
    padding: spacing.xl,
    alignItems: "center",
    gap: spacing.md,
  },
  centerTitle: { ...typography.h3, color: colors.navy[900] },
  primaryBtn: {
    backgroundColor: colors.primary[500],
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: 12,
    width: "100%",
    alignItems: "center",
  },
  primaryBtnText: { color: "#fff", fontWeight: "600" },
  cancelText: { color: colors.gray[500], marginTop: spacing.sm },
  topHud: {position:"absolute",top:0,left:0,right:0,zIndex:2,paddingHorizontal:16,paddingBottom:8},
  topBar: {
    paddingBottom: spacing.md,
    paddingHorizontal: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "rgba(0,0,0,0.5)",
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.15)",
    alignItems: "center",
    justifyContent: "center",
  },
  topTitle: { flex: 1, color: "#fff", fontWeight: "600", fontSize: 16, textAlign: "center" },
  lightBtn: {
    minHeight: 40,
    paddingHorizontal: 8,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.15)",
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  lightBtnText: { color: "#fff", fontSize: 11, fontWeight: "600" },
  centerOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },
  faceFrame: {
    width: 260,
    height: 320,
    borderRadius: 160,
    borderWidth: 3,
    alignItems: "center",
    justifyContent: "center",
  },
  messageArea: {
    paddingTop: 8,
    alignItems: "center",
    gap: 8,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 16,
    width: "100%",
    borderWidth: 1.5,
    backgroundColor: "rgba(0,0,0,0.85)",
  },
  pillText: { flex:1, color: "#fff", fontSize: 17, lineHeight:24, textAlign:"center", fontWeight: "600" },
  attemptsText: { color: "rgba(255,255,255,0.6)", fontSize: 12 },
  errorText: {
    backgroundColor: "rgba(0,0,0,0.85)",
    borderRadius: 12,
    paddingVertical: 10,
    color: colors.red[300],
    fontSize: 14,
    textAlign: "center",
    paddingHorizontal: 12,
  },
});

export default AttendanceScanModal;
