// src/screens/student/StatusScreen.tsx
import React from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
  TouchableOpacity,
} from "react-native";
import { useQuery } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../../api/client";
import { colors, spacing, typography } from "../../styles";

interface StatusData {
  student_id: string;
  completed_hours: number;
  required_hours: number;
  completion_percentage: number;
  status: string;
  documents_approved: number;
  documents_pending: number;
  certificates_count: number;
  nstp_component: string;
  is_eligible: boolean;
}

type IconName = keyof typeof Ionicons.glyphMap;

const getStatusColor = (status: string) => {
  switch (status) {
    case "completed":
      return colors.green[500];
    case "in_progress":
      return colors.primary[500];
    case "deficient":
      return colors.red[500];
    default:
      return colors.yellow[500];
  }
};

const getStatusLabel = (status: string) => {
  switch (status) {
    case "completed":
      return "Completed";
    case "in_progress":
      return "In progress";
    case "deficient":
      return "Deficient";
    default:
      return "Pending";
  }
};

const getStatusIcon = (status: string): IconName => {
  switch (status) {
    case "completed":
      return "checkmark-circle";
    case "in_progress":
      return "sync-circle";
    case "deficient":
      return "alert-circle";
    default:
      return "time";
  }
};

const StatusScreen: React.FC = () => {
  const {
    data: status,
    isLoading,
    isRefetching,
    error,
    refetch,
  } = useQuery<StatusData>({
    queryKey: ["student", "compliance-status"],
    queryFn: async () => {
      const response = await api.get("/student/compliance-status");
      return response.data.data;
    },
  });

  /* ---------------- Loading ---------------- */
  if (isLoading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.navy[600]} />
        <Text style={styles.loadingText}>Loading your status…</Text>
      </View>
    );
  }

  /* ---------------- Error ---------------- */
  if (!status) {
    return (
      <View style={styles.centered}>
        <View style={styles.stateIconWrap}>
          <Ionicons name="cloud-offline-outline" size={36} color={colors.red[500]} />
        </View>
        <Text style={styles.stateTitle}>Couldn't load your status</Text>
        <Text style={styles.stateText}>
          {(error as any)?.response?.data?.message ||
            (error as Error)?.message ||
            "Check your connection and try again."}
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
      </View>
    );
  }

  const percentage = Math.min(status.completion_percentage || 0, 100);
  const hoursLeft = Math.max(status.required_hours - status.completed_hours, 0);
  const statusColor = getStatusColor(status.status);

  const checklist = [
    {
      key: "hours",
      done: status.completion_percentage >= 100,
      title: `Complete ${status.required_hours} training hours`,
      detail: `${status.completed_hours} of ${status.required_hours} hours`,
    },
    {
      key: "docs",
      done: status.documents_approved > 0,
      title: "Submit required documents",
      detail: `${status.documents_approved} approved · ${status.documents_pending} pending`,
    },
    {
      key: "eligible",
      done: status.is_eligible,
      title: "Meet all eligibility requirements",
      detail: status.is_eligible
        ? "You're eligible for completion"
        : "Finish the steps above to qualify",
    },
  ];
  const doneCount = checklist.filter((c) => c.done).length;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={isRefetching}
          onRefresh={refetch}
          tintColor="#FFFFFF"
          colors={[colors.navy[600]]}
        />
      }
    >
      <View style={styles.overscroll} pointerEvents="none" />

      {/* ---------------- Header ---------------- */}
      <View style={styles.header}>
        <View style={styles.headerChip}>
          <Ionicons name="flag-outline" size={13} color={colors.gold[200]} />
          <Text style={styles.headerChipText}>
            {status.nstp_component?.toUpperCase() || "No component yet"}
          </Text>
        </View>

        <Text style={styles.headerLabel}>Overall status</Text>
        <View style={styles.statusRow}>
          <Ionicons name={getStatusIcon(status.status)} size={34} color={statusColor} />
          <Text style={styles.statusTitle}>{getStatusLabel(status.status)}</Text>
        </View>

        <View
          style={[
            styles.eligibleChip,
            status.is_eligible ? styles.eligibleChipYes : styles.eligibleChipNo,
          ]}
        >
          <Ionicons
            name={status.is_eligible ? "checkmark-circle" : "hourglass-outline"}
            size={14}
            color={status.is_eligible ? colors.green[500] : colors.gold[200]}
          />
          <Text style={styles.eligibleText}>
            {status.is_eligible
              ? "Eligible for completion"
              : "Not yet eligible for completion"}
          </Text>
        </View>
      </View>

      {/* ---------------- Hours card ---------------- */}
      <View style={styles.hoursCard}>
        <View style={styles.hoursTop}>
          <View>
            <Text style={styles.cardLabel}>Training hours</Text>
            <View style={styles.hoursValueRow}>
              <Text style={styles.hoursValue}>{status.completed_hours}</Text>
              <Text style={styles.hoursSuffix}>/ {status.required_hours}h</Text>
            </View>
          </View>
          <View style={styles.percentWrap}>
            <Text style={styles.percentValue}>{percentage}%</Text>
            <Text style={styles.percentLabel}>complete</Text>
          </View>
        </View>

        <View
          style={styles.progressTrack}
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: 100, now: percentage }}
        >
          <View
            style={[
              styles.progressFill,
              {
                width: `${percentage}%`,
                backgroundColor: status.is_eligible
                  ? colors.green[500]
                  : colors.gold[500],
              },
            ]}
          />
        </View>

        <Text style={styles.hoursNote}>
          {hoursLeft > 0
            ? `${hoursLeft} more ${hoursLeft === 1 ? "hour" : "hours"} to go`
            : "You've rendered all required hours"}
        </Text>
      </View>

      {/* ---------------- Mini stats ---------------- */}
      <View style={styles.miniRow}>
        <MiniStat icon="checkmark-circle-outline" value={status.documents_approved} label="Approved docs" />
        <MiniStat icon="time-outline" value={status.documents_pending} label="Pending docs" />
        <MiniStat icon="ribbon-outline" value={status.certificates_count} label="Certificates" />
      </View>

      {/* ---------------- Checklist ---------------- */}
      <View style={styles.checklistCard}>
        <View style={styles.checklistHeader}>
          <Text style={styles.checklistTitle}>Requirements</Text>
          <View style={styles.progressPill}>
            <Text style={styles.progressPillText}>
              {doneCount} of {checklist.length} done
            </Text>
          </View>
        </View>

        {checklist.map((item, index) => (
          <View
            key={item.key}
            style={[
              styles.checkItem,
              index === checklist.length - 1 && styles.checkItemLast,
            ]}
            accessibilityLabel={`${item.title}. ${item.done ? "Done" : "Not done"}. ${item.detail}`}
          >
            <Ionicons
              name={item.done ? "checkmark-circle" : "ellipse-outline"}
              size={26}
              color={item.done ? colors.green[500] : colors.gray[400]}
            />
            <View style={styles.checkText}>
              <Text style={[styles.checkTitle, item.done && styles.checkTitleDone]}>
                {item.title}
              </Text>
              <Text style={styles.checkDetail}>{item.detail}</Text>
            </View>
          </View>
        ))}
      </View>
    </ScrollView>
  );
};

/* ------------------------------------------------------------------ */

const MiniStat: React.FC<{ icon: IconName; value: number; label: string }> = ({
  icon,
  value,
  label,
}) => (
  <View style={styles.miniStat} accessibilityLabel={`${label}: ${value}`}>
    <Ionicons name={icon} size={20} color={colors.gold[700]} />
    <Text style={styles.miniValue}>{value}</Text>
    <Text style={styles.miniLabel} numberOfLines={1}>
      {label}
    </Text>
  </View>
);

/* ------------------------------------------------------------------ */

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
  loadingText: {
    ...typography.body,
    color: colors.gray[500],
    marginTop: spacing.md,
  },
  stateIconWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#FEF2F2",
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

  /* Header */
  header: {
    backgroundColor: colors.navy[900],
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: 64,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
  headerChip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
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
  headerLabel: {
    ...typography.body,
    color: colors.gold[200],
    fontSize: 14,
    marginTop: spacing.md,
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 4,
  },
  statusTitle: {
    ...typography.h2,
    color: "#FFFFFF",
    fontSize: 30,
    fontWeight: "800",
  },
  eligibleChip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    marginTop: spacing.md,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
  },
  eligibleChipYes: { backgroundColor: "rgba(34,197,94,0.18)" },
  eligibleChipNo: { backgroundColor: "rgba(255,255,255,0.1)" },
  eligibleText: {
    ...typography.caption,
    color: "#FFFFFF",
    fontWeight: "600",
    fontSize: 12,
  },

  /* Hours card */
  hoursCard: {
    marginTop: -40,
    marginHorizontal: spacing.lg,
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    padding: spacing.lg,
    shadowColor: colors.navy[900],
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.12,
    shadowRadius: 24,
    elevation: 8,
  },
  hoursTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  cardLabel: {
    ...typography.bodySmall,
    color: colors.gray[500],
    fontSize: 13,
  },
  hoursValueRow: { flexDirection: "row", alignItems: "baseline", marginTop: 2 },
  hoursValue: {
    ...typography.h1,
    color: colors.navy[900],
    fontSize: 40,
    fontWeight: "800",
    lineHeight: 46,
  },
  hoursSuffix: {
    ...typography.body,
    color: colors.gray[500],
    fontSize: 16,
    marginLeft: 6,
  },
  percentWrap: { alignItems: "flex-end" },
  percentValue: {
    ...typography.h2,
    color: colors.navy[900],
    fontWeight: "800",
  },
  percentLabel: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
  },
  progressTrack: {
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.gray[200],
    overflow: "hidden",
    marginTop: spacing.md,
  },
  progressFill: { height: "100%", borderRadius: 5 },
  hoursNote: {
    ...typography.bodySmall,
    color: colors.gray[600],
    fontSize: 13,
    marginTop: spacing.sm,
  },

  /* Mini stats */
  miniRow: {
    flexDirection: "row",
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
  },
  miniStat: {
    flex: 1,
    alignItems: "center",
    backgroundColor: colors.gold[50],
    borderWidth: 1,
    borderColor: colors.gold[200],
    borderRadius: 16,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xs,
  },
  miniValue: {
    ...typography.h3,
    color: colors.navy[900],
    fontWeight: "700",
    marginTop: 4,
  },
  miniLabel: {
    ...typography.caption,
    color: colors.gray[600],
    fontSize: 11,
    marginTop: 2,
  },

  /* Checklist */
  checklistCard: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.gray[200],
    padding: spacing.md,
  },
  checklistHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.xs,
  },
  checklistTitle: {
    ...typography.h3,
    color: colors.navy[900],
    fontWeight: "700",
  },
  progressPill: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: colors.gray[100],
  },
  progressPillText: {
    ...typography.caption,
    color: colors.gray[600],
    fontWeight: "700",
    fontSize: 12,
  },
  checkItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.gray[100],
  },
  checkItemLast: { borderBottomWidth: 0, paddingBottom: spacing.xs },
  checkText: { flex: 1 },
  checkTitle: {
    ...typography.body,
    color: colors.navy[900],
    fontWeight: "600",
  },
  checkTitleDone: { color: colors.gray[600] },
  checkDetail: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
    marginTop: 2,
  },
});

export default StatusScreen;