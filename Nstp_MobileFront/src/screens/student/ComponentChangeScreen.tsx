// src/screens/student/ComponentChangeScreen.tsx
import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  RefreshControl,
  SafeAreaView,
  StatusBar,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import { studentApi } from "../../api/client";
import StaleIndicator from "../../components/common/StaleIndicator";
import { colors, spacing, typography } from "../../styles";

interface ComponentChangeRequest {
  id: number;
  from_component: string;
  to_component: string;
  reason: string;
  status: "pending" | "approved" | "rejected";
  admin_remarks?: string;
  created_at: string;
}

interface ProfileData {
  nstp_component_selected: string;
}

type IconName = keyof typeof Ionicons.glyphMap;

const COMPONENTS: {
  key: string;
  label: string;
  icon: IconName;
  description: string;
}[] = [
  {
    key: "cwts",
    label: "CWTS",
    icon: "people",
    description: "Civic Welfare Training Service",
  },
  {
    key: "rotc",
    label: "ROTC",
    icon: "shield",
    description: "Reserve Officers Training Corps",
  },
  {
    key: "lts",
    label: "LTS",
    icon: "book",
    description: "Literacy Training Service",
  },
];

const getStatusColor = (status: string) => {
  switch (status) {
    case "approved":
      return colors.green[500];
    case "rejected":
      return colors.red[500];
    default:
      return colors.yellow[500];
  }
};

const getStatusLabel = (status: string) => {
  switch (status) {
    case "approved":
      return "Approved";
    case "rejected":
      return "Rejected";
    default:
      return "Pending review";
  }
};

const getStatusIcon = (status: string): IconName => {
  switch (status) {
    case "approved":
      return "checkmark-circle";
    case "rejected":
      return "close-circle";
    default:
      return "time";
  }
};

const ComponentChangeScreen: React.FC = () => {
  const queryClient = useQueryClient();
  const [selectedComponent, setSelectedComponent] = useState<string>("");
  const [reason, setReason] = useState("");
  const [reasonFocused, setReasonFocused] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const { data: profile, isLoading: profileLoading } = useQuery<ProfileData>({
    queryKey: ["student", "profile"],
    queryFn: async () => {
      const response = await studentApi.getProfile();
      return (response as any).data ?? response;
    },
  });

  const {
    data: requests,
    isLoading: requestsLoading,
    refetch,
  } = useQuery<ComponentChangeRequest[]>({
    queryKey: ["student", "component-requests"],
    queryFn: async () => {
      const response = await studentApi.getComponentRequests();
      return (response as any).data ?? response;
    },
  });

  const submitMutation = useMutation({
    mutationFn: async (data: { to_component: string; reason: string }) => {
      return await studentApi.requestComponentChange(data);
    },
    onSuccess: (res: any) => {
      queryClient.invalidateQueries({
        queryKey: ["student", "component-requests"],
      });
      setSelectedComponent("");
      setReason("");

      if (res?.queued) {
        Alert.alert(
          "Request Queued",
          "You're offline. Your component change request is queued and will be submitted automatically once you're back online.",
        );
        return;
      }
      Alert.alert("Success", "Component change request submitted successfully");
    },
    onError: (error: any) => {
      Alert.alert(
        "Error",
        error.response?.data?.message || "Failed to submit request",
      );
    },
  });

  const currentComponent = profile?.nstp_component_selected;
  const current = COMPONENTS.find((c) => c.key === currentComponent);
  const selected = COMPONENTS.find((c) => c.key === selectedComponent);
  const hasPending = !!requests?.some((r) => r.status === "pending");

  const handleRefresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };

  const handleSubmit = () => {
    if (!selectedComponent) {
      Alert.alert("Error", "Please select a component");
      return;
    }
    if (selectedComponent === currentComponent) {
      Alert.alert("Error", "You are already in this component");
      return;
    }
    if (!reason.trim()) {
      Alert.alert("Error", "Please provide a reason for the change");
      return;
    }

    Alert.alert(
      "Confirm Request",
      `Are you sure you want to request a change from ${currentComponent?.toUpperCase() || "Unassigned"} to ${selected?.label}?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Submit",
          onPress: () =>
            submitMutation.mutate({
              to_component: selectedComponent,
              reason: reason.trim(),
            }),
        },
      ],
    );
  };

  const isLoading = profileLoading || requestsLoading;
  const busy = submitMutation.isPending;
  const canSubmit = !!selectedComponent && !!reason.trim() && !busy;

  if (isLoading && !refreshing) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.navy[600]} />
        <Text style={styles.loadingText}>Loading your component…</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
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

          {/* ---------------- Header: current component ---------------- */}
          <View style={styles.header}>
            <Text style={styles.headerLabel}>Your current component</Text>
            <View style={styles.currentRow}>
              <View style={styles.currentIconWrap}>
                <Ionicons
                  name={current?.icon || "help"}
                  size={28}
                  color={colors.navy[900]}
                />
              </View>
              <View style={styles.currentText}>
                <Text style={styles.currentName}>
                  {currentComponent?.toUpperCase() || "Not assigned"}
                </Text>
                <Text style={styles.currentDesc}>
                  {current?.description || "Choose a component below to get started"}
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.staleWrap}>
            <StaleIndicator />
          </View>

          {/* ---------------- Pending notice ---------------- */}
          {hasPending && (
            <View style={styles.pendingBanner} accessibilityLiveRegion="polite">
              <Ionicons name="time" size={20} color={colors.gold[700]} />
              <Text style={styles.pendingText}>
                You already have a request waiting for review. You can still
                send another, but your coordinator will see both.
              </Text>
            </View>
          )}

          {/* ---------------- Choose component ---------------- */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Request a change</Text>
            <Text style={styles.sectionSubtitle}>
              Pick the component you want to switch to.
            </Text>

            <View style={styles.optionList} accessibilityRole="radiogroup">
              {COMPONENTS.map((comp) => {
                const isCurrent = comp.key === currentComponent;
                const isSelected = comp.key === selectedComponent;
                return (
                  <TouchableOpacity
                    key={comp.key}
                    style={[
                      styles.option,
                      isCurrent && styles.optionCurrent,
                      isSelected && !isCurrent && styles.optionSelected,
                    ]}
                    onPress={() => setSelectedComponent(comp.key)}
                    disabled={isCurrent || busy}
                    activeOpacity={0.8}
                    accessibilityRole="radio"
                    accessibilityState={{
                      selected: isSelected,
                      disabled: isCurrent || busy,
                    }}
                    accessibilityLabel={`${comp.label}, ${comp.description}${isCurrent ? ", your current component" : ""}`}
                  >
                    <View
                      style={[
                        styles.optionIconWrap,
                        isCurrent && styles.optionIconWrapCurrent,
                        isSelected && !isCurrent && styles.optionIconWrapSelected,
                      ]}
                    >
                      <Ionicons
                        name={comp.icon}
                        size={22}
                        color={
                          isCurrent
                            ? colors.green[600]
                            : isSelected
                              ? "#FFFFFF"
                              : colors.navy[600]
                        }
                      />
                    </View>

                    <View style={styles.optionText}>
                      <Text style={styles.optionLabel}>{comp.label}</Text>
                      <Text style={styles.optionDesc}>{comp.description}</Text>
                    </View>

                    {isCurrent ? (
                      <View style={styles.currentPill}>
                        <Text style={styles.currentPillText}>Current</Text>
                      </View>
                    ) : (
                      <Ionicons
                        name={isSelected ? "radio-button-on" : "radio-button-off"}
                        size={24}
                        color={isSelected ? colors.navy[600] : colors.gray[400]}
                      />
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Reason + submit */}
            {!!selectedComponent && selectedComponent !== currentComponent && (
              <View style={styles.reasonBlock}>
                <View style={styles.changeSummary}>
                  <Text style={styles.changeFrom}>
                    {currentComponent?.toUpperCase() || "None"}
                  </Text>
                  <Ionicons name="arrow-forward" size={16} color={colors.gray[400]} />
                  <Text style={styles.changeTo}>{selected?.label}</Text>
                </View>

                <Text style={styles.reasonLabel}>
                  Reason for change <Text style={styles.required}>*</Text>
                </Text>
                <TextInput
                  style={[styles.reasonInput, reasonFocused && styles.reasonInputFocused]}
                  placeholder="Tell us why you want to change your NSTP component"
                  placeholderTextColor={colors.gray[400]}
                  selectionColor={colors.navy[600]}
                  value={reason}
                  onChangeText={setReason}
                  onFocus={() => setReasonFocused(true)}
                  onBlur={() => setReasonFocused(false)}
                  multiline
                  numberOfLines={4}
                  textAlignVertical="top"
                  editable={!busy}
                />

                <TouchableOpacity
                  style={[styles.submitButton, !canSubmit && styles.submitButtonDisabled]}
                  onPress={handleSubmit}
                  disabled={!canSubmit}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !canSubmit, busy }}
                >
                  {busy ? (
                    <>
                      <ActivityIndicator color="#FFFFFF" size="small" />
                      <Text style={styles.submitText}>Submitting…</Text>
                    </>
                  ) : (
                    <>
                      <Ionicons name="send" size={18} color="#FFFFFF" />
                      <Text style={styles.submitText}>Submit request</Text>
                    </>
                  )}
                </TouchableOpacity>

                {!reason.trim() && (
                  <Text style={styles.submitHint}>
                    Add a reason to submit your request.
                  </Text>
                )}

                <View style={styles.offlineHint}>
                  <Ionicons
                    name="cloud-offline-outline"
                    size={16}
                    color={colors.primary[700]}
                  />
                  <Text style={styles.offlineHintText}>
                    Offline? Your request is saved and sent automatically when you're back online.
                  </Text>
                </View>
              </View>
            )}
          </View>

          {/* ---------------- Request history ---------------- */}
          {requests && requests.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Your requests</Text>
              {requests.map((request) => {
                const statusColor = getStatusColor(request.status);
                return (
                  <View key={request.id} style={styles.requestCard}>
                    <View style={styles.requestHeader}>
                      <View style={styles.requestFlow}>
                        <Text style={styles.requestFrom}>
                          {request.from_component?.toUpperCase() || "None"}
                        </Text>
                        <Ionicons name="arrow-forward" size={16} color={colors.gray[400]} />
                        <Text style={styles.requestTo}>
                          {request.to_component.toUpperCase()}
                        </Text>
                      </View>
                      <View
                        style={[styles.statusPill, { backgroundColor: statusColor + "20" }]}
                        accessibilityLabel={`Status: ${getStatusLabel(request.status)}`}
                      >
                        <Ionicons
                          name={getStatusIcon(request.status)}
                          size={14}
                          color={statusColor}
                        />
                        <Text style={styles.statusPillText}>
                          {getStatusLabel(request.status)}
                        </Text>
                      </View>
                    </View>

                    <Text style={styles.requestReason}>{request.reason}</Text>

                    {!!request.admin_remarks && (
                      <View style={styles.remarks}>
                        <Ionicons
                          name="chatbubble-ellipses-outline"
                          size={16}
                          color={colors.gray[600]}
                        />
                        <View style={styles.remarksBody}>
                          <Text style={styles.remarksLabel}>Coordinator's note</Text>
                          <Text style={styles.remarksText}>{request.admin_remarks}</Text>
                        </View>
                      </View>
                    )}

                    <Text style={styles.requestDate}>
                      Submitted{" "}
                      {new Date(request.created_at).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </Text>
                  </View>
                );
              })}
            </View>
          )}

          {/* ---------------- Notes ---------------- */}
          <View style={styles.notesCard}>
            <View style={styles.notesHeader}>
              <Ionicons name="information-circle" size={20} color={colors.gold[700]} />
              <Text style={styles.notesTitle}>Good to know</Text>
            </View>
            {[
              "Component change requests are subject to review and approval",
              "You can only request a change once per semester",
              "Changes will be processed within 3-5 business days",
            ].map((note) => (
              <View key={note} style={styles.noteItem}>
                <Ionicons name="checkmark-circle" size={16} color={colors.gold[700]} />
                <Text style={styles.noteText}>{note}</Text>
              </View>
            ))}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

/* ------------------------------------------------------------------ */

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { flex: 1, backgroundColor: colors.gray[50] },
  scrollView: { flex: 1 },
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
    paddingTop: spacing.md,
    paddingBottom: 40,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
  headerLabel: {
    ...typography.body,
    color: colors.gold[200],
    fontSize: 14,
  },
  currentRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginTop: spacing.sm,
  },
  currentIconWrap: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: colors.gold[50],
    borderWidth: 3,
    borderColor: colors.gold[200],
    alignItems: "center",
    justifyContent: "center",
  },
  currentText: { flex: 1 },
  currentName: {
    ...typography.h2,
    color: "#FFFFFF",
    fontSize: 28,
    fontWeight: "800",
  },
  currentDesc: {
    ...typography.bodySmall,
    color: colors.gold[200],
    fontSize: 13,
    marginTop: 2,
  },
  staleWrap: { paddingHorizontal: spacing.lg, marginTop: spacing.sm },

  /* Pending banner */
  pendingBanner: {
    flexDirection: "row",
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    backgroundColor: colors.gold[50],
    borderWidth: 1,
    borderColor: colors.gold[200],
    borderRadius: 16,
    padding: spacing.md,
  },
  pendingText: {
    ...typography.caption,
    color: colors.gray[700],
    fontSize: 12,
    lineHeight: 18,
    flex: 1,
  },

  /* Sections */
  section: { marginHorizontal: spacing.lg, marginTop: spacing.lg },
  sectionTitle: {
    ...typography.h3,
    color: colors.navy[900],
    fontWeight: "700",
  },
  sectionSubtitle: {
    ...typography.bodySmall,
    color: colors.gray[500],
    marginTop: 2,
  },

  /* Options */
  optionList: { gap: spacing.sm, marginTop: spacing.md },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: colors.gray[200],
    padding: spacing.md,
  },
  optionCurrent: {
    borderColor: colors.green[500],
    backgroundColor: colors.green[50],
  },
  optionSelected: {
    borderColor: colors.navy[600],
    backgroundColor: colors.gold[50],
  },
  optionIconWrap: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.gray[100],
    alignItems: "center",
    justifyContent: "center",
  },
  optionIconWrapCurrent: { backgroundColor: colors.green[100] },
  optionIconWrapSelected: { backgroundColor: colors.navy[600] },
  optionText: { flex: 1 },
  optionLabel: {
    ...typography.body,
    color: colors.navy[900],
    fontWeight: "700",
  },
  optionDesc: {
    ...typography.caption,
    color: colors.gray[600],
    fontSize: 12,
    marginTop: 2,
  },
  currentPill: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: colors.green[100],
  },
  currentPillText: {
    ...typography.caption,
    color: colors.green[700],
    fontWeight: "700",
    fontSize: 11,
  },

  /* Reason */
  reasonBlock: { marginTop: spacing.lg },
  changeSummary: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: spacing.sm,
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: colors.gray[100],
    marginBottom: spacing.md,
  },
  changeFrom: {
    ...typography.bodySmall,
    color: colors.gray[600],
    fontWeight: "600",
  },
  changeTo: {
    ...typography.bodySmall,
    color: colors.navy[900],
    fontWeight: "800",
  },
  reasonLabel: {
    ...typography.bodySmall,
    color: colors.navy[700],
    fontWeight: "700",
    fontSize: 14,
    marginBottom: spacing.sm,
  },
  required: { color: colors.red[500] },
  reasonInput: {
    ...typography.body,
    color: colors.navy[900],
    fontSize: 15,
    minHeight: 110,
    borderWidth: 1.5,
    borderColor: colors.gray[200],
    borderRadius: 14,
    paddingHorizontal: spacing.md,
    paddingTop: 14,
    paddingBottom: 14,
    backgroundColor: "#FFFFFF",
    textAlignVertical: "top",
  },
  reasonInputFocused: { borderColor: colors.navy[600] },
  submitButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    minHeight: 54,
    borderRadius: 14,
    backgroundColor: colors.navy[600],
    marginTop: spacing.md,
  },
  submitButtonDisabled: { opacity: 0.45 },
  submitText: { color: "#FFFFFF", fontWeight: "700", fontSize: 16 },
  submitHint: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
    textAlign: "center",
    marginTop: spacing.sm,
  },
  offlineHint: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.md,
    backgroundColor: colors.primary[50],
    borderWidth: 1,
    borderColor: colors.primary[100],
    borderRadius: 14,
    padding: spacing.md,
  },
  offlineHintText: {
    ...typography.caption,
    color: colors.primary[700],
    fontSize: 12,
    lineHeight: 17,
    flex: 1,
  },

  /* Requests */
  requestCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.gray[200],
    padding: spacing.md,
    marginTop: spacing.sm + 2,
    shadowColor: colors.navy[900],
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  requestHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  requestFlow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  requestFrom: {
    ...typography.body,
    color: colors.gray[500],
    fontWeight: "600",
  },
  requestTo: {
    ...typography.body,
    color: colors.navy[900],
    fontWeight: "800",
  },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 999,
  },
  statusPillText: {
    ...typography.caption,
    color: colors.navy[900],
    fontWeight: "700",
    fontSize: 11,
  },
  requestReason: {
    ...typography.bodySmall,
    color: colors.gray[600],
    lineHeight: 19,
    marginTop: spacing.sm + 2,
  },
  remarks: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.sm + 2,
    padding: spacing.sm + 2,
    backgroundColor: colors.gray[50],
    borderRadius: 12,
  },
  remarksBody: { flex: 1 },
  remarksLabel: {
    ...typography.caption,
    color: colors.gray[600],
    fontWeight: "700",
    fontSize: 12,
  },
  remarksText: {
    ...typography.caption,
    color: colors.gray[700],
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  requestDate: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
    marginTop: spacing.sm + 2,
  },

  /* Notes */
  notesCard: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
    backgroundColor: colors.gold[50],
    borderWidth: 1,
    borderColor: colors.gold[200],
    borderRadius: 20,
    padding: spacing.md,
  },
  notesHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  notesTitle: {
    ...typography.bodySmall,
    color: colors.gold[700],
    fontWeight: "700",
    fontSize: 14,
  },
  noteItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    paddingVertical: 3,
  },
  noteText: {
    ...typography.caption,
    color: colors.gray[700],
    fontSize: 12,
    lineHeight: 18,
    flex: 1,
  },
});

export default ComponentChangeScreen;