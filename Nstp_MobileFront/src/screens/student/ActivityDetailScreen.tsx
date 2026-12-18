// src/screens/student/ActivityDetailScreen.tsx

import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  RefreshControl,
  ActivityIndicator,
  Platform,
} from "react-native";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api/client";
import { colors, spacing, typography } from "../../styles";
import { Ionicons } from "@expo/vector-icons";
import { LocationService } from "../../services/LocationService";
import { getBestPosition } from "../../utils/geo";

interface ActivityDetail {
  id: number;
  title: string;
  description: string;
  component_type: string;
  start_datetime: string;
  end_datetime: string;
  venue: string;
  training_hours: number;
  max_participants: number;
  status: string;
  created_by: number;
  is_registered: boolean;
  participants_count: number;
  latitude: number | null;
  longitude: number | null;
  geofence_radius: number;
  creator: {
    first_name: string;
    last_name: string;
  };
}

type IconName = keyof typeof Ionicons.glyphMap;

const getStatusColor = (status: string) => {
  switch (status) {
    case "upcoming":
      return colors.primary[500];
    case "ongoing":
      return colors.yellow[500];
    case "completed":
      return colors.green[500];
    case "cancelled":
      return colors.red[500];
    default:
      return colors.gray[500];
  }
};

const getStatusLabel = (status: string) => {
  switch (status) {
    case "upcoming":
      return "Upcoming";
    case "ongoing":
      return "Ongoing";
    case "completed":
      return "Completed";
    case "cancelled":
      return "Cancelled";
    default:
      return status;
  }
};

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

const ActivityDetailScreen: React.FC = ({ route, navigation }: any) => {
  const { id } = route.params;
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const [isTracking, setIsTracking] = useState(false);
  const [isAttendanceMarked, setIsAttendanceMarked] = useState(false);
  const [attendanceStatus, setAttendanceStatus] = useState<{
    is_tracking: boolean;
    tracking_started_at: string | null;
    tracking_ended_at: string | null;
    activity_is_active: boolean;
    can_start_tracking: boolean;
    can_stop_tracking: boolean;
    is_within_geofence: boolean;
    distance_from_venue: number | null;
    attendance_marked: boolean;
    activity_ended: boolean;
  } | null>(null);

  const {
    data: activity,
    isLoading,
    refetch,
  } = useQuery<ActivityDetail>({
    queryKey: ["student", "activity", id],
    queryFn: async () => {
      const response = await api.get(`/student/activities/${id}`);
      return response.data.data;
    },
  });

  // Get tracking/attendance status
  const { data: trackingData, refetch: refetchTracking } = useQuery({
    queryKey: ["student", "activity", id, "attendance"],
    queryFn: async () => {
      const response = await api.get(`/student/activity/${id}/tracking-status`);
      return response.data.data;
    },
    enabled: !!activity?.is_registered,
    refetchInterval: 30000,
  });

  useEffect(() => {
    if (trackingData) {
      setAttendanceStatus(trackingData);
      setIsTracking(trackingData.is_tracking);
      setIsAttendanceMarked(
        trackingData.attendance_marked || trackingData.is_tracking,
      );

      // ===== AUTO-STOP: Check if activity has ended =====
      if (trackingData.activity_ended && trackingData.is_tracking) {
        // Automatically stop tracking if activity ended
        handleAutoStopAttendance();
      }
    }
  }, [trackingData]);

  // Resume only an activity the student already opted into tracking.
  useEffect(() => {
    if (trackingData?.is_tracking && !trackingData?.activity_ended) {
      void LocationService.startForegroundTracking(Number(id));
    }
  }, [id, trackingData?.is_tracking, trackingData?.activity_ended]);

  // ===== AUTO-STOP ATTENDANCE =====
  const handleAutoStopAttendance = async () => {
    try {
      await api.post(`/student/activity/${id}/stop-tracking`);
      setIsTracking(false);
      setIsAttendanceMarked(false);
      queryClient.invalidateQueries({
        queryKey: ["student", "activity", id, "attendance"],
      });

      // Stop location tracking
      await LocationService.stopTracking();
      await LocationService.clearCurrentActivity();

      console.log("Attendance auto-stopped - activity ended");
    } catch (error) {
      console.error("Auto-stop attendance error:", error);
    }
  };

  // ===== MARK ATTENDANCE (Start Tracking) =====
  const markAttendanceMutation = useMutation({
    mutationFn: async () => {
      // 1) Get the most accurate GPS fix (up to 12s)
      const { position, accuracy } = await getBestPosition({
        targetAccuracy: 20,
        timeoutMs: 12000,
      });

      // 2) Reject fake GPS
      if ((position as any).mocked) {
        throw new Error(
          "Mock location detected. Turn off fake GPS apps and try again.",
        );
      }

      // 3) Reject weak signal so a bad fix can't pass/fail the geofence
      if (accuracy === null || accuracy > 25) {
        throw new Error(
          `GPS signal too weak (±${Math.round(accuracy ?? 0)} m). Move to an open area and try again.`,
        );
      }

      // 4) Send coordinates with the request
      const response = await api.post(`/student/activity/${id}/start-tracking`, {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracy,
        captured_at:new Date(position.timestamp).toISOString(),
        timestamp: position.timestamp,
      });
      return response.data;
    },
    onSuccess: async (data) => {
      setIsTracking(true);
      setIsAttendanceMarked(true);
      setAttendanceStatus(data.data);
      queryClient.invalidateQueries({
        queryKey: ["student", "activity", id, "attendance"],
      });

      // Start foreground location tracking
      const sharing=await LocationService.startForegroundTracking(Number(id));

      Alert.alert(
        "Attendance Marked",
        sharing?"Attendance recorded. Location sharing is enabled while the app is running and online.":"Attendance recorded, but continuous GPS could not start. Enable precise location and device GPS, then retry sharing.",
        [{ text: "OK" }],
      );
    },
    onError: (error: any) => {
      Alert.alert(
        "Error",
        error.response?.data?.message ||
          error.message ||
          "Failed to mark attendance",
      );
    },
  });

  const registerMutation = useMutation({
    mutationFn: async () => {
      const response = await api.post(`/student/activities/${id}/register`);
      return response.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["student", "activity", id] });
      queryClient.invalidateQueries({ predicate: query => query.queryKey[0] === 'student' && query.queryKey.includes('activities') });
      Alert.alert("Success", "Successfully registered for the activity!");
      refetch();
    },
    onError: (error: any) => {
      Alert.alert(
        "Error",
        error.response?.data?.message || "Failed to register",
      );
    },
  });

  const handleRefresh = async () => {
    setRefreshing(true);
    await Promise.all([
      refetch(),
      activity?.is_registered ? refetchTracking() : Promise.resolve(),
    ]);
    setRefreshing(false);
  };

  const handleRegister = () => {
    if (activity?.is_registered) {
      Alert.alert(
        "Already Registered",
        "You are already registered for this activity",
      );
      return;
    }

    Alert.alert(
      "Register for Activity",
      `Are you sure you want to register for "${activity?.title}"?`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Register", onPress: () => registerMutation.mutate() },
      ],
    );
  };

  // ===== MARK ATTENDANCE HANDLER =====
  const handleMarkAttendance = () => {
    if (!attendanceStatus?.can_start_tracking) {
      if (!attendanceStatus?.activity_is_active) {
        Alert.alert(
          "Activity Not Started",
          `This activity starts at ${activity?.start_datetime ? new Date(activity.start_datetime).toLocaleTimeString() : "N/A"}. Please wait until the activity begins.`,
        );
      } else {
        Alert.alert(
          "Cannot Mark Attendance",
          "Attendance has already been marked or is not available.",
        );
      }
      return;
    }

    Alert.alert(
      "Mark Attendance",
      "Your location will be shared with the admin for attendance monitoring. Do you want to continue?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Mark Attendance",
          onPress: () => markAttendanceMutation.mutate(),
        },
      ],
    );
  };

  // ===== SAFE FORMAT FUNCTION =====
  const formatDistance = (distance: number | null | undefined): string => {
    if (distance === null || distance === undefined || isNaN(distance)) {
      return "N/A";
    }
    return distance.toFixed(0);
  };

  const isActivityActive = () => {
    if (!activity) return false;
    const now = new Date();
    const start = new Date(activity.start_datetime);
    const end = new Date(activity.end_datetime);
    return now >= start && now <= end;
  };

  const isActivityEnded = () => {
    if (!activity) return false;
    const now = new Date();
    const end = new Date(activity.end_datetime);
    return now > end;
  };

  /* ---------------- Loading / not found ---------------- */
  if (!activity) {
    if (isLoading) {
      return (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.navy[600]} />
          <Text style={styles.loadingText}>Loading activity…</Text>
        </View>
      );
    }
    return (
      <View style={styles.centered}>
        <View style={styles.stateIconWrap}>
          <Ionicons name="calendar-outline" size={36} color={colors.gray[400]} />
        </View>
        <Text style={styles.stateTitle}>Activity not found</Text>
        <Text style={styles.stateText}>
          It may have been removed or you can't access it right now.
        </Text>
        <TouchableOpacity
          style={styles.retryButton}
          onPress={() => refetch()}
          activeOpacity={0.85}
          accessibilityRole="button"
        >
          <Ionicons name="refresh" size={18} color="#FFFFFF" />
          <Text style={styles.retryText}>Try again</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
        >
          <Text style={styles.backText}>Go back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const isActive = isActivityActive();
  const isEnded = isActivityEnded();
  const start = new Date(activity.start_datetime);
  const end = new Date(activity.end_datetime);
  const statusColor = getStatusColor(activity.status);
  const canRegister =
    !activity.is_registered &&
    (activity.status === "upcoming" || activity.status === "ongoing");

  const participantsPct =
    activity.max_participants > 0
      ? Math.min(
          ((activity.participants_count || 0) / activity.max_participants) * 100,
          100,
        )
      : 0;

  const timeFmt: Intl.DateTimeFormatOptions = {
    hour: "2-digit",
    minute: "2-digit",
  };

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
          <View style={styles.chipRow}>
            <View style={styles.headerChip}>
              <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
              <Text style={styles.headerChipText}>
                {getStatusLabel(activity.status)}
              </Text>
            </View>
            <View style={styles.headerChip}>
              <Ionicons name="flag-outline" size={13} color={colors.gold[200]} />
              <Text style={styles.headerChipText}>
                {getComponentLabel(activity.component_type)}
              </Text>
            </View>
            {activity.is_registered && (
              <View style={styles.headerChip}>
                <Ionicons name="checkmark-circle" size={14} color={colors.green[500]} />
                <Text style={styles.headerChipText}>Registered</Text>
              </View>
            )}
            {isAttendanceMarked && (
              <View style={styles.headerChip}>
                <Ionicons
                  name={isEnded ? "checkmark-done" : "location"}
                  size={13}
                  color={colors.gold[200]}
                />
                <Text style={styles.headerChipText}>
                  {isEnded ? "Attendance completed" : "Attendance marked"}
                </Text>
              </View>
            )}
          </View>

          <Text style={styles.title}>{activity.title}</Text>
        </View>

        {/* ---------------- Details card ---------------- */}
        <View style={styles.detailsCard}>
          <DetailRow
            icon="calendar-outline"
            label="Date and time"
            value={start.toLocaleDateString("en-US", {
              weekday: "long",
              month: "long",
              day: "numeric",
              year: "numeric",
            })}
            sub={`${start.toLocaleTimeString([], timeFmt)} – ${end.toLocaleTimeString([], timeFmt)}`}
          />

          {!!activity.venue && (
            <DetailRow icon="location-outline" label="Venue" value={activity.venue} />
          )}

          <DetailRow
            icon="hourglass-outline"
            label="Training hours"
            value={`${activity.training_hours} hour${activity.training_hours !== 1 ? "s" : ""}`}
          />

          {activity.max_participants > 0 && (
            <DetailRow
              icon="people-outline"
              label="Participants"
              value={`${activity.participants_count || 0} of ${activity.max_participants} registered`}
            >
              <View style={styles.capacityTrack}>
                <View style={[styles.capacityFill, { width: `${participantsPct}%` }]} />
              </View>
            </DetailRow>
          )}

          <DetailRow
            icon="person-outline"
            label="Organizer"
            value={`${activity.creator?.first_name || ""} ${activity.creator?.last_name || ""}`.trim() || "—"}
            last
          />
        </View>

        {/* ---------------- Attendance ---------------- */}
        {activity.is_registered && (
          <View
            style={[
              styles.attendanceCard,
              isAttendanceMarked && !isEnded && styles.attendanceCardLive,
              isAttendanceMarked && isEnded && styles.attendanceCardDone,
            ]}
          >
            <View style={styles.attendanceHeader}>
              <View style={styles.attendanceHeaderLeft}>
                <View
                  style={[
                    styles.attendanceIconWrap,
                    isAttendanceMarked && !isEnded && { backgroundColor: colors.gold[50] },
                    isAttendanceMarked && isEnded && { backgroundColor: "#FFFFFF" },
                  ]}
                >
                  <Ionicons
                    name={
                      isAttendanceMarked
                        ? isEnded
                          ? "checkmark-circle"
                          : "location"
                        : "location-outline"
                    }
                    size={22}
                    color={
                      isAttendanceMarked
                        ? isEnded
                          ? colors.green[600]
                          : colors.navy[600]
                        : colors.gray[400]
                    }
                  />
                </View>
                <Text style={styles.attendanceTitle}>
                  {isAttendanceMarked && isEnded
                    ? "Attendance completed"
                    : "Attendance"}
                </Text>
              </View>

              <View style={styles.attendanceStatus}>
                <View
                  style={[
                    styles.attendanceDot,
                    {
                      backgroundColor: isAttendanceMarked
                        ? isEnded
                          ? colors.green[500]
                          : colors.primary[500]
                        : colors.gray[400],
                    },
                  ]}
                />
                <Text style={styles.attendanceStatusText}>
                  {isAttendanceMarked
                    ? isEnded
                      ? "Completed"
                      : "Active"
                    : "Not marked"}
                </Text>
              </View>
            </View>

            {attendanceStatus && isAttendanceMarked && (
              <View style={styles.attendanceDetails}>
                {attendanceStatus.is_within_geofence !== null && (
                  <View style={styles.attendanceDetailRow}>
                    <Text style={styles.attendanceDetailLabel}>Location</Text>
                    <View
                      style={[
                        styles.geoPill,
                        {
                          backgroundColor: attendanceStatus.is_within_geofence
                            ? colors.green[100]
                            : colors.red[100],
                        },
                      ]}
                    >
                      <Ionicons
                        name={
                          attendanceStatus.is_within_geofence
                            ? "checkmark-circle"
                            : "close-circle"
                        }
                        size={14}
                        color={
                          attendanceStatus.is_within_geofence
                            ? colors.green[700]
                            : colors.red[700]
                        }
                      />
                      <Text
                        style={[
                          styles.geoPillText,
                          {
                            color: attendanceStatus.is_within_geofence
                              ? colors.green[700]
                              : colors.red[700],
                          },
                        ]}
                      >
                        {attendanceStatus.is_within_geofence
                          ? "Within venue area"
                          : "Outside venue area"}
                      </Text>
                    </View>
                  </View>
                )}
                {attendanceStatus.distance_from_venue !== null && (
                  <View style={styles.attendanceDetailRow}>
                    <Text style={styles.attendanceDetailLabel}>Distance</Text>
                    <Text style={styles.attendanceDetailValue}>
                      {formatDistance(attendanceStatus.distance_from_venue)} m from venue
                    </Text>
                  </View>
                )}
                {!!attendanceStatus.tracking_started_at && (
                  <View style={styles.attendanceDetailRow}>
                    <Text style={styles.attendanceDetailLabel}>Started</Text>
                    <Text style={styles.attendanceDetailValue}>
                      {new Date(attendanceStatus.tracking_started_at).toLocaleTimeString()}
                    </Text>
                  </View>
                )}
                {isEnded && (
                  <Text style={styles.attendanceCompleted}>
                    Attendance was completed automatically when the activity ended.
                  </Text>
                )}
              </View>
            )}

            {/* Action area */}
            <View style={styles.attendanceActions}>
              {!isEnded && isActive ? (
                !isAttendanceMarked ? (
                  <TouchableOpacity
                    style={[
                      styles.markButton,
                      !attendanceStatus?.can_start_tracking && styles.markButtonDisabled,
                    ]}
                    onPress={handleMarkAttendance}
                    disabled={
                      !attendanceStatus?.can_start_tracking ||
                      markAttendanceMutation.isPending
                    }
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    accessibilityState={{
                      disabled: !attendanceStatus?.can_start_tracking,
                      busy: markAttendanceMutation.isPending,
                    }}
                  >
                    {markAttendanceMutation.isPending ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <>
                        <Ionicons name="checkmark-circle" size={22} color="#FFFFFF" />
                        <Text style={styles.markButtonText}>Mark attendance</Text>
                      </>
                    )}
                  </TouchableOpacity>
                ) : (
                  <View style={styles.liveBox}>
                    <Ionicons name="location" size={20} color={colors.navy[600]} />
                    <View style={styles.liveTextWrap}>
                      <Text style={styles.liveTitle}>Location sharing enabled</Text>
                      <Text style={styles.liveSub}>
                        Your location is being shared with the admin.
                      </Text>
                    </View>
                    <View style={styles.livePill}>
                      <View style={styles.liveDot} />
                      <Text style={styles.livePillText}>Live</Text>
                    </View>
                  </View>
                )
              ) : isEnded ? (
                <View style={styles.infoBox}>
                  <Ionicons name="checkmark-circle" size={20} color={colors.green[500]} />
                  <Text style={styles.infoBoxText}>
                    {isAttendanceMarked ? "Attendance completed" : "This activity has ended"}
                  </Text>
                </View>
              ) : (
                <View style={styles.infoBox}>
                  <Ionicons name="information-circle" size={20} color={colors.gray[400]} />
                  <Text style={styles.infoBoxText}>
                    {start > new Date()
                      ? `Attendance opens when the activity starts at ${start.toLocaleTimeString([], timeFmt)}`
                      : "This activity has ended"}
                  </Text>
                </View>
              )}
            </View>
          </View>
        )}

        {/* ---------------- Description ---------------- */}
        {!!activity.description && (
          <View style={styles.descriptionCard}>
            <Text style={styles.descriptionTitle}>About this activity</Text>
            <Text style={styles.descriptionText}>{activity.description}</Text>
          </View>
        )}

        {activity.is_registered && isAttendanceMarked && isActive && !isEnded && (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ disabled: markAttendanceMutation.isPending }}
            disabled={markAttendanceMutation.isPending}
            onPress={() => markAttendanceMutation.mutate()}
            style={{ padding: 14, margin: 16, backgroundColor: colors.gray[100], borderRadius: 10 }}
          >
            <Text style={{ color: colors.navy[900] }}>
              {markAttendanceMutation.isPending ? "Getting fresh GPS…" : "Retry activity GPS sharing"}
            </Text>
            <Text style={{ color: colors.gray[600] }}>
              Enable precise location and keep internet available. Registration alone does not share your position.
            </Text>
          </TouchableOpacity>
        )}
        {/* ---------------- Status notices ---------------- */}
        {activity.is_registered ? (
          <View style={styles.noticeRegistered}>
            <Ionicons name="checkmark-circle" size={20} color={colors.green[600]} />
            <Text style={styles.noticeRegisteredText}>
              You're registered for this activity
            </Text>
            {isActive && !isEnded && (
              <View style={styles.activeNowPill}>
                <View style={styles.liveDot} />
                <Text style={styles.activeNowText}>Active now</Text>
              </View>
            )}
            {isEnded && (
              <View style={styles.endedPill}>
                <Text style={styles.endedText}>Ended</Text>
              </View>
            )}
          </View>
        ) : !canRegister ? (
          <View style={styles.noticeClosed}>
            <Ionicons name="lock-closed-outline" size={18} color={colors.gray[500]} />
            <Text style={styles.noticeClosedText}>
              {activity.status === "completed"
                ? "This activity has ended"
                : "This activity is cancelled"}
            </Text>
          </View>
        ) : null}
      </ScrollView>

      {/* ---------------- Sticky register bar ---------------- */}
      {canRegister && (
        <View style={styles.registerBar}>
          <TouchableOpacity
            style={[styles.registerButton, registerMutation.isPending && styles.registerBusy]}
            onPress={handleRegister}
            disabled={registerMutation.isPending}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityState={{ busy: registerMutation.isPending }}
          >
            {registerMutation.isPending ? (
              <>
                <ActivityIndicator size="small" color="#FFFFFF" />
                <Text style={styles.registerText}>Registering…</Text>
              </>
            ) : (
              <>
                <Ionicons name="add-circle-outline" size={22} color="#FFFFFF" />
                <Text style={styles.registerText}>Register now</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
};

/* ------------------------------------------------------------------ */

const DetailRow: React.FC<{
  icon: IconName;
  label: string;
  value: string;
  sub?: string;
  last?: boolean;
  children?: React.ReactNode;
}> = ({ icon, label, value, sub, last, children }) => (
  <View style={[styles.detailRow, last && styles.detailRowLast]}>
    <View style={styles.detailIconWrap}>
      <Ionicons name={icon} size={18} color={colors.gold[700]} />
    </View>
    <View style={styles.detailBody}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
      {!!sub && <Text style={styles.detailSub}>{sub}</Text>}
      {children}
    </View>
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
    backgroundColor: colors.gray[100],
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.md,
  },
  stateTitle: { ...typography.h3, color: colors.navy[900], fontWeight: "700" },
  stateText: {
    ...typography.bodySmall,
    color: colors.gray[500],
    textAlign: "center",
    marginTop: spacing.xs,
  },
  retryButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.navy[600],
    paddingHorizontal: spacing.lg,
    paddingVertical: 14,
    borderRadius: 14,
    marginTop: spacing.lg,
  },
  retryText: { color: "#FFFFFF", fontWeight: "700", fontSize: 15 },
  backButton: {
    paddingHorizontal: spacing.lg,
    paddingVertical: 14,
    borderRadius: 14,
    marginTop: spacing.sm,
    backgroundColor: colors.gray[100],
  },
  backText: { color: colors.gray[700], fontWeight: "600", fontSize: 15 },

  /* Header */
  header: {
    backgroundColor: colors.navy[900],
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: 64,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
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
  title: {
    ...typography.h2,
    color: "#FFFFFF",
    fontSize: 26,
    fontWeight: "700",
    lineHeight: 32,
  },

  /* Details */
  detailsCard: {
    marginTop: -40,
    marginHorizontal: spacing.lg,
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    shadowColor: colors.navy[900],
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.12,
    shadowRadius: 24,
    elevation: 8,
  },
  detailRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.gray[100],
  },
  detailRowLast: { borderBottomWidth: 0 },
  detailIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.gold[50],
    borderWidth: 1,
    borderColor: colors.gold[200],
    alignItems: "center",
    justifyContent: "center",
  },
  detailBody: { flex: 1 },
  detailLabel: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
  },
  detailValue: {
    ...typography.body,
    color: colors.navy[900],
    fontWeight: "700",
    marginTop: 1,
  },
  detailSub: {
    ...typography.bodySmall,
    color: colors.gray[600],
    marginTop: 2,
  },
  capacityTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.gray[200],
    overflow: "hidden",
    marginTop: spacing.sm,
  },
  capacityFill: {
    height: "100%",
    borderRadius: 3,
    backgroundColor: colors.gold[500],
  },

  /* Attendance */
  attendanceCard: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.gray[200],
    padding: spacing.md,
  },
  attendanceCardLive: {
    borderColor: colors.navy[600],
    borderWidth: 1.5,
  },
  attendanceCardDone: {
    backgroundColor: colors.green[50],
    borderColor: colors.green[500],
  },
  attendanceHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  attendanceHeaderLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm + 2,
    flex: 1,
  },
  attendanceIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.gray[100],
    alignItems: "center",
    justifyContent: "center",
  },
  attendanceTitle: {
    ...typography.h3,
    color: colors.navy[900],
    fontWeight: "700",
    flexShrink: 1,
  },
  attendanceStatus: { flexDirection: "row", alignItems: "center", gap: 6 },
  attendanceDot: { width: 8, height: 8, borderRadius: 4 },
  attendanceStatusText: {
    ...typography.caption,
    color: colors.gray[600],
    fontWeight: "600",
    fontSize: 12,
  },
  attendanceDetails: {
    marginTop: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.gray[50],
    borderRadius: 14,
    gap: spacing.sm,
  },
  attendanceDetailRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  attendanceDetailLabel: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
  },
  attendanceDetailValue: {
    ...typography.bodySmall,
    color: colors.navy[900],
    fontWeight: "600",
    fontSize: 13,
  },
  geoPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 999,
  },
  geoPillText: { ...typography.caption, fontWeight: "700", fontSize: 11 },
  attendanceCompleted: {
    ...typography.caption,
    color: colors.green[700],
    fontSize: 12,
    lineHeight: 17,
  },
  attendanceActions: { marginTop: spacing.md },
  markButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    minHeight: 54,
    borderRadius: 14,
    backgroundColor: colors.green[600],
    shadowColor: colors.green[600],
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 5,
  },
  markButtonDisabled: { opacity: 0.5, shadowOpacity: 0, elevation: 0 },
  markButtonText: { color: "#FFFFFF", fontWeight: "700", fontSize: 16 },
  liveBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm + 2,
    padding: spacing.md,
    backgroundColor: colors.gold[50],
    borderWidth: 1,
    borderColor: colors.gold[200],
    borderRadius: 14,
  },
  liveTextWrap: { flex: 1 },
  liveTitle: {
    ...typography.bodySmall,
    color: colors.navy[900],
    fontWeight: "700",
  },
  liveSub: {
    ...typography.caption,
    color: colors.gray[600],
    fontSize: 12,
    marginTop: 1,
  },
  livePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: colors.green[100],
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.green[500],
  },
  livePillText: {
    ...typography.caption,
    color: colors.green[700],
    fontWeight: "700",
    fontSize: 11,
  },
  infoBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.md,
    backgroundColor: colors.gray[100],
    borderRadius: 14,
  },
  infoBoxText: {
    ...typography.bodySmall,
    color: colors.gray[600],
    flex: 1,
    lineHeight: 19,
  },

  /* Description */
  descriptionCard: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.gray[200],
    padding: spacing.md,
  },
  descriptionTitle: {
    ...typography.h3,
    color: colors.navy[900],
    fontWeight: "700",
    marginBottom: spacing.sm,
  },
  descriptionText: {
    ...typography.body,
    color: colors.gray[600],
    lineHeight: 24,
  },

  /* Notices */
  noticeRegistered: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.green[50],
    borderWidth: 1,
    borderColor: colors.green[200],
    borderRadius: 16,
  },
  noticeRegisteredText: {
    ...typography.bodySmall,
    color: colors.green[700],
    fontWeight: "700",
    flex: 1,
  },
  activeNowPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
  },
  activeNowText: {
    ...typography.caption,
    color: colors.green[700],
    fontWeight: "700",
    fontSize: 11,
  },
  endedPill: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: colors.gray[100],
  },
  endedText: {
    ...typography.caption,
    color: colors.gray[600],
    fontWeight: "700",
    fontSize: 11,
  },
  noticeClosed: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.gray[100],
    borderRadius: 16,
  },
  noticeClosedText: {
    ...typography.bodySmall,
    color: colors.gray[600],
    fontWeight: "600",
  },

  /* Register bar */
  registerBar: {
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: colors.gray[200],
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm + 2,
    paddingBottom: Platform.OS === "ios" ? spacing.lg : spacing.md,
  },
  registerButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    minHeight: 54,
    borderRadius: 14,
    backgroundColor: colors.navy[600],
  },
  registerBusy: { opacity: 0.7 },
  registerText: { color: "#FFFFFF", fontWeight: "700", fontSize: 16 },
});

export default ActivityDetailScreen;
