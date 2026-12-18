// src/screens/student/DocumentsScreen.tsx
import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  RefreshControl,
  Alert,
  ActivityIndicator,
  SectionList,
  ScrollView,
  Platform,
  StatusBar,
} from "react-native";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import { studentApi } from "../../api/client";
import StaleIndicator from "../../components/common/StaleIndicator";
import { colors, spacing, typography } from "../../styles";

interface Document {
  id: number;
  document_type: string;
  document_sub_type: string;
  reference_id?: number;
  reference_name?: string;
  file_name: string;
  file_type: string;
  file_size: number;
  status: "pending" | "approved" | "rejected";
  rejection_reason?: string;
  created_at: string;
}

type IconName = keyof typeof Ionicons.glyphMap;
type Filter = "all" | "general" | "activity" | "class";

interface Section {
  title: string;
  icon: IconName;
  data: Document[];
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const subTypeOf = (d: Document) => d.document_sub_type || "general";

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
      return "Pending";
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

const getContextIcon = (type: string): IconName => {
  switch (type) {
    case "general":
      return "folder-outline";
    case "activity":
      return "calendar-outline";
    case "class":
      return "book-outline";
    default:
      return "document-outline";
  }
};

const getContextLabel = (type: string) => {
  switch (type) {
    case "general":
      return "General documents";
    case "activity":
      return "Activity documents";
    case "class":
      return "Class documents";
    default:
      return "Documents";
  }
};

const getFileVisual = (fileName: string) => {
  const ext = fileName.split(".").pop()?.toLowerCase() || "";
  if (ext === "pdf")
    return { icon: "document-text" as IconName, bg: colors.red[100], fg: colors.red[700] };
  if (["jpg", "jpeg", "png", "gif", "webp"].includes(ext))
    return { icon: "image" as IconName, bg: colors.primary[100], fg: colors.primary[700] };
  if (["doc", "docx"].includes(ext))
    return { icon: "document" as IconName, bg: colors.primary[100], fg: colors.primary[700] };
  if (["xls", "xlsx"].includes(ext))
    return { icon: "grid" as IconName, bg: colors.green[100], fg: colors.green[700] };
  if (["ppt", "pptx"].includes(ext))
    return { icon: "easel" as IconName, bg: colors.gold[50], fg: colors.gold[700] };
  if (["zip", "rar", "7z"].includes(ext))
    return { icon: "archive" as IconName, bg: colors.gray[100], fg: colors.gray[600] };
  return { icon: "attach" as IconName, bg: colors.gray[100], fg: colors.gray[600] };
};

const formatFileSize = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

/* ------------------------------------------------------------------ */
/* Screen                                                              */
/* ------------------------------------------------------------------ */

const DocumentsScreen: React.FC = ({ navigation }: any) => {
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const [activeFilter, setActiveFilter] = useState<Filter>("all");

  const {
    data: documents,
    isLoading,
    refetch,
  } = useQuery<Document[]>({
    queryKey: ["student", "documents"],
    queryFn: async () => {
      const response = await studentApi.getDocuments();
      return (response as any).data ?? response;
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      return await studentApi.deleteDocument(id);
    },
    onSuccess: (res: any) => {
      queryClient.invalidateQueries({ queryKey: ["student", "documents"] });

      if (res?.queued) {
        Alert.alert(
          "Deletion Queued",
          "You're offline. Your document deletion is queued and will be applied when you're back online.",
        );
        return;
      }
      Alert.alert("Success", "Document deleted successfully");
    },
    onError: (error: any) => {
      Alert.alert(
        "Error",
        error.response?.data?.message || "Failed to delete document",
      );
    },
  });

  const handleRefresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };

  const handleDelete = (id: number, fileName: string) => {
    Alert.alert(
      "Delete Document",
      `Are you sure you want to delete "${fileName}"?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          onPress: () => deleteMutation.mutate(id),
          style: "destructive",
        },
      ],
    );
  };

  const handleReupload = (doc: Document) => {
    navigation.navigate("DocumentUpload", {
      context: {
        type: subTypeOf(doc),
        id: doc.reference_id,
        name: doc.reference_name,
      },
    });
  };

  const all = documents || [];
  const countBy = (type: "general" | "activity" | "class") =>
    all.filter((d) => subTypeOf(d) === type).length;

  const approved = all.filter((d) => d.status === "approved").length;
  const pending = all.filter((d) => d.status === "pending").length;
  const rejected = all.filter((d) => d.status === "rejected").length;

  const getSections = (): Section[] => {
    const filteredDocs =
      activeFilter === "all"
        ? all
        : all.filter((d) => subTypeOf(d) === activeFilter);

    const grouped = filteredDocs.reduce(
      (acc, doc) => {
        const key = subTypeOf(doc);
        if (!acc[key]) acc[key] = [];
        acc[key].push(doc);
        return acc;
      },
      {} as Record<string, Document[]>,
    );

    return Object.keys(grouped).map((key) => ({
      title: getContextLabel(key),
      icon: getContextIcon(key),
      data: grouped[key],
    }));
  };

  const sections = getSections();

  const filters: { key: Filter; label: string; count: number }[] = [
    { key: "all", label: "All", count: all.length },
    { key: "general", label: "General", count: countBy("general") },
    { key: "activity", label: "Activities", count: countBy("activity") },
    { key: "class", label: "Classes", count: countBy("class") },
  ];

  /* ---------------- Loading ---------------- */
  if (isLoading && !refreshing) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.navy[600]} />
        <Text style={styles.loadingText}>Loading documents…</Text>
      </View>
    );
  }

  /* ---------------- List header ---------------- */
  const listHeader = (
    <View>
      <View style={styles.overscroll} pointerEvents="none" />

      <View style={styles.header}>
        <View style={styles.headerRow}>
          <View style={styles.headerText}>
            <Text style={styles.title}>My documents</Text>
            <Text style={styles.subtitle}>
              Upload requirements and track their review
            </Text>
          </View>
          <TouchableOpacity
            style={styles.uploadButton}
            onPress={() =>
              navigation.navigate("DocumentUpload", {
                context: { type: "general" },
              })
            }
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Upload a document"
          >
            <Ionicons name="add" size={18} color={colors.navy[900]} />
            <Text style={styles.uploadButtonText}>Upload</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Status summary */}
      <View style={styles.summary}>
        <SummaryItem icon="checkmark-circle" color={colors.green[500]} value={approved} label="Approved" />
        <View style={styles.summaryDivider} />
        <SummaryItem icon="time" color={colors.yellow[500]} value={pending} label="Pending" />
        <View style={styles.summaryDivider} />
        <SummaryItem icon="close-circle" color={colors.red[500]} value={rejected} label="Rejected" />
      </View>

      <View style={styles.staleWrap}>
        <StaleIndicator />
      </View>

      {/* Context filters */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRow}
        accessibilityRole="tablist"
      >
        {filters.map((f) => {
          const active = activeFilter === f.key;
          return (
            <TouchableOpacity
              key={f.key}
              style={[styles.filterChip, active && styles.filterChipActive]}
              onPress={() => setActiveFilter(f.key)}
              activeOpacity={0.8}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.filterText, active && styles.filterTextActive]}>
                {f.label}
              </Text>
              <View style={[styles.filterCount, active && styles.filterCountActive]}>
                <Text
                  style={[styles.filterCountText, active && styles.filterCountTextActive]}
                >
                  {f.count}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );

  /* ---------------- Rows ---------------- */
  const renderDocument = ({ item }: { item: Document }) => {
    const visual = getFileVisual(item.file_name);
    const statusColor = getStatusColor(item.status);
    const isDeleting =
      deleteMutation.isPending && deleteMutation.variables === item.id;

    return (
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={[styles.fileIconWrap, { backgroundColor: visual.bg }]}>
            <Ionicons name={visual.icon} size={22} color={visual.fg} />
          </View>

          <View style={styles.cardInfo}>
            <Text style={styles.cardTitle} numberOfLines={1}>
              {item.document_type}
            </Text>
            <Text style={styles.cardMeta} numberOfLines={1}>
              {item.file_name} · {formatFileSize(item.file_size)}
            </Text>
          </View>

          <View
            style={[styles.statusPill, { backgroundColor: statusColor + "20" }]}
            accessibilityLabel={`Status: ${getStatusLabel(item.status)}`}
          >
            <Ionicons name={getStatusIcon(item.status)} size={14} color={statusColor} />
            <Text style={styles.statusPillText}>{getStatusLabel(item.status)}</Text>
          </View>
        </View>

        {!!item.reference_name && (
          <View style={styles.referenceChip}>
            <Ionicons
              name={getContextIcon(item.document_sub_type)}
              size={12}
              color={colors.primary[700]}
            />
            <Text style={styles.referenceText} numberOfLines={1}>
              {item.reference_name}
            </Text>
          </View>
        )}

        {!!item.rejection_reason && (
          <View style={styles.rejection}>
            <Ionicons name="alert-circle" size={18} color={colors.red[500]} />
            <View style={styles.rejectionBody}>
              <Text style={styles.rejectionLabel}>Why it was rejected</Text>
              <Text style={styles.rejectionText}>{item.rejection_reason}</Text>
            </View>
          </View>
        )}

        <View style={styles.cardFooter}>
          <Text style={styles.cardDate}>
            Uploaded{" "}
            {new Date(item.created_at).toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
              year: "numeric",
            })}
          </Text>

          {item.status === "pending" && (
            <TouchableOpacity
              style={styles.deleteButton}
              onPress={() => handleDelete(item.id, item.file_name)}
              disabled={isDeleting}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={`Delete ${item.file_name}`}
            >
              {isDeleting ? (
                <ActivityIndicator size="small" color={colors.red[500]} />
              ) : (
                <Ionicons name="trash-outline" size={18} color={colors.red[500]} />
              )}
            </TouchableOpacity>
          )}

          {item.status === "rejected" && (
            <TouchableOpacity
              style={styles.reuploadButton}
              onPress={() => handleReupload(item)}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={`Upload a corrected ${item.document_type}`}
            >
              <Ionicons name="cloud-upload-outline" size={16} color="#FFFFFF" />
              <Text style={styles.reuploadText}>Upload again</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  };

  const renderSectionHeader = ({ section }: { section: Section }) => (
    <View style={styles.sectionHeader}>
      <Ionicons name={section.icon} size={18} color={colors.navy[600]} />
      <Text style={styles.sectionTitle}>{section.title}</Text>
      <View style={styles.sectionCount}>
        <Text style={styles.sectionCountText}>{section.data.length}</Text>
      </View>
    </View>
  );

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />
      <SectionList
        sections={sections}
        keyExtractor={(item) => item.id.toString()}
        renderItem={renderDocument}
        renderSectionHeader={renderSectionHeader}
        ListHeaderComponent={listHeader}
        contentContainerStyle={styles.listContent}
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
              <Ionicons name="document-text-outline" size={34} color={colors.gold[700]} />
            </View>
            <Text style={styles.emptyTitle}>
              {activeFilter === "all"
                ? "No documents yet"
                : `No ${getContextLabel(activeFilter).toLowerCase()}`}
            </Text>
            <Text style={styles.emptyText}>
              {activeFilter === "all"
                ? "Upload your NSTP requirements so they can be reviewed."
                : "Nothing has been uploaded in this category."}
            </Text>
            {activeFilter === "all" ? (
              <TouchableOpacity
                style={styles.emptyButton}
                onPress={() =>
                  navigation.navigate("DocumentUpload", {
                    context: { type: "general" },
                  })
                }
                activeOpacity={0.85}
                accessibilityRole="button"
              >
                <Ionicons name="cloud-upload-outline" size={18} color="#FFFFFF" />
                <Text style={styles.emptyButtonText}>Upload a document</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                onPress={() => setActiveFilter("all")}
                accessibilityRole="button"
              >
                <Text style={styles.linkText}>Show all documents</Text>
              </TouchableOpacity>
            )}
          </View>
        }
        stickySectionHeadersEnabled={false}
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
};

/* ------------------------------------------------------------------ */

const SummaryItem: React.FC<{
  icon: IconName;
  color: string;
  value: number;
  label: string;
}> = ({ icon, color, value, label }) => (
  <View style={styles.summaryItem} accessibilityLabel={`${label}: ${value}`}>
    <Ionicons name={icon} size={20} color={color} />
    <Text style={styles.summaryValue}>{value}</Text>
    <Text style={styles.summaryLabel}>{label}</Text>
  </View>
);

/* ------------------------------------------------------------------ */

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
  uploadButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 10,
    paddingLeft: 12,
    paddingRight: 16,
    borderRadius: 999,
    backgroundColor: colors.gold[200],
  },
  uploadButtonText: {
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
    marginTop: 4,
  },
  summaryLabel: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
    marginTop: 2,
  },
  summaryDivider: { width: 1, height: 44, backgroundColor: colors.gray[200] },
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

  /* Sections */
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xs,
  },
  sectionTitle: {
    ...typography.h3,
    color: colors.navy[900],
    fontSize: 16,
    fontWeight: "700",
  },
  sectionCount: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    backgroundColor: colors.gray[100],
    alignItems: "center",
    justifyContent: "center",
  },
  sectionCountText: {
    ...typography.caption,
    color: colors.gray[600],
    fontWeight: "700",
    fontSize: 11,
  },

  /* Cards */
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: spacing.md,
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    borderWidth: 1,
    borderColor: colors.gray[200],
    shadowColor: colors.navy[900],
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  fileIconWrap: {
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  cardInfo: { flex: 1 },
  cardTitle: {
    ...typography.body,
    color: colors.navy[900],
    fontWeight: "700",
  },
  cardMeta: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
    marginTop: 2,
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
  referenceChip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 5,
    marginTop: spacing.sm,
    backgroundColor: colors.primary[100],
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    maxWidth: "100%",
  },
  referenceText: {
    ...typography.caption,
    color: colors.primary[700],
    fontWeight: "600",
    fontSize: 11,
    flexShrink: 1,
  },
  rejection: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.sm,
    padding: spacing.sm + 2,
    backgroundColor: colors.red[50],
    borderRadius: 12,
  },
  rejectionBody: { flex: 1 },
  rejectionLabel: {
    ...typography.caption,
    color: colors.red[700],
    fontWeight: "700",
    fontSize: 12,
  },
  rejectionText: {
    ...typography.caption,
    color: colors.red[700],
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  cardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: spacing.md,
    paddingTop: spacing.sm + 2,
    borderTopWidth: 1,
    borderTopColor: colors.gray[100],
    minHeight: 40,
  },
  cardDate: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
  },
  deleteButton: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.red[50],
  },
  reuploadButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: colors.navy[600],
  },
  reuploadText: { color: "#FFFFFF", fontWeight: "700", fontSize: 13 },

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
  linkText: {
    ...typography.bodySmall,
    color: colors.primary[500],
    fontWeight: "600",
    marginTop: spacing.sm,
  },
});

export default DocumentsScreen;