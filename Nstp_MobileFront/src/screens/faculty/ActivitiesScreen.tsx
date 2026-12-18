// src/screens/faculty/ActivitiesScreen.tsx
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
import { api } from "../../api/client";
import { useAuth } from "../../contexts/AuthContext";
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
  participants_count: number;
  created_at: string;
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
      return "All Components";
  }
};

const getComponentColor = (type: string) => {
  switch (type) {
    case "cwts":
      return { bg: colors.primary[100], text: colors.primary[700] };
    case "rotc":
      return { bg: colors.red[100], text: colors.red[700] };
    case "lts":
      return { bg: colors.green[100], text: colors.green[700] };
    default:
      return { bg: colors.gray[100], text: colors.gray[700] };
  }
};

const FacultyActivitiesScreen: React.FC = ({ navigation }: any) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<string>("all");
  const [refreshing, setRefreshing] = useState(false);

  const facultyComponent = user?.nstp_component;

  const {
    data: activities,
    isLoading,
    refetch,
  } = useQuery<Activity[]>({
    queryKey: ["faculty", "activities"],
    queryFn: async () => {
      const response = await api.get("/activities");
      return response.data.data;
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await api.delete(`/activities/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["faculty", "activities"] });
      Alert.alert("Success", "Activity deleted successfully");
    },
    onError: (error: any) => {
      Alert.alert(
        "Error",
        error.response?.data?.message || "Failed to delete activity",
      );
    },
  });

  const getComponentFilteredActivities = () => {
    if (!activities) return [];
    return activities.filter((activity) => {
      if (activity.component_type === "all") return true;
      if (facultyComponent && activity.component_type === facultyComponent)
        return true;
      return false;
    });
  };

  const componentFilteredActivities = getComponentFilteredActivities();

  const filteredActivities = componentFilteredActivities.filter((activity) => {
    if (filter === "all") return true;
    return activity.status === filter;
  });

  const handleRefresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };

  const handleDelete = (activity: Activity) => {
    Alert.alert(
      "Delete Activity",
      `Are you sure you want to delete "${activity.title}"?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          onPress: () => deleteMutation.mutate(activity.id),
          style: "destructive",
        },
      ],
    );
  };

  const filterOptions = [
    { key: "all", label: "All", count: componentFilteredActivities.length },
    { key: "upcoming", label: "Upcoming", count: componentFilteredActivities.filter((a) => a.status === "upcoming").length },
    { key: "ongoing", label: "Ongoing", count: componentFilteredActivities.filter((a) => a.status === "ongoing").length },
    { key: "completed", label: "Completed", count: componentFilteredActivities.filter((a) => a.status === "completed").length },
  ];

  const renderActivity = ({ item }: { item: Activity }) => {
    const comp = getComponentColor(item.component_type);
    return (
      <TouchableOpacity
        style={styles.card}
        activeOpacity={0.75}
        onPress={() =>
          navigation.navigate("ActivityDetail", { id: item.id, activity: item })
        }
      >
        <View style={styles.cardTop}>
          <View style={[styles.componentBadge, { backgroundColor: comp.bg }]}>
            <Text style={[styles.componentBadgeText, { color: comp.text }]}>
              {getComponentLabel(item.component_type)}
            </Text>
          </View>
          <View style={styles.statusWrap}>
            <View
              style={[
                styles.statusDot,
                { backgroundColor: getStatusColor(item.status) },
              ]}
            />
            <Text style={styles.statusText}>{getStatusLabel(item.status)}</Text>
          </View>
        </View>

        <Text style={styles.activityTitle} numberOfLines={2}>
          {item.title}
        </Text>
        <Text style={styles.activityDescription} numberOfLines={2}>
          {item.description}
        </Text>

        <View style={styles.metaRow}>
          <View style={styles.metaItem}>
            <Ionicons name="calendar-outline" size={14} color={colors.gray[500]} />
            <Text style={styles.metaText}>
              {new Date(item.start_datetime).toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
              })}
            </Text>
          </View>
          <View style={styles.metaItem}>
            <Ionicons name="time-outline" size={14} color={colors.gray[500]} />
            <Text style={styles.metaText}>
              {new Date(item.start_datetime).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </Text>
          </View>
          <View style={styles.metaItem}>
            <Ionicons name="hourglass-outline" size={14} color={colors.gray[500]} />
            <Text style={styles.metaText}>{item.training_hours}h</Text>
          </View>
          <View style={styles.metaItem}>
            <Ionicons name="people-outline" size={14} color={colors.gray[500]} />
            <Text style={styles.metaText}>{item.participants_count || 0}</Text>
          </View>
        </View>

        <View style={styles.cardFooter}>
          <TouchableOpacity
            style={styles.viewButton}
            onPress={() =>
              navigation.navigate("ActivityDetail", { id: item.id, activity: item })
            }
          >
            <Ionicons name="eye-outline" size={16} color={colors.navy[600]} />
            <Text style={styles.viewButtonText}>View</Text>
          </TouchableOpacity>
          <View style={styles.actionButtons}>
            <TouchableOpacity
              style={styles.editButton}
              onPress={() =>
                navigation.navigate("ActivityCreate", { id: item.id })
              }
            >
              <Ionicons name="create-outline" size={16} color={colors.primary[600]} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.deleteButton}
              onPress={() => handleDelete(item)}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending && deleteMutation.variables === item.id ? (
                <ActivityIndicator size="small" color={colors.red[600]} />
              ) : (
                <Ionicons name="trash-outline" size={16} color={colors.red[600]} />
              )}
            </TouchableOpacity>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  if (isLoading && !refreshing) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.navy[600]} />
        <Text style={styles.loadingText}>Loading activities…</Text>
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
            <Text style={styles.subtitle}>
              Manage activities for your component
            </Text>
          </View>
          <TouchableOpacity
            style={styles.createButton}
            onPress={() => navigation.navigate("ActivityCreate")}
            activeOpacity={0.85}
          >
            <Ionicons name="add" size={18} color={colors.navy[900]} />
            <Text style={styles.createButtonText}>Create</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Summary */}
      <View style={styles.summary}>
        <SummaryItem value={componentFilteredActivities.length} label="Total" />
        <View style={styles.summaryDivider} />
        <SummaryItem
          value={componentFilteredActivities.filter((a) => a.status === "upcoming").length}
          label="Upcoming"
          accent={colors.primary[500]}
        />
        <View style={styles.summaryDivider} />
        <SummaryItem
          value={componentFilteredActivities.filter((a) => a.status === "ongoing").length}
          label="Ongoing"
          accent={colors.yellow[500]}
        />
        <View style={styles.summaryDivider} />
        <SummaryItem
          value={componentFilteredActivities.filter((a) => a.status === "completed").length}
          label="Completed"
          accent={colors.green[500]}
        />
      </View>

      {/* Filters */}
      <View style={styles.filterRow}>
        {filterOptions.map((opt) => {
          const active = filter === opt.key;
          return (
            <TouchableOpacity
              key={opt.key}
              style={[styles.filterChip, active && styles.filterChipActive]}
              onPress={() => setFilter(opt.key)}
              activeOpacity={0.8}
            >
              <Text style={[styles.filterText, active && styles.filterTextActive]}>
                {opt.label}
              </Text>
              <View style={[styles.filterCount, active && styles.filterCountActive]}>
                <Text
                  style={[styles.filterCountText, active && styles.filterCountTextActive]}
                >
                  {opt.count}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );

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
            <Text style={styles.emptyTitle}>No activities found</Text>
            <Text style={styles.emptyText}>
              {filter !== "all"
                ? "Try a different filter."
                : "Create your first activity to get started."}
            </Text>
            {filter === "all" && (
              <TouchableOpacity
                style={styles.emptyButton}
                onPress={() => navigation.navigate("ActivityCreate")}
                activeOpacity={0.85}
              >
                <Ionicons name="add" size={18} color="#FFFFFF" />
                <Text style={styles.emptyButtonText}>Create Activity</Text>
              </TouchableOpacity>
            )}
          </View>
        }
      />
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
  listContent: { paddingBottom: spacing.xl },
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
  createButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 10,
    paddingLeft: 12,
    paddingRight: 16,
    borderRadius: 999,
    backgroundColor: colors.gold[200],
  },
  createButtonText: {
    color: colors.navy[900],
    fontWeight: "700",
    fontSize: 14,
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
    fontSize: 11,
    marginTop: 2,
  },
  summaryDivider: { width: 1, height: 32, backgroundColor: colors.gray[200] },

  /* Filters */
  filterRow: {
    flexDirection: "row",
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
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: spacing.sm,
  },
  componentBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  componentBadgeText: {
    ...typography.caption,
    fontWeight: "700",
    fontSize: 11,
  },
  statusWrap: { flexDirection: "row", alignItems: "center", gap: 6 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusText: {
    ...typography.caption,
    color: colors.gray[600],
    fontWeight: "600",
    fontSize: 12,
  },
  activityTitle: {
    ...typography.h3,
    color: colors.navy[900],
    fontWeight: "700",
  },
  activityDescription: {
    ...typography.bodySmall,
    color: colors.gray[500],
    marginTop: 4,
    lineHeight: 20,
  },
  metaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.md,
    marginTop: spacing.md,
    paddingTop: spacing.sm + 2,
    borderTopWidth: 1,
    borderTopColor: colors.gray[100],
  },
  metaItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  metaText: {
    ...typography.caption,
    color: colors.gray[600],
    fontSize: 12,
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
  viewButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: colors.gray[100],
  },
  viewButtonText: {
    ...typography.caption,
    color: colors.navy[600],
    fontWeight: "600",
    fontSize: 12,
  },
  actionButtons: { flexDirection: "row", gap: spacing.sm },
  editButton: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primary[100],
  },
  deleteButton: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.red[100],
  },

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
  emptyButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.navy[600],
    paddingHorizontal: spacing.lg,
    paddingVertical: 14,
    borderRadius: 14,
    marginTop: spacing.lg,
  },
  emptyButtonText: { color: "#FFFFFF", fontWeight: "700", fontSize: 15 },
});

export default FacultyActivitiesScreen;