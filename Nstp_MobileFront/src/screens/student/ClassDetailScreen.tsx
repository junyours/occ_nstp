import OfflineReadiness from "../../components/attendance/OfflineReadiness";
import StudentAttendanceRecords from "../../components/attendance/StudentAttendanceRecords";
// src/screens/student/ClassDetailScreen.tsx
import React, { useState, useEffect, useCallback, useRef } from "react";
import { useFocusEffect } from "@react-navigation/native";
import AttendanceScanModal from "./AttendanceScanModal";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  Share,
  TextInput,
  Platform,
} from "react-native";
import { useQuery } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../../api/client";
import { attendanceCache } from "../../utils/attendanceCache";
import { useNetInfo } from "@react-native-community/netinfo";
import { useAuth } from "../../contexts/AuthContext";
import { classDetailQuery } from "../../lib/offline/classQueries";
import {
  cacheClassSession,
  getCachedClassSession,
} from "../../lib/offline/faceStore";
import { useHasPendingCheckIn } from "../../lib/offline/faceSync";
import StaleIndicator from "../../components/common/StaleIndicator";
import { colors, spacing, typography } from "../../styles";

interface ClassDetail {
  id: number;
  name: string;
  description: string;
  component_type: string;
  class_code?: string | null;
  school_year?: string | null;
  academic_year?: {
    id: number;
    academic_year: string;
    semester: string;
  } | null;
  status: "active" | "archived";
  teacher: {
    id: number;
    first_name: string;
    last_name: string;
    email: string;
  };
  students: Array<{
    id: number;
    student_id: string;
    user: { id: number; first_name: string; last_name: string };
    joined_at: string;
  }>;
  students_count: number;
  created_at: string;
}

const MONO = Platform.select({ ios: "Menlo", default: "monospace" });

const getComponentLabel = (type: string) => {
  switch (type) {
    case "cwts":
      return "CWTS";
    case "rotc":
      return "ROTC";
    case "lts":
      return "LTS";
    default:
      return "All components";
  }
};

const ClassDetailScreen: React.FC = ({ route, navigation }: any) => {
  const { id } = route.params || {};
  const [refreshing, setRefreshing] = useState(false);
  const [showStudents, setShowStudents] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [modalVisible, setModalVisible] = useState(false);
  const [sessionData, setSessionData] = useState<any>(null);
  const [hasCheckedIn, setHasCheckedIn] = useState(false);
  const [hasActiveBroadcast, setHasActiveBroadcast] = useState<boolean>(false);
  const { user } = useAuth() as any;
  const net = useNetInfo();
  const offline = net.isConnected === false || net.isInternetReachable === false;
  const [activeSessionId, setActiveSessionId] = useState<number | string | null>(null);
  const pendingSync = useHasPendingCheckIn(user?.id, activeSessionId);
  const pendingSyncRef = useRef(false);
  pendingSyncRef.current = pendingSync;

  const {
    data: classData,
    isLoading,
    error,
    refetch,
    fetchStatus,
  } = useQuery<ClassDetail>({
    ...classDetailQuery(id, user?.id),
    enabled: !!id,
    retry: 1,
  });

  const handleRefresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };

  // Track which session this screen is dealing with (for the "pending sync" state)
  useEffect(() => {
    if (sessionData?.id) setActiveSessionId(sessionData.id);
  }, [sessionData?.id]);

  // When a queued check-in leaves the queue, re-check whether the server accepted it
  useEffect(() => {
    if (pendingSync || activeSessionId == null) return;
    attendanceCache.hasCheckedIn(activeSessionId).then((done: boolean) => {
      if (done) setHasCheckedIn(true);
    });
  }, [pendingSync, activeSessionId]);

  // ============================================================
  // On mount: restore "already checked in" for the current session
  // ============================================================
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!classData?.id) return;
      try {
        const res = await api.post("/attendance/check-active-broadcast", {
          class_id: classData.id,
        });
        const sid = res.data?.session_id;
        if (!sid || cancelled) return;
        setActiveSessionId(sid);
        const cached = await attendanceCache.hasCheckedIn(sid);
        if (cached && !cancelled) setHasCheckedIn(true);
      } catch (err: any) {
        if (!err.response) {
          // Offline: restore state from the last session seen for this class
          const cachedSession = await getCachedClassSession(classData.id);
          if (cachedSession && !cancelled) {
            setActiveSessionId(cachedSession.id);
            if (await attendanceCache.hasCheckedIn(cachedSession.id)) {
              setHasCheckedIn(true);
            }
          }
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [classData?.id]);

  // ============================================================
  // FOCUS-AWARE POLLING — only runs while this screen is visible
  // ============================================================
  useFocusEffect(
    useCallback(() => {
      if (!classData) return;
      let cancelled = false;

      const checkActiveBroadcast = async () => {
        try {
          const broadcastResponse = await api.post(
            "/attendance/check-active-broadcast",
            { class_id: classData.id },
          );
          const {
            has_active_broadcast,
            remaining_students_count,
            session_id,
          } = broadcastResponse.data || {};
          if (cancelled) return;

          setHasActiveBroadcast(has_active_broadcast === true);
          setActiveSessionId(session_id ?? null);
          // A time-in broadcast ending does not end the session's time-out window.
          // Keep downloaded rules for offline time-out until midnight PHT.

          const shouldShowModal =
            has_active_broadcast === true &&
            remaining_students_count > 0 &&
            !hasCheckedIn &&
            !pendingSyncRef.current &&
            session_id != null &&
            !modalVisible;

          if (shouldShowModal) {
            const cached = await attendanceCache.hasCheckedIn(session_id);
            if (cached) {
              if (!cancelled) setHasCheckedIn(true);
              return;
            }
            try {
              const statusRes = await api.get(
                `/attendance/my-status/${session_id}`,
              );
              if (statusRes.data?.checked_in) {
                await attendanceCache.markCheckedIn(session_id);
                if (!cancelled) setHasCheckedIn(true);
                return;
              }
            } catch (err: any) {
              if (err.response?.status !== 429) {
                console.warn("my-status check failed:", err.message);
              }
            }
            try {
              const sessionResponse = await api.get(
                `/attendance/sessions/${session_id}`,
              );
              if (cancelled) return;
              cacheClassSession(classData.id, sessionResponse.data.data).catch(() => {});
              setSessionData(sessionResponse.data.data);
              setModalVisible(true);
            } catch (err: any) {
              if (err.response?.status !== 429) {
                console.warn("Session fetch failed:", err.message);
              }
            }
          }

          if (!has_active_broadcast && modalVisible) {
            setModalVisible(false);
            setSessionData(null);
          }
        } catch (error: any) {
          if (!error.response) {
            // Offline: fall back to the last active session seen for this class.
            const cachedSession = await getCachedClassSession(classData.id);
            if (!cancelled && cachedSession) {
              setActiveSessionId(cachedSession.id);
              if (await attendanceCache.hasCheckedIn(cachedSession.id)) {
                if (!cancelled) setHasCheckedIn(true);
              } else if (!cancelled) {
                setHasActiveBroadcast(true);
                setSessionData((prev: any) => prev ?? cachedSession);
              }
              return;
            }
          }
          if (error.response?.status !== 429) {
            console.warn(
              "Broadcast check error:",
              error.response?.status,
              error.message,
            );
          }
        }
      };

      checkActiveBroadcast();
      const intervalId = setInterval(checkActiveBroadcast, 30000);

      return () => {
        cancelled = true;
        clearInterval(intervalId);
      };
    }, [classData?.id, modalVisible, hasCheckedIn]),
  );

  const attendanceButtonOnPress = hasActiveBroadcast
    ? () => {
        if (hasCheckedIn) {
          Alert.alert(
            "Already Checked In",
            "You've already marked your attendance for this session.",
          );
          return;
        }
        if (sessionData) {
          setModalVisible(true);
          return;
        }
        (async () => {
          try {
            const response = await api.post(
              "/attendance/check-active-broadcast",
              { class_id: classData?.id },
            );
            const sid = response.data?.session_id;
            if (!sid) {
              Alert.alert(
                "No active session",
                "No active attendance broadcast for this class.",
              );
              return;
            }
            const cached = await attendanceCache.hasCheckedIn(sid);
            if (cached) {
              setHasCheckedIn(true);
              Alert.alert(
                "Already Checked In",
                "You've already marked your attendance for this session.",
              );
              return;
            }
            try {
              const statusRes = await api.get(`/attendance/my-status/${sid}`);
              if (statusRes.data?.checked_in) {
                await attendanceCache.markCheckedIn(sid);
                setHasCheckedIn(true);
                Alert.alert(
                  "Already Checked In",
                  "You've already marked your attendance for this session.",
                );
                return;
              }
            } catch {}
            const sessionResponse = await api.get(
              `/attendance/sessions/${sid}`,
            );
            cacheClassSession(classData?.id as number, sessionResponse.data.data).catch(() => {});
            setSessionData(sessionResponse.data.data);
            setModalVisible(true);
          } catch (err) {
            if ((err as any)?.response) {
              Alert.alert('Attendance unavailable', (err as any).response.data?.message || 'The server could not open this session.');
              return;
            }
            const cachedSession = classData?.id ? await getCachedClassSession(classData.id) : null;
            if (cachedSession) {
              setSessionData(cachedSession); setModalVisible(true);
            } else Alert.alert('Session not downloaded', 'Connect once to download the active attendance session, then try again offline.');
          }
        })();
      }
    : () =>
        Alert.alert(
          "No active attendance broadcast",
          "No active attendance broadcast for this class right now.",
        );

  const handleShare = async () => {
    if (!classData) return;
    try {
      const lines = [
        classData.name,
        "",
        `Instructor: ${classData.teacher?.first_name} ${classData.teacher?.last_name}`,
        `Component: ${getComponentLabel(classData.component_type)}`,
      ];
      if (classData.class_code) lines.push(`Class Code: ${classData.class_code}`);
      if (classData.school_year)
        lines.push(`School Year: ${classData.school_year}`);
      lines.push(`Students: ${classData.students_count}`);

      await Share.share({ title: classData.name, message: lines.join("\n") });
    } catch (error) {
      Alert.alert("Error", "Failed to share");
    }
  };

  const filteredStudents = classData?.students?.filter((student) => {
    if (!searchQuery) return true;
    const query = searchQuery.toLowerCase();
    return (
      student.student_id.toLowerCase().includes(query) ||
      student.user.first_name.toLowerCase().includes(query) ||
      student.user.last_name.toLowerCase().includes(query)
    );
  });

  /* ---------------- Loading ---------------- */
  if (isLoading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.navy[600]} />
        <Text style={styles.loadingText}>Loading class details…</Text>
      </View>
    );
  }

  /* ---------------- Error ---------------- */
  if (error && !classData) {
    return (
      <View style={styles.centered}>
        <View style={[styles.stateIconWrap, { backgroundColor: "#FEF2F2" }]}>
          <Ionicons name="cloud-offline-outline" size={36} color={colors.red[500]} />
        </View>
        <Text style={styles.stateTitle}>Couldn't load this class</Text>
        <Text style={styles.stateText}>
          {(error as any)?.response?.data?.message ||
            (error as Error)?.message ||
            "Check your connection and try again."}
        </Text>
        <TouchableOpacity
          style={styles.primaryButton}
          onPress={() => refetch()}
          activeOpacity={0.85}
          accessibilityRole="button"
        >
          <Ionicons name="refresh" size={18} color="#FFFFFF" />
          <Text style={styles.primaryButtonText}>Try again</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.secondaryButton}
          onPress={() => navigation.goBack()}
          activeOpacity={0.85}
          accessibilityRole="button"
        >
          <Text style={styles.secondaryButtonText}>Go back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  /* ---------------- Offline & never saved ---------------- */
  if (!classData && (offline || fetchStatus === "paused")) {
    return (
      <View style={styles.centered}>
        <View style={[styles.stateIconWrap, { backgroundColor: colors.gray[100] }]}>
          <Ionicons name="cloud-offline-outline" size={36} color={colors.gray[500]} />
        </View>
        <Text style={styles.stateTitle}>You're offline</Text>
        <Text style={styles.stateText}>
          This class hasn't been saved on this device yet. Open it once while
          online and it will be available offline.
        </Text>
        <TouchableOpacity
          style={styles.secondaryButton}
          onPress={() => navigation.goBack()}
          activeOpacity={0.85}
          accessibilityRole="button"
        >
          <Text style={styles.secondaryButtonText}>Go back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  /* ---------------- Not found ---------------- */
  if (!classData) {
    return (
      <View style={styles.centered}>
        <View style={[styles.stateIconWrap, { backgroundColor: colors.gray[100] }]}>
          <Ionicons name="file-tray-outline" size={36} color={colors.gray[400]} />
        </View>
        <Text style={styles.stateTitle}>Class not found</Text>
        <Text style={styles.stateText}>
          It may have been removed or you may no longer be enrolled.
        </Text>
        <TouchableOpacity
          style={styles.secondaryButton}
          onPress={() => navigation.goBack()}
          activeOpacity={0.85}
          accessibilityRole="button"
        >
          <Text style={styles.secondaryButtonText}>Go back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const isActive = classData.status === "active";
  const teacherName = `${classData.teacher?.first_name || ""} ${
    classData.teacher?.last_name || ""
  }`.trim();
  const teacherInitials = `${classData.teacher?.first_name?.[0] || ""}${
    classData.teacher?.last_name?.[0] || ""
  }`.toUpperCase();
  const schoolYear =
    classData.school_year || classData.academic_year?.academic_year || "—";

  /* Attendance card state */
  const attendanceState: "checked" | "pending" | "open" | "off" = hasCheckedIn
    ? "checked"
    : pendingSync
    ? "pending"
    : hasActiveBroadcast
    ? "open"
    : "off";

  const attendanceCopy = {
    checked: {
      title: "You're checked in",
      subtitle: "Your attendance for this session is recorded.",
      icon: "checkmark-circle" as const,
    },
    open: {
      title: "Scan attendance",
      subtitle: offline
        ? "You're offline. Your face is checked on this device and synced later."
        : "Attendance is open. Scan your face to check in.",
      icon: "scan" as const,
    },
    off: {
      title: "Attendance is closed",
      subtitle: "Your instructor hasn't started a session yet.",
      icon: "scan-outline" as const,
    },
    pending: {
      title: "Saved offline",
      subtitle: "Waiting to sync. It will be recorded once you're back online.",
      icon: "cloud-upload-outline" as const,
    },
  }[attendanceState];

  return (
    <View style={styles.flex}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor="#FFFFFF"
            colors={[colors.navy[600]]}
          />
        }
      >
        <View style={styles.overscroll} pointerEvents="none" />

        {/* ---------------- Header ---------------- */}
        <View style={styles.header}>
          <View style={styles.headerChips}>
            <View style={styles.headerChip}>
              <Ionicons name="flag-outline" size={13} color={colors.gold[200]} />
              <Text style={styles.headerChipText}>
                {getComponentLabel(classData.component_type)}
              </Text>
            </View>
            <View style={styles.headerChip}>
              <View
                style={[
                  styles.statusDot,
                  { backgroundColor: isActive ? colors.green[500] : colors.gray[400] },
                ]}
              />
              <Text style={styles.headerChipText}>
                {isActive ? "Active" : "Archived"}
              </Text>
            </View>
          </View>

          <Text style={styles.className}>{classData.name}</Text>

          {!!classData.description && (
            <Text style={styles.classDescription}>{classData.description}</Text>
          )}
        </View>

        {/* ---------------- Instructor card ---------------- */}
        <View style={styles.instructorCard}>
          <View style={styles.instructorAvatar}>
            <Text style={styles.instructorAvatarText}>{teacherInitials || "?"}</Text>
          </View>
          <View style={styles.instructorInfo}>
            <Text style={styles.instructorLabel}>Instructor</Text>
            <Text style={styles.instructorName} numberOfLines={1}>
              {teacherName || "Not assigned"}
            </Text>
            {!!classData.teacher?.email && (
              <Text style={styles.instructorEmail} numberOfLines={1}>
                {classData.teacher.email}
              </Text>
            )}
          </View>
        </View>

        <View style={styles.staleWrap}>
          <StaleIndicator />
        </View>

        {/* ---------------- Attendance ---------------- */}
        <TouchableOpacity
          style={[
            styles.attendance,
            attendanceState === "open" && styles.attendanceOpen,
            attendanceState === "checked" && styles.attendanceChecked,
            (attendanceState === "off" || attendanceState === "pending") &&
              styles.attendanceOff,
          ]}
          onPress={attendanceButtonOnPress}
          disabled={!hasActiveBroadcast || attendanceState === "pending"}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityState={{
            disabled: !hasActiveBroadcast || attendanceState === "pending",
          }}
          accessibilityLabel={`${attendanceCopy.title}. ${attendanceCopy.subtitle}`}
        >
          <View
            style={[
              styles.attendanceIconWrap,
              attendanceState === "open" && styles.attendanceIconWrapOpen,
              attendanceState === "checked" && styles.attendanceIconWrapChecked,
            ]}
          >
            <Ionicons
              name={attendanceCopy.icon}
              size={26}
              color={
                attendanceState === "open"
                  ? "#FFFFFF"
                  : attendanceState === "checked"
                  ? colors.green[600]
                  : colors.gray[400]
              }
            />
          </View>
          <View style={styles.attendanceText}>
            <Text
              style={[
                styles.attendanceTitle,
                attendanceState === "open" && { color: "#FFFFFF" },
                attendanceState === "checked" && { color: colors.green[700] },
              ]}
            >
              {attendanceCopy.title}
            </Text>
            <Text
              style={[
                styles.attendanceSubtitle,
                attendanceState === "open" && { color: "rgba(255,255,255,0.85)" },
                attendanceState === "checked" && { color: colors.green[700] },
              ]}
            >
              {attendanceCopy.subtitle}
            </Text>
          </View>
          {attendanceState === "open" && (
            <Ionicons name="chevron-forward" size={20} color="#FFFFFF" />
          )}
        </TouchableOpacity>

        {/* ---------------- Quick actions ---------------- */}
        <View style={styles.actionRow}>
          <TouchableOpacity
            style={[styles.actionButton, styles.actionPrimary]}
            onPress={() =>
              navigation.navigate("ClassMaterials", { classId: classData.id })
            }
            activeOpacity={0.85}
            accessibilityRole="button"
          >
            <Ionicons name="folder-open-outline" size={20} color="#FFFFFF" />
            <Text style={styles.actionPrimaryText}>Materials</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.actionButton, styles.actionSecondary]}
            onPress={handleShare}
            activeOpacity={0.85}
            accessibilityRole="button"
          >
            <Ionicons name="share-outline" size={20} color={colors.navy[600]} />
            <Text style={styles.actionSecondaryText}>Share</Text>
          </TouchableOpacity>
        </View>

        {/* ---------------- Details ---------------- */}
        <View style={styles.detailsCard}>
          <DetailItem icon="people-outline" label="Students" value={`${classData.students_count || 0}`} />
          <View style={styles.detailDivider} />
          <DetailItem icon="school-outline" label="School year" value={schoolYear} />
          <View style={styles.detailDivider} />
          <DetailItem
            icon="calendar-outline"
            label="Created"
            value={new Date(classData.created_at).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
              year: "numeric",
            })}
          />
        </View>

        {/* ---------------- Class code ---------------- */}
        {!!classData.class_code && (
          <View style={styles.codeCard}>
            <View style={styles.codeIconWrap}>
              <Ionicons name="key-outline" size={18} color={colors.gold[700]} />
            </View>
            <View>
              <Text style={styles.codeLabel}>Class code</Text>
              <Text style={styles.codeValue} selectable>
                {classData.class_code}
              </Text>
            </View>
          </View>
        )}

        {/* ---------------- Classmates ---------------- */}
        <View style={styles.classmates}>
          <TouchableOpacity
            style={styles.classmatesHeader}
            onPress={() => setShowStudents(!showStudents)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityState={{ expanded: showStudents }}
          >
            <View style={styles.classmatesHeaderLeft}>
              <Ionicons name="people" size={18} color={colors.navy[600]} />
              <Text style={styles.classmatesTitle}>Classmates</Text>
              <View style={styles.countPill}>
                <Text style={styles.countPillText}>
                  {classData.students?.length || 0}
                </Text>
              </View>
            </View>
            <Ionicons
              name={showStudents ? "chevron-up" : "chevron-down"}
              size={20}
              color={colors.gray[400]}
            />
          </TouchableOpacity>

          {showStudents && (
            <View style={styles.classmatesBody}>
              <View style={styles.searchBox}>
                <Ionicons name="search" size={16} color={colors.gray[400]} />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Search by name or ID"
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  placeholderTextColor={colors.gray[400]}
                  autoCorrect={false}
                  returnKeyType="search"
                />
                {searchQuery.length > 0 && (
                  <TouchableOpacity
                    onPress={() => setSearchQuery("")}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    accessibilityLabel="Clear search"
                  >
                    <Ionicons name="close-circle" size={18} color={colors.gray[400]} />
                  </TouchableOpacity>
                )}
              </View>

              <View style={styles.studentsList}>
                {filteredStudents?.length === 0 ? (
                  <Text style={styles.emptyStudents}>
                    {searchQuery
                      ? "No classmates match your search."
                      : "No students are enrolled in this class yet."}
                  </Text>
                ) : (
                  filteredStudents?.map((student) => (
                    <View key={student.id} style={styles.studentItem}>
                      <View style={styles.studentAvatar}>
                        <Text style={styles.studentAvatarText}>
                          {student.user.first_name.charAt(0)}
                          {student.user.last_name.charAt(0)}
                        </Text>
                      </View>
                      <View style={styles.studentInfo}>
                        <Text style={styles.studentName} numberOfLines={1}>
                          {student.user.first_name} {student.user.last_name}
                        </Text>
                        <Text style={styles.studentId}>{student.student_id}</Text>
                      </View>
                    </View>
                  ))
                )}
              </View>
            </View>
          )}
        </View>
        <OfflineReadiness classId={Number(classData?.id)}/>
        <StudentAttendanceRecords classId={Number(classData?.id)}/>
    </ScrollView>

      {/* Face scan modal — only mounted on THIS screen */}
      <AttendanceScanModal
        visible={modalVisible}
        sessionData={sessionData}
        onSuccess={async (log: any) => {
          if (log?.pending_sync) {
            // Verified on-device and queued. Not "checked in" until the server accepts it.
            setModalVisible(false);
            setSessionData(null);
            Alert.alert(
              "Saved offline",
              "Your scan was saved on this phone. It will be verified by the server when online; attendance is pending until accepted.",
            );
            return;
          }
          if (sessionData?.id) {
            await attendanceCache.markCheckedIn(sessionData.id,user?.id);
          }
          setHasCheckedIn(true);
          setModalVisible(false);
          setSessionData(null);
          Alert.alert("Attendance", "Attendance recorded successfully.");
          refetch();
        }}
        onClose={() => {
          setModalVisible(false);
          setSessionData(null);
        }}
      />
    </View>
  );
};

/* ------------------------------------------------------------------ */

const DetailItem: React.FC<{
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
}> = ({ icon, label, value }) => (
  <View style={styles.detailItem} accessibilityLabel={`${label}: ${value}`}>
    <Ionicons name={icon} size={18} color={colors.gold[700]} />
    <Text style={styles.detailValue} numberOfLines={1}>
      {value}
    </Text>
    <Text style={styles.detailLabel}>{label}</Text>
  </View>
);

/* ------------------------------------------------------------------ */

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.gray[50] },
  container: { flex: 1, backgroundColor: colors.gray[50] },
  content: { paddingBottom: spacing.xl },
  overscroll: {
    position: "absolute",
    top: -600,
    left: 0,
    right: 0,
    height: 600,
    backgroundColor: colors.navy[900],
  },

  /* States */
  centered: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: colors.gray[50],
    padding: spacing.xl,
  },
  loadingText: {
    ...typography.body,
    color: colors.gray[500],
    marginTop: spacing.md,
  },
  stateIconWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.md,
  },
  stateTitle: {
    ...typography.h3,
    color: colors.navy[900],
    fontWeight: "700",
  },
  stateText: {
    ...typography.bodySmall,
    color: colors.gray[500],
    textAlign: "center",
    marginTop: spacing.xs,
  },
  primaryButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.navy[600],
    paddingHorizontal: spacing.lg,
    paddingVertical: 14,
    borderRadius: 14,
    marginTop: spacing.lg,
  },
  primaryButtonText: { color: "#FFFFFF", fontWeight: "700", fontSize: 15 },
  secondaryButton: {
    paddingHorizontal: spacing.lg,
    paddingVertical: 14,
    borderRadius: 14,
    marginTop: spacing.sm,
    backgroundColor: colors.gray[100],
  },
  secondaryButtonText: {
    color: colors.gray[700],
    fontWeight: "600",
    fontSize: 15,
  },

  /* Header */
  header: {
    backgroundColor: colors.navy[900],
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: 64,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
  headerChips: { flexDirection: "row", gap: spacing.sm, marginBottom: spacing.md },
  headerChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.1)",
  },
  headerChipText: {
    ...typography.caption,
    color: "#FFFFFF",
    fontWeight: "600",
    fontSize: 12,
  },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  className: {
    ...typography.h2,
    color: "#FFFFFF",
    fontSize: 26,
    fontWeight: "700",
  },
  classDescription: {
    ...typography.body,
    color: colors.gold[200],
    fontSize: 14,
    lineHeight: 21,
    marginTop: spacing.sm,
  },

  /* Instructor */
  instructorCard: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: -40,
    marginHorizontal: spacing.lg,
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: spacing.md,
    shadowColor: colors.navy[900],
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 20,
    elevation: 8,
  },
  instructorAvatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.gold[50],
    borderWidth: 2,
    borderColor: colors.gold[200],
    alignItems: "center",
    justifyContent: "center",
    marginRight: spacing.md,
  },
  instructorAvatarText: {
    ...typography.body,
    color: colors.navy[900],
    fontWeight: "700",
    fontSize: 17,
  },
  instructorInfo: { flex: 1 },
  instructorLabel: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
  },
  instructorName: {
    ...typography.h3,
    color: colors.navy[900],
    fontWeight: "700",
    marginTop: 1,
  },
  instructorEmail: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
    marginTop: 1,
  },
  staleWrap: { paddingHorizontal: spacing.lg, marginTop: spacing.sm },

  /* Attendance */
  attendance: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: 20,
    borderWidth: 1,
  },
  attendanceOpen: {
    backgroundColor: colors.green[600],
    borderColor: colors.green[600],
    shadowColor: colors.green[600],
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 5,
  },
  attendanceChecked: {
    backgroundColor: colors.green[100],
    borderColor: colors.green[500],
  },
  attendanceOff: {
    backgroundColor: "#FFFFFF",
    borderColor: colors.gray[200],
  },
  attendanceIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.gray[100],
    alignItems: "center",
    justifyContent: "center",
    marginRight: spacing.md,
  },
  attendanceIconWrapOpen: { backgroundColor: "rgba(255,255,255,0.2)" },
  attendanceIconWrapChecked: { backgroundColor: "#FFFFFF" },
  attendanceText: { flex: 1 },
  attendanceTitle: {
    ...typography.body,
    color: colors.gray[600],
    fontWeight: "700",
    fontSize: 16,
  },
  attendanceSubtitle: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
    marginTop: 2,
    lineHeight: 17,
  },

  /* Actions */
  actionRow: {
    flexDirection: "row",
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
  },
  actionButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    minHeight: 50,
    borderRadius: 14,
  },
  actionPrimary: { backgroundColor: colors.navy[600] },
  actionPrimaryText: { color: "#FFFFFF", fontWeight: "700", fontSize: 15 },
  actionSecondary: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1.5,
    borderColor: colors.navy[600],
  },
  actionSecondaryText: {
    color: colors.navy[600],
    fontWeight: "700",
    fontSize: 15,
  },

  /* Details */
  detailsCard: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    backgroundColor: colors.gold[50],
    borderWidth: 1,
    borderColor: colors.gold[200],
    borderRadius: 20,
    paddingVertical: spacing.md,
  },
  detailItem: { flex: 1, alignItems: "center", paddingHorizontal: spacing.xs },
  detailValue: {
    ...typography.bodySmall,
    color: colors.navy[900],
    fontWeight: "700",
    fontSize: 14,
    marginTop: 6,
  },
  detailLabel: {
    ...typography.caption,
    color: colors.gray[600],
    fontSize: 11,
    marginTop: 2,
  },
  detailDivider: { width: 1, height: 36, backgroundColor: colors.gold[200] },

  /* Class code */
  codeCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: colors.gray[200],
    borderRadius: 16,
    padding: spacing.md,
  },
  codeIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.gold[50],
    borderWidth: 1,
    borderColor: colors.gold[200],
    alignItems: "center",
    justifyContent: "center",
  },
  codeLabel: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
  },
  codeValue: {
    ...typography.body,
    color: colors.gold[900],
    fontFamily: MONO,
    fontWeight: "700",
    fontSize: 17,
    letterSpacing: 1.5,
    marginTop: 1,
  },

  /* Classmates */
  classmates: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.gray[200],
    overflow: "hidden",
  },
  classmatesHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: spacing.md,
  },
  classmatesHeaderLeft: { flexDirection: "row", alignItems: "center", gap: 8 },
  classmatesTitle: {
    ...typography.body,
    color: colors.navy[900],
    fontWeight: "700",
  },
  countPill: {
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    paddingHorizontal: 8,
    backgroundColor: colors.gray[100],
    alignItems: "center",
    justifyContent: "center",
  },
  countPillText: {
    ...typography.caption,
    color: colors.gray[600],
    fontWeight: "700",
    fontSize: 12,
  },
  classmatesBody: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.gray[100],
    borderRadius: 12,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.sm,
  },
  searchInput: {
    flex: 1,
    ...typography.bodySmall,
    color: colors.navy[900],
    minHeight: 42,
    fontSize: 14,
  },
  studentsList: { gap: spacing.xs },
  studentItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: spacing.sm,
  },
  studentAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.navy[100],
    alignItems: "center",
    justifyContent: "center",
    marginRight: spacing.sm + 2,
  },
  studentAvatarText: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.navy[600],
  },
  studentInfo: { flex: 1 },
  studentName: {
    ...typography.bodySmall,
    fontWeight: "600",
    color: colors.navy[900],
  },
  studentId: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
  },
  emptyStudents: {
    ...typography.bodySmall,
    color: colors.gray[500],
    textAlign: "center",
    paddingVertical: spacing.md,
  },
});

export default ClassDetailScreen;
