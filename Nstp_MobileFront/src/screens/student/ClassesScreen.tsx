import { useAuth } from '../../contexts/AuthContext';
// src/screens/student/ClassesScreen.tsx
import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
  StatusBar,
} from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNetInfo } from "@react-native-community/netinfo";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../../api/client";
import { classDetailQuery } from "../../lib/offline/classQueries";
import StaleIndicator from "../../components/common/StaleIndicator";
import { colors, spacing, typography } from "../../styles";

interface ClassGroup {
  id: number;
  name: string;
  description: string;
  component_type: string;
  class_code?: string | null;
  school_year?: string | null;
  status: "active" | "archived";
  teacher: { first_name: string; last_name: string };
  students_count: number;
  created_at: string;
}

type Filter = "all" | "active" | "archived";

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

const ClassesScreen: React.FC = ({ navigation }: any) => {
  const { user } = useAuth();
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const queryClient = useQueryClient();
  const net = useNetInfo();
  const offline = net.isConnected === false || net.isInternetReachable === false;

  const {
    data: classes,
    isLoading,
    refetch,
    error,
    fetchStatus,
  } = useQuery<ClassGroup[]>({
    queryKey: ["student", user?.id, "classes"],
    queryFn: async () => {
      const response = await api.get("/student/classes");
      return response.data.data || [];
    },
  });

  // While online, save every active class's detail so it opens offline later.
  useEffect(() => {
    if (!classes?.length || offline) return;
    classes
      .filter((c) => c.status === "active")
      .slice(0, 12)
      .forEach((c) => {
        queryClient
          .prefetchQuery({ ...classDetailQuery(c.id, user?.id), staleTime: 5 * 60 * 1000 })
          .catch(() => {});
      });
  }, [classes, offline, user?.id]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };

  /* ---------------- Loading ---------------- */
  if (isLoading && !refreshing) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.navy[600]} />
        <Text style={styles.loadingText}>Loading your classes…</Text>
      </View>
    );
  }

  /* ---------------- Offline, nothing saved yet ---------------- */
  if (!classes && (offline || fetchStatus === "paused")) {
    return (
      <View style={styles.centered}>
        <View style={styles.errorIconWrap}>
          <Ionicons name="cloud-offline-outline" size={36} color={colors.gray[500]} />
        </View>
        <Text style={styles.errorTitle}>You're offline</Text>
        <Text style={styles.errorSubtext}>
          Your classes haven't been saved on this device yet. Connect to the
          internet once and they'll be available offline afterwards.
        </Text>
      </View>
    );
  }

  /* ---------------- Error ---------------- */
  // Only show the error page when there's nothing cached to show.
  if (error && !classes) {
    return (
      <View style={styles.centered}>
        <View style={styles.errorIconWrap}>
          <Ionicons name="cloud-offline-outline" size={36} color={colors.red[500]} />
        </View>
        <Text style={styles.errorTitle}>Couldn't load your classes</Text>
        <Text style={styles.errorSubtext}>
          {(error as any)?.response?.data?.message ||
            (error as Error)?.message ||
            "Check your connection and try again."}
        </Text>
        <TouchableOpacity
          style={styles.retryButton}
          onPress={handleRefresh}
          activeOpacity={0.85}
          accessibilityRole="button"
        >
          <Ionicons name="refresh" size={18} color="#FFFFFF" />
          <Text style={styles.retryButtonText}>Try again</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const all = classes || [];
  const activeClasses = all.filter((c) => c.status === "active");
  const archivedClasses = all.filter((c) => c.status === "archived");

  const visible =
    filter === "active"
      ? activeClasses
      : filter === "archived"
      ? archivedClasses
      : all;

  const filters: { key: Filter; label: string; count: number }[] = [
    { key: "all", label: "All", count: all.length },
    { key: "active", label: "Active", count: activeClasses.length },
    { key: "archived", label: "Archived", count: archivedClasses.length },
  ];

  return (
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
      <StatusBar barStyle="light-content" />
      <View style={styles.overscroll} pointerEvents="none" />

      {/* ---------------- Header ---------------- */}
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <View style={styles.headerText}>
            <Text style={styles.title}>My classes</Text>
            <Text style={styles.subtitle}>Classes you're enrolled in</Text>
          </View>
          <View style={styles.autoChip}>
            <Ionicons name="flash-outline" size={13} color={colors.gold[200]} />
            <Text style={styles.autoChipText}>Auto-enrolled</Text>
          </View>
        </View>
      </View>

      {/* ---------------- Summary card ---------------- */}
      <View style={styles.summary}>
        <SummaryItem value={all.length} label="Total" />
        <View style={styles.summaryDivider} />
        <SummaryItem value={activeClasses.length} label="Active" accent={colors.green[500]} />
        <View style={styles.summaryDivider} />
        <SummaryItem value={archivedClasses.length} label="Archived" accent={colors.gray[400]} />
      </View>

      <View style={styles.staleWrap}>
        <StaleIndicator />
      </View>

      {/* ---------------- Filters ---------------- */}
      {all.length > 0 && (
        <View style={styles.filterRow} accessibilityRole="tablist">
          {filters.map((f) => {
            const active = filter === f.key;
            return (
              <TouchableOpacity
                key={f.key}
                style={[styles.filterChip, active && styles.filterChipActive]}
                onPress={() => setFilter(f.key)}
                activeOpacity={0.8}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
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
      )}

      {/* ---------------- List ---------------- */}
      <View style={styles.list}>
        {all.length === 0 ? (
          <View style={styles.emptyState}>
            <View style={styles.emptyIconWrap}>
              <Ionicons name="book-outline" size={34} color={colors.gold[700]} />
            </View>
            <Text style={styles.emptyTitle}>No classes yet</Text>
            <Text style={styles.emptyText}>
              Your classes will appear here once your instructor enrolls you.
            </Text>
            <Text style={styles.emptyHint}>
              Not seeing one you expect? Contact your NSTP coordinator.
            </Text>
          </View>
        ) : visible.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>
              No {filter === "active" ? "active" : "archived"} classes
            </Text>
            <TouchableOpacity onPress={() => setFilter("all")} accessibilityRole="button">
              <Text style={styles.linkText}>Show all classes</Text>
            </TouchableOpacity>
          </View>
        ) : (
          visible.map((cls) => {
            const comp = getComponentColor(cls.component_type);
            const isActive = cls.status === "active";
            const teacherName = [cls.teacher?.first_name, cls.teacher?.last_name]
              .filter(Boolean)
              .join(" ");

            return (
              <TouchableOpacity
                key={cls.id}
                style={[styles.card, !isActive && styles.cardArchived]}
                onPress={() => navigation.navigate("ClassDetail", { id: cls.id })}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel={`${cls.name}, ${getComponentLabel(
                  cls.component_type
                )}, ${isActive ? "active" : "archived"}`}
              >
                <View style={styles.cardTop}>
                  <View style={[styles.componentBadge, { backgroundColor: comp.bg }]}>
                    <Text style={[styles.componentBadgeText, { color: comp.text }]}>
                      {getComponentLabel(cls.component_type)}
                    </Text>
                  </View>
                  <View style={styles.statusWrap}>
                    <View
                      style={[
                        styles.statusDot,
                        {
                          backgroundColor: isActive
                            ? colors.green[500]
                            : colors.gray[400],
                        },
                      ]}
                    />
                    <Text style={styles.statusText}>
                      {isActive ? "Active" : "Archived"}
                    </Text>
                  </View>
                </View>

                <Text style={styles.className} numberOfLines={2}>
                  {cls.name}
                </Text>

                {!!cls.description && (
                  <Text style={styles.classDescription} numberOfLines={2}>
                    {cls.description}
                  </Text>
                )}

                {(cls.class_code || cls.school_year) && (
                  <View style={styles.chipRow}>
                    {!!cls.class_code && (
                      <View style={styles.codeChip}>
                        <Ionicons name="key-outline" size={12} color={colors.gold[700]} />
                        <Text style={styles.codeText}>{cls.class_code}</Text>
                      </View>
                    )}
                    {!!cls.school_year && (
                      <View style={styles.yearChip}>
                        <Ionicons name="calendar-outline" size={12} color={colors.gray[600]} />
                        <Text style={styles.yearText}>{cls.school_year}</Text>
                      </View>
                    )}
                  </View>
                )}

                <View style={styles.cardFooter}>
                  <View style={styles.footerMeta}>
                    <View style={styles.metaItem}>
                      <Ionicons name="person-outline" size={14} color={colors.gray[500]} />
                      <Text style={styles.metaText} numberOfLines={1}>
                        {teacherName || "No instructor"}
                      </Text>
                    </View>
                    <View style={styles.metaItem}>
                      <Ionicons name="people-outline" size={14} color={colors.gray[500]} />
                      <Text style={styles.metaText}>{cls.students_count || 0}</Text>
                    </View>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.gray[400]} />
                </View>
              </TouchableOpacity>
            );
          })
        )}
      </View>
    </ScrollView>
  );
};

/* ------------------------------------------------------------------ */

const SummaryItem: React.FC<{ value: number; label: string; accent?: string }> = ({
  value,
  label,
  accent,
}) => (
  <View style={styles.summaryItem} accessibilityLabel={`${label}: ${value}`}>
    <Text style={[styles.summaryValue, accent ? { color: accent } : null]}>
      {value}
    </Text>
    <Text style={styles.summaryLabel}>{label}</Text>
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

  /* Loading / error */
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
  errorIconWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#FEF2F2",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.md,
  },
  errorTitle: {
    ...typography.h3,
    color: colors.navy[900],
    fontWeight: "700",
  },
  errorSubtext: {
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
  retryButtonText: { color: "#FFFFFF", fontWeight: "700", fontSize: 15 },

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
  autoChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.1)",
  },
  autoChipText: {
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

  /* List + cards */
  list: { paddingHorizontal: spacing.lg, marginTop: spacing.md },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.gray[200],
    shadowColor: colors.navy[900],
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  cardArchived: { opacity: 0.75 },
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
  className: {
    ...typography.h3,
    color: colors.navy[900],
    fontWeight: "700",
  },
  classDescription: {
    ...typography.bodySmall,
    color: colors.gray[500],
    marginTop: 4,
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  codeChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.gold[50],
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.gold[200],
  },
  codeText: {
    ...typography.caption,
    color: colors.gold[700],
    fontFamily: MONO,
    fontWeight: "600",
    fontSize: 12,
  },
  yearChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.gray[100],
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  yearText: {
    ...typography.caption,
    color: colors.gray[600],
    fontWeight: "500",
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
  footerMeta: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  metaItem: { flexDirection: "row", alignItems: "center", gap: 5, flexShrink: 1 },
  metaText: {
    ...typography.caption,
    color: colors.gray[600],
    fontSize: 12,
    flexShrink: 1,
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
    marginTop: spacing.xs,
    textAlign: "center",
  },
  emptyHint: {
    ...typography.caption,
    color: colors.gray[400],
    marginTop: spacing.sm,
    textAlign: "center",
  },
  linkText: {
    ...typography.bodySmall,
    color: colors.primary[500],
    fontWeight: "600",
    marginTop: spacing.sm,
  },
});

export default ClassesScreen;