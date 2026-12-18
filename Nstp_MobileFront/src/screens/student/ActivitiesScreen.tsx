import {parseActivityFeed, activityLoadMessage} from "../../lib/activityFeed";
import {useIsFocused} from '@react-navigation/native';
// src/screens/student/ActivitiesScreen.tsx
import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Alert,
  FlatList,
  ActivityIndicator,
  Platform,
  StatusBar,
} from "react-native";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import { studentApi } from "../../api/client";
import { useAuth } from "../../contexts/AuthContext";
import StaleIndicator from "../../components/common/StaleIndicator";
import { colors, spacing, typography } from "../../styles";

interface Activity {
  id: number;
  title: string;
  description: string;
  component_type: string;
  start_datetime: string;
  end_datetime: string;
  venue: string;
  training_hours: number;
  max_participants: number;
  status: "upcoming" | "ongoing" | "completed" | "cancelled";
  is_registered: boolean;
  participants_count?: number;
}

type FilterKey =
  | "all"
  | "upcoming"
  | "ongoing"
  | "registered"
  | "available"
  | "completed";

const FILTER_OPTIONS: { key: FilterKey; label: string }[] = [
  { key: "all", label: "All" },
  { key: "upcoming", label: "Upcoming" },
  { key: "ongoing", label: "Ongoing" },
  { key: "registered", label: "My activities" },
  { key: "available", label: "Available" },
  { key: "completed", label: "Completed" },
];

const matchesFilter = (activity: Activity, filter: FilterKey) => {
  if (filter === "all") return true;
  if (filter === "registered") return activity.is_registered;
  if (filter === "available")
    return !activity.is_registered && activity.status === "upcoming";
  if (filter === "upcoming") return activity.status === "upcoming";
  if (filter === "ongoing") return activity.status === "ongoing";
  if (filter === "completed") return activity.status === "completed";
  return true;
};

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

const getTimeRemaining = (startDate: string) => {
  const now = new Date();
  const start = new Date(startDate);
  const diffMs = start.getTime() - now.getTime();
  if (diffMs < 0) return "Started";
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  const diffHours = Math.floor(
    (diffMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60),
  );
  if (diffDays > 0) return `${diffDays}d ${diffHours}h left`;
  if (diffHours > 0) return `${diffHours}h left`;
  return "Starting soon";
};

const ActivitiesScreen: React.FC = ({ navigation }: any) => {
  const { user } = useAuth();
  const isFocused=useIsFocused();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<FilterKey>("all");
  const [refreshing, setRefreshing] = useState(false);

  const studentComponent =
    user?.nstp_component || user?.student?.nstp_component_selected;

  const {
    data: activities,
    isLoading,
    isError,
    error,
    isFetching,
    refetch,
  } = useQuery<Activity[]>({
    queryKey: ["student", user?.id, "activities"],
    enabled: isFocused && !!user?.id,
    refetchInterval: isFocused ? 10000 : false,
    queryFn: async () => {
      const response = await studentApi.getActivities();
      return parseActivityFeed<Activity>(response);
    },
  });

  const registerMutation = useMutation({
    mutationFn: async (id: number) => {
      return await studentApi.registerActivity(id);
    },
    onMutate: async (id: number) => {
      await queryClient.cancelQueries({ queryKey: ["student", user?.id, "activities"] });
      const previous = queryClient.getQueryData<Activity[]>([
        "student",
        user?.id,
        "activities",
      ]);

      if (previous) {
        queryClient.setQueryData<Activity[]>(
          ["student", user?.id, "activities"],
          previous.map((a) =>
            a.id === id ? { ...a, is_registered: true } : a,
          ),
        );
      }
      return { previous };
    },
    onSuccess: (res: any) => {
      queryClient.invalidateQueries({ queryKey: ["student", user?.id, "activities"] });

      if (res?.queued) {
        Alert.alert(
          "Registration Queued",
          "You're offline. Your activity registration is queued and will be submitted when you're back online.",
        );
        return;
      }
      Alert.alert("Success", "Successfully registered for the activity!");
    },
    onError: (error: any, _id, context: any) => {
      if (context?.previous) {
        queryClient.setQueryData(["student", user?.id, "activities"], context.previous);
      }
      Alert.alert(
        "Error",
        error.response?.data?.message || "Failed to register",
      );
    },
  });

  // The server already enforces component and enrolled-section visibility.
  const componentFilteredActivities = activities || [];

  const filteredActivities = componentFilteredActivities.filter((a) =>
    matchesFilter(a, filter),
  );

  const countFor = (key: FilterKey) =>
    componentFilteredActivities.filter((a) => matchesFilter(a, key)).length;

  const handleRefresh = async () => {
    setRefreshing(true);
    try { await refetch(); } finally { setRefreshing(false); }
  };

  const handleRegister = (activity: Activity) => {
    if (activity.is_registered) {
      Alert.alert(
        "Already Registered",
        "You are already registered for this activity",
      );
      return;
    }
    Alert.alert(
      "Register for Activity",
      `Are you sure you want to register for "${activity.title}"?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Register",
          onPress: () => registerMutation.mutate(activity.id),
        },
      ],
    );
  };

  /* ---------------- Loading ---------------- */
  if (isLoading && !refreshing) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.navy[600]} />
        <Text style={styles.loadingText}>Loading activitiesâ€¦</Text>
      </View>
    );
  }

  const listHeader = (
    <View>
      <View style={styles.overscroll} pointerEvents="none" />

      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <View style={styles.headerText}>
            <Text style={styles.title}>Activities</Text>
            <Text style={styles.subtitle}>Register, attend and earn hours</Text>
          </View>
          {!!studentComponent && (
            <View style={styles.headerChip}>
              <Ionicons name="flag-outline" size={13} color={colors.gold[200]} />
              <Text style={styles.headerChipText}>
                {getComponentLabel(studentComponent)}
              </Text>
            </View>
          )}
        </View>
      </View>

      {/* Summary */}
      <View style={styles.summary}>
        <SummaryItem value={countFor("registered")} label="Registered" />
        <View style={styles.summaryDivider} />
        <SummaryItem value={countFor("upcoming")} label="Upcoming" />
        <View style={styles.summaryDivider} />
        <SummaryItem value={countFor("ongoing")} label="Ongoing" />
      </View>

      <View style={styles.staleWrap}>
        <StaleIndicator />
      </View>

      {isError && componentFilteredActivities.length > 0 && <View style={styles.staleWrap} accessibilityRole="alert"><Text style={styles.emptyText}>Could not refresh activities. Showing the last loaded list. {activityLoadMessage(error)}</Text><TouchableOpacity accessibilityRole="button" disabled={isFetching} onPress={()=>void refetch()}><Text style={styles.linkText}>Retry</Text></TouchableOpacity></View>}
      {/* Filters */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRow}
        accessibilityRole="tablist"
      >
        {FILTER_OPTIONS.map((option) => {
          const active = filter === option.key;
          return (
            <TouchableOpacity
              key={option.key}
              style={[styles.filterChip, active && styles.filterChipActive]}
              onPress={() => setFilter(option.key)}
              activeOpacity={0.8}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.filterText, active && styles.filterTextActive]}>
                {option.label}
              </Text>
              <View style={[styles.filterCount, active && styles.filterCountActive]}>
                <Text
                  style={[styles.filterCountText, active && styles.filterCountTextActive]}
                >
                  {countFor(option.key)}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );

  const renderActivity = ({ item }: { item: Activity }) => {
    const statusColor = getStatusColor(item.status);
    const start = new Date(item.start_datetime);
    const end = new Date(item.end_datetime);
    const canRegister = !item.is_registered && item.status === "upcoming";
    const isPendingThis =
      registerMutation.isPending && registerMutation.variables === item.id;

    return (
      <TouchableOpacity
        style={styles.card}
        activeOpacity={0.8}
        onPress={() => navigation.navigate("ActivityDetail", { id: item.id })}
        accessibilityRole="button"
        accessibilityLabel={`${item.title}, ${getStatusLabel(item.status)}${item.is_registered ? ", registered" : ""}`}
      >
        {/* Top row */}
        <View style={styles.cardTop}>
          <View style={styles.badgeRow}>
            <View style={[styles.statusPill, { backgroundColor: statusColor + "20" }]}>
              <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
              <Text style={styles.statusPillText}>{getStatusLabel(item.status)}</Text>
            </View>
            {item.is_registered && (
              <View style={styles.registeredPill}>
                <Ionicons name="checkmark" size={12} color={colors.green[700]} />
                <Text style={styles.registeredText}>Registered</Text>
              </View>
            )}
          </View>
          <View style={styles.componentBadge}>
            <Text style={styles.componentBadgeText}>
              {getComponentLabel(item.component_type)}
            </Text>
          </View>
        </View>

        {/* Main row: date tile + info */}
        <View style={styles.mainRow}>
          <View style={styles.dateTile}>
            <Text style={styles.dateMonth}>
              {start.toLocaleDateString("en-US", { month: "short" }).toUpperCase()}
            </Text>
            <Text style={styles.dateDay}>{start.getDate()}</Text>
          </View>
          <View style={styles.mainInfo}>
            <Text style={styles.cardTitle} numberOfLines={2}>
              {item.title}
            </Text>
            {!!item.description && (
              <Text style={styles.cardDescription} numberOfLines={2}>
                {item.description}
              </Text>
            )}
          </View>
        </View>

        {/* Meta */}
        <View style={styles.metaWrap}>
          <MetaItem
            icon="time-outline"
            text={`${start.toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            })} â€“ ${end.toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            })}`}
          />
          <MetaItem icon="hourglass-outline" text={`${item.training_hours}h training`} />
          {!!item.venue && <MetaItem icon="location-outline" text={item.venue} />}
        </View>

        {/* Footer */}
        <View style={styles.cardFooter}>
          <View style={styles.footerLeft}>
            {item.status === "upcoming" && (
              <View style={styles.footerItem}>
                <Ionicons name="timer-outline" size={15} color={colors.primary[500]} />
                <Text style={styles.timeRemaining}>
                  {getTimeRemaining(item.start_datetime)}
                </Text>
              </View>
            )}
            {item.participants_count !== undefined && (
              <View style={styles.footerItem}>
                <Ionicons name="people-outline" size={15} color={colors.gray[500]} />
                <Text style={styles.participants}>{item.participants_count}</Text>
              </View>
            )}
          </View>

          <TouchableOpacity
            style={[styles.registerButton, !canRegister && styles.registerButtonOff]}
            onPress={() => handleRegister(item)}
            disabled={!canRegister || registerMutation.isPending}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityState={{ disabled: !canRegister, busy: isPendingThis }}
          >
            {isPendingThis ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={[styles.registerText, !canRegister && styles.registerTextOff]}>
                {item.is_registered
                  ? "Registered"
                  : item.status !== "upcoming"
                    ? "Closed"
                    : "Register"}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />
      <FlatList
        data={filteredActivities}
        keyExtractor={(item) => item.id.toString()}
        renderItem={renderActivity}
        ListHeaderComponent={listHeader}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor="#FFFFFF"
            colors={[colors.navy[600]]}
          />
        }
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <View style={styles.emptyIconWrap}>
              <Ionicons name="calendar-outline" size={34} color={colors.gold[700]} />
            </View>
            <Text style={styles.emptyTitle}>{isError ? 'Could not load activities' : 'No activities found'}</Text>
            <Text style={styles.emptyText}>
              {isError ? activityLoadMessage(error) : filter === "registered"
                ? "You haven't registered for any activities yet."
                : filter === "available" ? "No activities are open for registration right now."
                : "No activities match this view. Your enrolled classes determine which activities you can see."}
            </Text>
            {isError && <TouchableOpacity accessibilityRole="button" disabled={isFetching} onPress={()=>void refetch()}><Text style={styles.linkText}>{isFetching ? 'Trying again…' : 'Retry'}</Text></TouchableOpacity>}
            {filter !== "all" && (
              <TouchableOpacity onPress={() => setFilter("all")} accessibilityRole="button">
                <Text style={styles.linkText}>Show all activities</Text>
              </TouchableOpacity>
            )}
          </View>
        }
      />
    </View>
  );
};

/* ------------------------------------------------------------------ */

const SummaryItem: React.FC<{ value: number; label: string }> = ({ value, label }) => (
  <View style={styles.summaryItem} accessibilityLabel={`${label}: ${value}`}>
    <Text style={styles.summaryValue}>{value}</Text>
    <Text style={styles.summaryLabel}>{label}</Text>
  </View>
);

const MetaItem: React.FC<{ icon: keyof typeof Ionicons.glyphMap; text: string }> = ({
  icon,
  text,
}) => (
  <View style={styles.metaItem}>
    <Ionicons name={icon} size={15} color={colors.gold[700]} />
    <Text style={styles.metaText} numberOfLines={1}>
      {text}
    </Text>
  </View>
);

/* ------------------------------------------------------------------ */

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.gray[50] },
  listContent: { paddingBottom: spacing.xl, flexGrow: 1 },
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
  },
  loadingText: {
    ...typography.body,
    color: colors.gray[500],
    marginTop: spacing.md,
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
  staleWrap: { paddingHorizontal: spacing.lg, marginTop: spacing.sm },

  /* Filters */
  filterRow: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.sm,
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

  /* Cards */
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: spacing.md,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    borderWidth: 1,
    borderColor: colors.gray[200],
    shadowColor: colors.navy[900],
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  cardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.md,
  },
  badgeRow: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 999,
  },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  statusPillText: {
    ...typography.caption,
    color: colors.navy[900],
    fontWeight: "700",
    fontSize: 11,
  },
  registeredPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 999,
    backgroundColor: colors.green[100],
  },
  registeredText: {
    ...typography.caption,
    color: colors.green[700],
    fontWeight: "700",
    fontSize: 11,
  },
  componentBadge: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: colors.gray[100],
  },
  componentBadgeText: {
    ...typography.caption,
    color: colors.gray[600],
    fontWeight: "600",
    fontSize: 11,
  },
  mainRow: { flexDirection: "row", gap: spacing.md },
  dateTile: {
    width: 56,
    height: 62,
    borderRadius: 16,
    backgroundColor: colors.gold[50],
    borderWidth: 1,
    borderColor: colors.gold[200],
    alignItems: "center",
    justifyContent: "center",
  },
  dateMonth: {
    ...typography.caption,
    color: colors.gold[700],
    fontWeight: "700",
    fontSize: 11,
    letterSpacing: 0.8,
  },
  dateDay: {
    ...typography.h2,
    color: colors.navy[900],
    fontWeight: "800",
    fontSize: 24,
    lineHeight: 28,
  },
  mainInfo: { flex: 1 },
  cardTitle: {
    ...typography.h3,
    color: colors.navy[900],
    fontWeight: "700",
  },
  cardDescription: {
    ...typography.bodySmall,
    color: colors.gray[600],
    lineHeight: 19,
    marginTop: 4,
  },
  metaWrap: {
    gap: 8,
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.gray[100],
  },
  metaItem: { flexDirection: "row", alignItems: "center", gap: 8 },
  metaText: {
    ...typography.bodySmall,
    color: colors.navy[700],
    fontSize: 13,
    flex: 1,
  },
  cardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: spacing.md,
    paddingTop: spacing.sm + 2,
    borderTopWidth: 1,
    borderTopColor: colors.gray[100],
  },
  footerLeft: { flexDirection: "row", alignItems: "center", gap: spacing.md, flex: 1 },
  footerItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  timeRemaining: {
    ...typography.caption,
    color: colors.primary[500],
    fontWeight: "600",
    fontSize: 12,
  },
  participants: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
  },
  registerButton: {
    minWidth: 104,
    minHeight: 40,
    paddingHorizontal: spacing.md,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.navy[600],
  },
  registerButtonOff: { backgroundColor: colors.gray[100] },
  registerText: { color: "#FFFFFF", fontWeight: "700", fontSize: 13 },
  registerTextOff: { color: colors.gray[500] },

  /* Empty */
  emptyState: {
    alignItems: "center",
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.xl,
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
  emptyTitle: { ...typography.h3, color: colors.navy[900], fontWeight: "700" },
  emptyText: {
    ...typography.bodySmall,
    color: colors.gray[500],
    textAlign: "center",
    marginTop: spacing.xs,
  },
  linkText: {
    ...typography.bodySmall,
    color: colors.primary[500],
    fontWeight: "600",
    marginTop: spacing.sm,
  },
});

export default ActivitiesScreen;