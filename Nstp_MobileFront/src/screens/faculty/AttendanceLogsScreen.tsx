// src/screens/faculty/AttendanceLogsScreen.tsx
import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Share,
  Alert,
  ActivityIndicator,
  Platform,
  StatusBar,
} from "react-native";
import { useQuery } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../../api/client";
import { colors, spacing, typography } from "../../styles";

interface AttendanceLog {
  id: number;
  student: {
    id: number;
    student_id: string;
    user: {
      first_name: string;
      last_name: string;
    };
  };
  check_in_at: string;
  status: string;
  attendance_mark?: string;
  review_status?: string;
  face_confidence: number;
  location_lat: number;
  location_lng: number;
  remarks?: string;
}

interface SessionInfo {
  id: number;
  component: string;
  course: string;
  section: string;
  description: string;
  start_time: string;
  end_time: string;
  scheduled_start?: string | null;
  scheduled_end?: string | null;
  status: "active" | "closed";
  logs_count: number;
  require_location?: boolean;
  latitude?: number | null;
  longitude?: number | null;
  geofence_radius?: number;
  class?: { id: number; name: string };
}

type Filter = "all" | "present" | "late" | "absent";

const getStatusColor = (status: string) => {
  switch (status) {
    case "present":
      return colors.green[500];
    case "late":
      return colors.yellow[500];
    case "absent":
      return colors.red[500];
    default:
      return colors.gray[500];
  }
};

const getStatusLabel = (status: string) => {
  switch (status) {
    case "present":
      return "Present";
    case "late":
      return "Late";
    case "absent":
      return "Absent";
    default:
      return status;
  }
};

const AttendanceLogsScreen: React.FC = ({ route, navigation }: any) => {
  const sessionId = route?.params?.sessionId || null;

  const [filter, setFilter] = useState<Filter>("all");
  const [refreshing, setRefreshing] = useState(false);
  const [expandedLog, setExpandedLog] = useState<number | null>(null);

  const {
    data: session,
    isLoading: sessionLoading,
    error: sessionError,
  } = useQuery<SessionInfo>({
    queryKey: ["faculty", "attendance-session", sessionId],
    queryFn: async () => {
      const response = await api.get(`/attendance/sessions/${sessionId}`);
      return response.data.data;
    },
    enabled: !!sessionId,
  });

  const {
    data: logs,
    isLoading: logsLoading,
    refetch,
    error: logsError,
  } = useQuery<AttendanceLog[]>({
    queryKey: ["faculty", "attendance-logs", sessionId],
    queryFn: async () => {
      const response = await api.get(`/attendance/session/${sessionId}/logs`);
      return (response.data.data || []).map((log: AttendanceLog) => ({ ...log, status: log.review_status === "pending" ? "pending" : log.review_status === "rejected" ? "rejected" : log.attendance_mark || log.status }));
    },
    enabled: !!sessionId,
  });

  const handleRefresh = async () => {
    setRefreshing(true);
    if (sessionId) await refetch();
    setRefreshing(false);
  };

  const filteredLogs = logs?.filter((log) => {
    if (filter === "all") return true;
    return log.status === filter;
  });

  const exportCSV = async () => {
    if (!logs || logs.length === 0) {
      Alert.alert("No data", "No attendance records to export");
      return;
    }

    const headers = [
      "Student ID",
      "Name",
      "Check-in Time",
      "Status",
      "Confidence",
      "Location Lat",
      "Location Lng",
      "Remarks",
    ];
    const rows = logs.map((log) => [
      log.student.student_id,
      `${log.student.user.first_name} ${log.student.user.last_name}`,
      new Date(log.check_in_at).toLocaleString(),
      log.status,
      `${Math.round((log.face_confidence || 0) * 100)}%`,
      log.location_lat?.toFixed(6) || "",
      log.location_lng?.toFixed(6) || "",
      log.remarks || "",
    ]);

    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    try {
      await Share.share({
        title: "Attendance Report",
        message: csv,
      });
    } catch (error) {
      Alert.alert("Error", "Failed to export");
    }
  };

  const toggleExpand = (id: number) => {
    setExpandedLog(expandedLog === id ? null : id);
  };

  if (!sessionId) {
    return (
      <View style={styles.centered}>
        <View style={styles.stateIconWrap}>
          <Ionicons name="calendar-outline" size={36} color={colors.gray[400]} />
        </View>
        <Text style={styles.stateTitle}>No session selected</Text>
        <Text style={styles.stateText}>
          Please select an attendance session from the sessions list.
        </Text>
        <TouchableOpacity
          style={styles.secondaryButton}
          onPress={() => navigation.goBack()}
        >
          <Text style={styles.secondaryButtonText}>Go back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (sessionError || logsError) {
    return (
      <View style={styles.centered}>
        <View style={[styles.stateIconWrap, { backgroundColor: "#FEF2F2" }]}>
          <Ionicons name="alert-circle" size={36} color={colors.red[500]} />
        </View>
        <Text style={styles.stateTitle}>Failed to load</Text>
        <Text style={styles.stateText}>
          {(sessionError as any)?.response?.data?.message ||
            (logsError as any)?.response?.data?.message ||
            "Please try again."}
        </Text>
        <TouchableOpacity style={styles.primaryButton} onPress={handleRefresh}>
          <Ionicons name="refresh" size={18} color="#FFFFFF" />
          <Text style={styles.primaryButtonText}>Retry</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const isLoading = sessionLoading || logsLoading;

  const present = logs?.filter((l) => l.status === "present").length || 0;
  const late = logs?.filter((l) => l.status === "late").length || 0;
  const absent = logs?.filter((l) => l.status === "absent").length || 0;

  const filters: { key: Filter; label: string; count: number }[] = [
    { key: "all", label: "All", count: logs?.length || 0 },
    { key: "present", label: "Present", count: present },
    { key: "late", label: "Late", count: late },
    { key: "absent", label: "Absent", count: absent },
  ];

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />
      <ScrollView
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

        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerRow}>
            <View style={styles.headerText}>
              <Text style={styles.title}>Session #{session?.id}</Text>
              <Text style={styles.subtitle} numberOfLines={1}>
                {session?.class?.name || session?.description || "Attendance logs"}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.exportButton}
              onPress={exportCSV}
              activeOpacity={0.85}
            >
              <Ionicons name="download-outline" size={18} color={colors.navy[900]} />
              <Text style={styles.exportButtonText}>Export</Text>
            </TouchableOpacity>
          </View>

          {session && (
            <View style={styles.headerChips}>
              <View style={styles.headerChip}>
                <View
                  style={[
                    styles.statusDot,
                    {
                      backgroundColor:
                        session.status === "active"
                          ? colors.green[400]
                          : colors.gray[400],
                    },
                  ]}
                />
                <Text style={styles.headerChipText}>
                  {session.status.toUpperCase()}
                </Text>
              </View>
              {session.component && (
                <View style={styles.headerChip}>
                  <Ionicons name="flag-outline" size={13} color={colors.gold[200]} />
                  <Text style={styles.headerChipText}>
                    {session.component.toUpperCase()}
                  </Text>
                </View>
              )}
              {session.require_location && session.latitude && (
                <View style={styles.headerChip}>
                  <Ionicons name="location" size={13} color={colors.gold[200]} />
                  <Text style={styles.headerChipText}>
                    {session.geofence_radius || 100}m
                  </Text>
                </View>
              )}
            </View>
          )}
        </View>

        {/* Summary */}
        <View style={styles.summary}>
          <SummaryItem value={logs?.length || 0} label="Total" />
          <View style={styles.summaryDivider} />
          <SummaryItem value={present} label="Present" accent={colors.green[500]} />
          <View style={styles.summaryDivider} />
          <SummaryItem value={late} label="Late" accent={colors.yellow[500]} />
          <View style={styles.summaryDivider} />
          <SummaryItem value={absent} label="Absent" accent={colors.red[500]} />
        </View>

        {/* Filters */}
        <View style={styles.filterRow}>
          {filters.map((f) => {
            const active = filter === f.key;
            return (
              <TouchableOpacity
                key={f.key}
                style={[styles.filterChip, active && styles.filterChipActive]}
                onPress={() => setFilter(f.key)}
                activeOpacity={0.8}
              >
                <Text style={[styles.filterText, active && styles.filterTextActive]}>
                  {f.label}
                </Text>
                <View style={[styles.filterCount, active && styles.filterCountActive]}>
                  <Text
                    style={[
                      styles.filterCountText,
                      active && styles.filterCountTextActive,
                    ]}
                  >
                    {f.count}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Loading */}
        {isLoading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="large" color={colors.navy[600]} />
            <Text style={styles.loadingText}>Loading logs…</Text>
          </View>
        ) : (
          <View style={styles.list}>
            {filteredLogs?.length === 0 ? (
              <View style={styles.emptyState}>
                <View style={styles.emptyIconWrap}>
                  <Ionicons
                    name="document-text-outline"
                    size={34}
                    color={colors.gold[700]}
                  />
                </View>
                <Text style={styles.emptyTitle}>No records</Text>
                <Text style={styles.emptyText}>
                  {filter !== "all"
                    ? `No students with status "${filter}"`
                    : "Students haven't checked in yet."}
                </Text>
              </View>
            ) : (
              filteredLogs?.map((log) => {
                const statusColor = getStatusColor(log.status);
                const isExpanded = expandedLog === log.id;
                return (
                  <TouchableOpacity
                    key={log.id}
                    style={styles.card}
                    activeOpacity={0.85}
                    onPress={() => toggleExpand(log.id)}
                  >
                    <View style={styles.cardHeader}>
                      <View style={styles.studentRow}>
                        <View style={styles.avatar}>
                          <Text style={styles.avatarText}>
                            {log.student.user.first_name.charAt(0)}
                            {log.student.user.last_name.charAt(0)}
                          </Text>
                        </View>
                        <View style={styles.studentInfo}>
                          <Text style={styles.studentName} numberOfLines={1}>
                            {log.student.user.first_name} {log.student.user.last_name}
                          </Text>
                          <Text style={styles.studentId}>{log.student.student_id}</Text>
                        </View>
                      </View>
                      <View
                        style={[
                          styles.statusPill,
                          { backgroundColor: statusColor + "20" },
                        ]}
                      >
                        <View
                          style={[styles.statusPillDot, { backgroundColor: statusColor }]}
                        />
                        <Text style={[styles.statusPillText, { color: statusColor }]}>
                          {getStatusLabel(log.status)}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.metaRow}>
                      <View style={styles.metaItem}>
                        <Ionicons name="time-outline" size={14} color={colors.gray[500]} />
                        <Text style={styles.metaText}>
                          {new Date(log.check_in_at).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </Text>
                      </View>
                      {log.face_confidence !== undefined && (
                        <View style={styles.metaItem}>
                          <Ionicons name="stats-chart" size={14} color={colors.gray[500]} />
                          <Text style={styles.metaText}>
                            {Math.round(log.face_confidence * 100)}%
                          </Text>
                        </View>
                      )}
                      <View style={styles.metaItem}>
                        <Ionicons
                          name="calendar-outline"
                          size={14}
                          color={colors.gray[500]}
                        />
                        <Text style={styles.metaText}>
                          {new Date(log.check_in_at).toLocaleDateString()}
                        </Text>
                      </View>
                    </View>

                    {isExpanded && (
                      <View style={styles.expandedBox}>
                        {(log.location_lat || log.location_lng) && (
                          <View style={styles.expandedRow}>
                            <Ionicons name="location" size={14} color={colors.primary[600]} />
                            <Text style={styles.expandedLabel}>Location:</Text>
                            <Text style={styles.expandedValue} numberOfLines={1}>
                              {log.location_lat?.toFixed(6)},{" "}
                              {log.location_lng?.toFixed(6)}
                            </Text>
                          </View>
                        )}
                        {log.remarks && (
                          <View style={styles.expandedRow}>
                            <Ionicons
                              name="chatbubble-outline"
                              size={14}
                              color={colors.gray[500]}
                            />
                            <Text style={styles.expandedLabel}>Remarks:</Text>
                            <Text style={styles.expandedValue}>{log.remarks}</Text>
                          </View>
                        )}
                        <View style={styles.expandedRow}>
                          <Ionicons
                            name="finger-print"
                            size={14}
                            color={colors.gray[500]}
                          />
                          <Text style={styles.expandedLabel}>Log ID:</Text>
                          <Text style={styles.expandedValue}>#{log.id}</Text>
                        </View>
                      </View>
                    )}

                    <View style={styles.expandButton}>
                      <Text style={styles.expandButtonText}>
                        {isExpanded ? "Show less" : "Show more"}
                      </Text>
                      <Ionicons
                        name={isExpanded ? "chevron-up" : "chevron-down"}
                        size={14}
                        color={colors.primary[500]}
                      />
                    </View>
                  </TouchableOpacity>
                );
              })
            )}
          </View>
        )}
      </ScrollView>
    </View>
  );
};

const SummaryItem: React.FC<{ value: number; label: string; accent?: string }> = ({
  value,
  label,
  accent,
}) => (
  <View style={styles.summaryItem}>
    <Text style={[styles.summaryValue, accent ? { color: accent } : null]}>
      {value}
    </Text>
    <Text style={styles.summaryLabel}>{label}</Text>
  </View>
);

const styles = StyleSheet.create({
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
  stateIconWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.gray[100],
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
    paddingTop: Platform.OS === "ios" ? 64 : 48,
    paddingBottom: 64,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  headerText: { flex: 1 },
  title: {
    ...typography.h2,
    color: "#FFFFFF",
    fontSize: 26,
    fontWeight: "700",
  },
  subtitle: {
    ...typography.body,
    color: colors.gold[200],
    fontSize: 14,
    marginTop: 4,
  },
  exportButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 10,
    paddingLeft: 12,
    paddingRight: 16,
    borderRadius: 999,
    backgroundColor: colors.gold[200],
  },
  exportButtonText: {
    color: colors.navy[900],
    fontWeight: "700",
    fontSize: 14,
  },
  headerChips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginTop: spacing.md,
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

  /* Summary */
  summary: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: -40,
    marginHorizontal: spacing.lg,
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    paddingVertical: spacing.md,
    shadowColor: colors.navy[900],
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 20,
    elevation: 8,
  },
  summaryItem: { flex: 1, alignItems: "center" },
  summaryValue: {
    ...typography.h2,
    color: colors.navy[900],
    fontWeight: "800",
  },
  summaryLabel: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
    marginTop: 2,
  },
  summaryDivider: { width: 1, height: 32, backgroundColor: colors.gray[200] },

  /* Filters */
  filterRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    marginTop: spacing.md,
  },
  filterChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 8,
    paddingLeft: 14,
    paddingRight: 8,
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: colors.gray[200],
  },
  filterChipActive: {
    backgroundColor: colors.navy[600],
    borderColor: colors.navy[600],
  },
  filterText: {
    ...typography.bodySmall,
    color: colors.gray[600],
    fontWeight: "600",
    fontSize: 13,
  },
  filterTextActive: { color: "#FFFFFF" },
  filterCount: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    backgroundColor: colors.gray[100],
    alignItems: "center",
    justifyContent: "center",
  },
  filterCountActive: { backgroundColor: "rgba(255,255,255,0.2)" },
  filterCountText: {
    ...typography.caption,
    color: colors.gray[600],
    fontWeight: "700",
    fontSize: 11,
  },
  filterCountTextActive: { color: "#FFFFFF" },

  /* Loading */
  loadingBox: {
    alignItems: "center",
    paddingVertical: spacing.xl,
  },
  loadingText: {
    ...typography.body,
    color: colors.gray[500],
    marginTop: spacing.md,
  },

  /* List */
  list: { paddingHorizontal: spacing.lg, marginTop: spacing.md },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.gray[200],
    shadowColor: colors.navy[900],
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  studentRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.navy[100],
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.navy[600],
  },
  studentInfo: { flex: 1 },
  studentName: {
    ...typography.body,
    color: colors.navy[900],
    fontWeight: "600",
  },
  studentId: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
    marginTop: 2,
  },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 999,
  },
  statusPillDot: { width: 6, height: 6, borderRadius: 3 },
  statusPillText: {
    fontSize: 11,
    fontWeight: "700",
  },
  metaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.md,
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.gray[100],
  },
  metaItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  metaText: {
    ...typography.caption,
    color: colors.gray[600],
    fontSize: 12,
  },
  expandedBox: {
    marginTop: spacing.sm,
    padding: spacing.sm,
    backgroundColor: colors.gray[50],
    borderRadius: 12,
    gap: 6,
  },
  expandedRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  expandedLabel: {
    ...typography.caption,
    color: colors.gray[500],
    fontWeight: "600",
    fontSize: 12,
  },
  expandedValue: {
    ...typography.caption,
    color: colors.navy[900],
    flex: 1,
    fontSize: 12,
  },
  expandButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.gray[100],
  },
  expandButtonText: {
    ...typography.caption,
    color: colors.primary[500],
    fontWeight: "600",
    fontSize: 12,
  },

  /* Empty */
  emptyState: {
    alignItems: "center",
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.lg,
  },
  emptyIconWrap: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: colors.gold[50],
    borderWidth: 1,
    borderColor: colors.gold[200],
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.md,
  },
  emptyTitle: {
    ...typography.h3,
    color: colors.navy[900],
    fontWeight: "700",
  },
  emptyText: {
    ...typography.bodySmall,
    color: colors.gray[500],
    textAlign: "center",
    marginTop: spacing.xs,
  },
});

export default AttendanceLogsScreen;
