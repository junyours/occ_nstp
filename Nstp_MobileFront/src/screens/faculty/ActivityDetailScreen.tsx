// src/screens/faculty/ActivityDetailScreen.tsx
import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Alert,
  Share,
  Modal,
  FlatList,
  ActivityIndicator,
  Platform,
  StatusBar,
} from "react-native";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../../api/client";
import { colors, spacing, typography } from "../../styles";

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
  status: "upcoming" | "ongoing" | "completed" | "cancelled";
  participants_count: number;
  created_by: number;
  created_at: string;
  creator?: {
    first_name: string;
    last_name: string;
  };
}

interface Participant {
  id: number;
  student_id: string;
  user: {
    first_name: string;
    last_name: string;
    email: string;
  };
  course: string;
  year_level: number;
  section: string;
  attendance_status: "registered" | "present" | "absent" | "excused";
  hours_earned: number;
  attended_at: string | null;
}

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

const getParticipantStatusColor = (status: string) => {
  switch (status) {
    case "present":
      return colors.green[500];
    case "registered":
      return colors.primary[500];
    case "absent":
      return colors.red[500];
    case "excused":
      return colors.yellow[500];
    default:
      return colors.gray[500];
  }
};

const getParticipantStatusLabel = (status: string) => {
  switch (status) {
    case "present":
      return "Present";
    case "registered":
      return "Registered";
    case "absent":
      return "Absent";
    case "excused":
      return "Excused";
    default:
      return status;
  }
};

const ActivityDetailScreen: React.FC = ({ route, navigation }: any) => {
  const { id } = route.params || {};

  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const [showParticipants, setShowParticipants] = useState(false);
  const [participantFilter, setParticipantFilter] = useState<string>("all");

  const {
    data: activity,
    isLoading,
    error,
    refetch,
  } = useQuery<ActivityDetail>({
    queryKey: ["faculty", "activity", id],
    queryFn: async () => {
      const response = await api.get(`/activities/${id}`);
      return response.data.data;
    },
    enabled: !!id,
  });

  const { data: participants, isLoading: participantsLoading } = useQuery<
    Participant[]
  >({
    queryKey: ["faculty", "activity", id, "participants"],
    queryFn: async () => {
      const response = await api.get(`/activities/${id}/participants`);
      return response.data.data;
    },
    enabled: showParticipants && !!id,
  });

  const updateStatusMutation = useMutation({
    mutationFn: async ({ status }: { status: string }) => {
      const response = await api.put(`/activities/${id}`, { status });
      return response.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["faculty", "activity", id] });
      queryClient.invalidateQueries({ queryKey: ["faculty", "activities"] });
      Alert.alert("Success", "Activity status updated successfully");
    },
    onError: (error: any) => {
      Alert.alert(
        "Error",
        error.response?.data?.message || "Failed to update status",
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      await api.delete(`/activities/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["faculty", "activities"] });
      Alert.alert("Success", "Activity deleted successfully");
      navigation.goBack();
    },
    onError: (error: any) => {
      Alert.alert(
        "Error",
        error.response?.data?.message || "Failed to delete activity",
      );
    },
  });

  const updateParticipantStatusMutation = useMutation({
    mutationFn: async ({
      participantId,
      status,
    }: {
      participantId: number;
      status: string;
    }) => {
      const response = await api.put(
        `/activities/${id}/participants/${participantId}`,
        { attendance_status: status },
      );
      return response.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["faculty", "activity", id, "participants"],
      });
      Alert.alert("Success", "Participant status updated");
    },
    onError: (error: any) => {
      Alert.alert(
        "Error",
        error.response?.data?.message || "Failed to update participant status",
      );
    },
  });

  const removeParticipantMutation = useMutation({
    mutationFn: async (participantId: number) => {
      await api.delete(`/activities/${id}/participants/${participantId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["faculty", "activity", id, "participants"],
      });
      Alert.alert("Success", "Participant removed successfully");
    },
    onError: (error: any) => {
      Alert.alert(
        "Error",
        error.response?.data?.message || "Failed to remove participant",
      );
    },
  });

  const handleRefresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };

  const handleStatusChange = (newStatus: string) => {
    Alert.alert(
      "Update Status",
      `Change activity status to "${getStatusLabel(newStatus)}"?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Update",
          onPress: () => updateStatusMutation.mutate({ status: newStatus }),
        },
      ],
    );
  };

  const handleDelete = () => {
    Alert.alert(
      "Delete Activity",
      "Are you sure you want to delete this activity? This action cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          onPress: () => deleteMutation.mutate(),
          style: "destructive",
        },
      ],
    );
  };

  const handleShare = async () => {
    if (!activity) return;
    try {
      await Share.share({
        title: activity.title,
        message: `${activity.title}\n\n${activity.description}\n\n📅 ${new Date(activity.start_datetime).toLocaleString()}\n📍 ${activity.venue || "TBA"}\n⏱️ ${activity.training_hours} hours`,
      });
    } catch (error) {
      Alert.alert("Error", "Failed to share");
    }
  };

  const handleParticipantStatusChange = (
    participantId: number,
    status: string,
  ) => {
    updateParticipantStatusMutation.mutate({ participantId, status });
  };

  const handleRemoveParticipant = (participantId: number, name: string) => {
    Alert.alert(
      "Remove Participant",
      `Are you sure you want to remove ${name} from this activity?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          onPress: () => removeParticipantMutation.mutate(participantId),
          style: "destructive",
        },
      ],
    );
  };

  const filteredParticipants = participants?.filter((p) => {
    if (participantFilter === "all") return true;
    return p.attendance_status === participantFilter;
  });

  if (isLoading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.navy[600]} />
        <Text style={styles.loadingText}>Loading activity details…</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.centered}>
        <View style={[styles.stateIconWrap, { backgroundColor: "#FEF2F2" }]}>
          <Ionicons name="alert-circle" size={36} color={colors.red[500]} />
        </View>
        <Text style={styles.stateTitle}>Couldn't load activity</Text>
        <Text style={styles.stateText}>
          {(error as any)?.response?.data?.message ||
            (error as Error)?.message ||
            "Please try again."}
        </Text>
        <TouchableOpacity
          style={styles.primaryButton}
          onPress={() => refetch()}
          activeOpacity={0.85}
        >
          <Ionicons name="refresh" size={18} color="#FFFFFF" />
          <Text style={styles.primaryButtonText}>Try again</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.secondaryButton}
          onPress={() => navigation.goBack()}
          activeOpacity={0.85}
        >
          <Text style={styles.secondaryButtonText}>Go back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (!activity) {
    return (
      <View style={styles.centered}>
        <View style={styles.stateIconWrap}>
          <Ionicons name="calendar-outline" size={36} color={colors.gray[400]} />
        </View>
        <Text style={styles.stateTitle}>Activity not found</Text>
        <TouchableOpacity
          style={styles.secondaryButton}
          onPress={() => navigation.goBack()}
        >
          <Text style={styles.secondaryButtonText}>Go back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const statusColor = getStatusColor(activity.status);

  return (
    <View style={styles.flex}>
      <StatusBar barStyle="light-content" />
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

        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerChips}>
            <View style={styles.headerChip}>
              <View
                style={[styles.statusDot, { backgroundColor: statusColor }]}
              />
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
          </View>
          <Text style={styles.title}>{activity.title}</Text>
          <View style={styles.metaRow}>
            <Text style={styles.metaText}>
              {activity.creator?.first_name} {activity.creator?.last_name}
            </Text>
            <Text style={styles.metaDot}>•</Text>
            <Text style={styles.metaText}>
              {new Date(activity.created_at).toLocaleDateString()}
            </Text>
          </View>
        </View>

        {/* Description */}
        <View style={styles.descriptionCard}>
          <Text style={styles.descriptionLabel}>Description</Text>
          <Text style={styles.descriptionText}>{activity.description}</Text>
        </View>

        {/* Stats grid */}
        <View style={styles.statsCard}>
          <View style={styles.statItem}>
            <Ionicons name="calendar-outline" size={20} color={colors.gold[700]} />
            <Text style={styles.statValue} numberOfLines={2}>
              {new Date(activity.start_datetime).toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
              })}
            </Text>
            <Text style={styles.statLabel}>Date</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statItem}>
            <Ionicons name="time-outline" size={20} color={colors.gold[700]} />
            <Text style={styles.statValue} numberOfLines={2}>
              {new Date(activity.start_datetime).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </Text>
            <Text style={styles.statLabel}>Time</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statItem}>
            <Ionicons name="hourglass-outline" size={20} color={colors.gold[700]} />
            <Text style={styles.statValue}>{activity.training_hours}h</Text>
            <Text style={styles.statLabel}>Duration</Text>
          </View>
        </View>

        {/* Detail rows */}
        <View style={styles.detailsCard}>
          {!!activity.venue && (
            <View style={styles.detailRow}>
              <Ionicons name="location-outline" size={18} color={colors.gray[500]} />
              <Text style={styles.detailLabel}>Venue</Text>
              <Text style={styles.detailValue} numberOfLines={2}>
                {activity.venue}
              </Text>
            </View>
          )}
          <View style={styles.detailRow}>
            <Ionicons name="people-outline" size={18} color={colors.gray[500]} />
            <Text style={styles.detailLabel}>Participants</Text>
            <Text style={styles.detailValue}>
              {activity.participants_count || 0}
              {activity.max_participants > 0
                ? ` / ${activity.max_participants}`
                : " (Unlimited)"}
            </Text>
          </View>
          <View style={styles.detailRow}>
            <Ionicons name="time-outline" size={18} color={colors.gray[500]} />
            <Text style={styles.detailLabel}>End</Text>
            <Text style={styles.detailValue} numberOfLines={2}>
              {new Date(activity.end_datetime).toLocaleString()}
            </Text>
          </View>
        </View>

        {/* Action buttons */}
        <View style={styles.actionRow}>
          <TouchableOpacity
            style={[styles.actionButton, styles.participantsButton]}
            onPress={() => setShowParticipants(true)}
            activeOpacity={0.85}
          >
            <Ionicons name="people-outline" size={20} color="#FFFFFF" />
            <Text style={styles.actionPrimaryText}>Participants</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.actionButton, styles.actionSecondary]}
            onPress={handleShare}
            activeOpacity={0.85}
          >
            <Ionicons name="share-outline" size={20} color={colors.navy[600]} />
            <Text style={styles.actionSecondaryText}>Share</Text>
          </TouchableOpacity>
        </View>

        {/* Status management */}
        <View style={styles.statusCard}>
          <Text style={styles.sectionTitle}>Update status</Text>
          <View style={styles.statusOptions}>
            {["upcoming", "ongoing", "completed", "cancelled"].map((status) => {
              const isActive = activity.status === status;
              return (
                <TouchableOpacity
                  key={status}
                  style={[
                    styles.statusOption,
                    isActive && {
                      backgroundColor: getStatusColor(status),
                      borderColor: getStatusColor(status),
                    },
                  ]}
                  onPress={() => handleStatusChange(status)}
                  disabled={isActive || updateStatusMutation.isPending}
                  activeOpacity={0.85}
                >
                  <Text
                    style={[
                      styles.statusOptionText,
                      isActive && styles.statusOptionTextActive,
                    ]}
                  >
                    {getStatusLabel(status)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Edit & Delete */}
        <View style={styles.actionRow}>
          <TouchableOpacity
            style={[styles.actionButton, styles.editFullButton]}
            onPress={() =>
              navigation.navigate("ActivityCreate", { id: activity.id })
            }
            activeOpacity={0.85}
          >
            <Ionicons name="create-outline" size={18} color={colors.primary[700]} />
            <Text style={styles.editFullButtonText}>Edit activity</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.actionButton, styles.deleteFullButton]}
            onPress={handleDelete}
            disabled={deleteMutation.isPending}
            activeOpacity={0.85}
          >
            {deleteMutation.isPending ? (
              <ActivityIndicator color={colors.red[700]} size="small" />
            ) : (
              <>
                <Ionicons name="trash-outline" size={18} color={colors.red[700]} />
                <Text style={styles.deleteFullButtonText}>Delete</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Participants Modal */}
      <Modal
        visible={showParticipants}
        animationType="slide"
        onRequestClose={() => setShowParticipants(false)}
      >
        <View style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <View>
              <Text style={styles.modalTitle}>Participants</Text>
              <Text style={styles.modalSubtitle}>
                {participants?.length || 0} registered
              </Text>
            </View>
            <TouchableOpacity
              style={styles.modalCloseButton}
              onPress={() => setShowParticipants(false)}
            >
              <Ionicons name="close" size={24} color={colors.gray[500]} />
            </TouchableOpacity>
          </View>

          {/* Filters */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.modalFilterRow}
          >
            {["all", "registered", "present", "absent", "excused"].map(
              (filter) => {
                const active = participantFilter === filter;
                return (
                  <TouchableOpacity
                    key={filter}
                    style={[
                      styles.modalFilterChip,
                      active && styles.modalFilterChipActive,
                    ]}
                    onPress={() => setParticipantFilter(filter)}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.modalFilterText,
                        active && styles.modalFilterTextActive,
                      ]}
                    >
                      {filter.charAt(0).toUpperCase() + filter.slice(1)}
                    </Text>
                  </TouchableOpacity>
                );
              },
            )}
          </ScrollView>

          {participantsLoading ? (
            <View style={styles.modalLoading}>
              <ActivityIndicator size="large" color={colors.navy[600]} />
              <Text style={styles.loadingText}>Loading participants…</Text>
            </View>
          ) : (
            <FlatList
              data={filteredParticipants}
              keyExtractor={(item) => item.id.toString()}
              contentContainerStyle={styles.participantList}
              ListEmptyComponent={
                <View style={styles.emptyState}>
                  <View style={styles.emptyIconWrap}>
                    <Ionicons
                      name="people-outline"
                      size={34}
                      color={colors.gold[700]}
                    />
                  </View>
                  <Text style={styles.emptyTitle}>No participants</Text>
                  <Text style={styles.emptyText}>
                    {participantFilter !== "all"
                      ? `No participants with status "${participantFilter}"`
                      : "No students have registered yet."}
                  </Text>
                </View>
              }
              renderItem={({ item }) => {
                const pColor = getParticipantStatusColor(item.attendance_status);
                return (
                  <View style={styles.participantCard}>
                    <View style={styles.participantTop}>
                      <View style={styles.participantAvatar}>
                        <Text style={styles.participantAvatarText}>
                          {item.user.first_name.charAt(0)}
                          {item.user.last_name.charAt(0)}
                        </Text>
                      </View>
                      <View style={styles.participantInfo}>
                        <Text style={styles.participantName} numberOfLines={1}>
                          {item.user.first_name} {item.user.last_name}
                        </Text>
                        <Text style={styles.participantId}>{item.student_id}</Text>
                        <Text style={styles.participantCourse} numberOfLines={1}>
                          {item.course} - Yr {item.year_level}
                          {item.section && ` - Sec ${item.section}`}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.participantStatusPill,
                          { backgroundColor: pColor + "20" },
                        ]}
                      >
                        <View
                          style={[
                            styles.participantStatusDot,
                            { backgroundColor: pColor },
                          ]}
                        />
                        <Text
                          style={[
                            styles.participantStatusText,
                            { color: pColor },
                          ]}
                        >
                          {getParticipantStatusLabel(item.attendance_status)}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.participantActions}>
                      <TouchableOpacity
                        style={[styles.participantBtn, styles.presentBtn]}
                        onPress={() =>
                          handleParticipantStatusChange(item.id, "present")
                        }
                        activeOpacity={0.85}
                      >
                        <Ionicons
                          name="checkmark-circle-outline"
                          size={16}
                          color={colors.green[700]}
                        />
                        <Text style={styles.presentBtnText}>Present</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.participantBtn, styles.absentBtn]}
                        onPress={() =>
                          handleParticipantStatusChange(item.id, "absent")
                        }
                        activeOpacity={0.85}
                      >
                        <Ionicons
                          name="close-circle-outline"
                          size={16}
                          color={colors.red[700]}
                        />
                        <Text style={styles.absentBtnText}>Absent</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.participantBtn, styles.excusedBtn]}
                        onPress={() =>
                          handleParticipantStatusChange(item.id, "excused")
                        }
                        activeOpacity={0.85}
                      >
                        <Ionicons
                          name="document-text-outline"
                          size={16}
                          color={colors.yellow[700]}
                        />
                        <Text style={styles.excusedBtnText}>Excused</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.participantBtn, styles.removeBtn]}
                        onPress={() =>
                          handleRemoveParticipant(
                            item.id,
                            `${item.user.first_name} ${item.user.last_name}`,
                          )
                        }
                        activeOpacity={0.85}
                      >
                        <Ionicons
                          name="trash-outline"
                          size={16}
                          color={colors.gray[600]}
                        />
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              }}
            />
          )}
        </View>
      </Modal>
    </View>
  );
};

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
    paddingTop: spacing.md,
    paddingBottom: 64,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
  headerChips: {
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
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
    marginTop: spacing.sm,
  },
  metaText: {
    ...typography.caption,
    color: colors.gold[200],
    fontSize: 12,
  },
  metaDot: {
    ...typography.caption,
    color: colors.gold[200],
    fontSize: 12,
  },

  /* Description */
  descriptionCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.gray[200],
    padding: spacing.md,
    marginTop: -40,
    marginHorizontal: spacing.lg,
    shadowColor: colors.navy[900],
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 20,
    elevation: 8,
  },
  descriptionLabel: {
    ...typography.caption,
    color: colors.gray[500],
    fontWeight: "700",
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: 0.6,
    marginBottom: 6,
  },
  descriptionText: {
    ...typography.body,
    color: colors.gray[700],
    lineHeight: 23,
  },

  /* Stats */
  statsCard: {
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
  statItem: { flex: 1, alignItems: "center", paddingHorizontal: spacing.xs },
  statValue: {
    ...typography.bodySmall,
    color: colors.navy[900],
    fontWeight: "700",
    fontSize: 14,
    marginTop: 6,
    textAlign: "center",
  },
  statLabel: {
    ...typography.caption,
    color: colors.gray[600],
    fontSize: 11,
    marginTop: 2,
  },
  statDivider: { width: 1, height: 40, backgroundColor: colors.gold[200] },

  /* Details */
  detailsCard: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: colors.gray[200],
    borderRadius: 16,
    padding: spacing.md,
    gap: spacing.sm,
  },
  detailRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  detailLabel: {
    ...typography.bodySmall,
    color: colors.gray[500],
    width: 90,
    fontSize: 13,
  },
  detailValue: {
    ...typography.bodySmall,
    color: colors.navy[900],
    fontWeight: "600",
    flex: 1,
    fontSize: 13,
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
  participantsButton: { backgroundColor: colors.navy[600] },
  actionPrimaryText: { color: "#FFFFFF", fontWeight: "700", fontSize: 14 },
  actionSecondary: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1.5,
    borderColor: colors.navy[600],
  },
  actionSecondaryText: {
    color: colors.navy[600],
    fontWeight: "700",
    fontSize: 14,
  },

  /* Status */
  statusCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.gray[200],
    padding: spacing.md,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
  },
  sectionTitle: {
    ...typography.h3,
    color: colors.navy[900],
    fontWeight: "700",
    fontSize: 16,
    marginBottom: spacing.sm,
  },
  statusOptions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  statusOption: {
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: colors.gray[200],
    backgroundColor: "#FFFFFF",
  },
  statusOptionText: {
    ...typography.bodySmall,
    color: colors.gray[600],
    fontWeight: "600",
    fontSize: 12,
  },
  statusOptionTextActive: { color: "#FFFFFF" },

  /* Edit/Delete */
  editFullButton: {
    backgroundColor: colors.primary[50],
    borderWidth: 1.5,
    borderColor: colors.primary[200],
  },
  editFullButtonText: {
    color: colors.primary[700],
    fontWeight: "700",
    fontSize: 14,
  },
  deleteFullButton: {
    backgroundColor: colors.red[50],
    borderWidth: 1.5,
    borderColor: colors.red[200],
  },
  deleteFullButtonText: {
    color: colors.red[700],
    fontWeight: "700",
    fontSize: 14,
  },

  /* Modal */
  modalContainer: { flex: 1, backgroundColor: colors.gray[50] },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingTop: Platform.OS === "ios" ? 64 : 48,
    paddingBottom: spacing.md,
    backgroundColor: colors.navy[900],
  },
  modalTitle: {
    ...typography.h3,
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 20,
  },
  modalSubtitle: {
    ...typography.caption,
    color: colors.gold[200],
    fontSize: 12,
    marginTop: 2,
  },
  modalCloseButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.15)",
    alignItems: "center",
    justifyContent: "center",
  },
  modalFilterRow: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: colors.gray[200],
  },
  modalFilterChip: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: colors.gray[100],
    marginRight: spacing.sm,
  },
  modalFilterChipActive: { backgroundColor: colors.navy[600] },
  modalFilterText: {
    ...typography.bodySmall,
    color: colors.gray[600],
    fontWeight: "600",
    fontSize: 13,
  },
  modalFilterTextActive: { color: "#FFFFFF" },

  modalLoading: { flex: 1, justifyContent: "center", alignItems: "center" },
  participantList: { padding: spacing.lg },
  participantCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.gray[200],
  },
  participantTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  participantAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.navy[100],
    alignItems: "center",
    justifyContent: "center",
  },
  participantAvatarText: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.navy[600],
  },
  participantInfo: { flex: 1 },
  participantName: {
    ...typography.body,
    color: colors.navy[900],
    fontWeight: "700",
  },
  participantId: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 11,
    marginTop: 1,
  },
  participantCourse: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 11,
    marginTop: 1,
  },
  participantStatusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 999,
  },
  participantStatusDot: { width: 6, height: 6, borderRadius: 3 },
  participantStatusText: {
    fontSize: 10,
    fontWeight: "700",
  },
  participantActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.gray[100],
  },
  participantBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    minHeight: 36,
  },
  presentBtn: { backgroundColor: colors.green[50] },
  presentBtnText: {
    ...typography.caption,
    color: colors.green[700],
    fontWeight: "700",
    fontSize: 11,
  },
  absentBtn: { backgroundColor: colors.red[50] },
  absentBtnText: {
    ...typography.caption,
    color: colors.red[700],
    fontWeight: "700",
    fontSize: 11,
  },
  excusedBtn: { backgroundColor: colors.yellow[50] },
  excusedBtnText: {
    ...typography.caption,
    color: colors.yellow[700],
    fontWeight: "700",
    fontSize: 11,
  },
  removeBtn: { backgroundColor: colors.gray[100], width: 36, paddingHorizontal: 0 },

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

export default ActivityDetailScreen;