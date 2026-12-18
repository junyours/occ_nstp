// src/screens/shared/BulletinBoardScreen.tsx
import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  RefreshControl,
  TextInput,
  FlatList,
  ScrollView,
  ActivityIndicator,
  Platform,
  StatusBar,
} from "react-native";
import { useQuery } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../../api/client";
import { useNotifications } from "../../contexts/NotificationContext";
import { useAuth } from "../../contexts/AuthContext";
import { colors, spacing, typography } from "../../styles";

interface BulletinPost {
  id: number;
  title: string;
  content: string;
  category: string;
  target_audience: string;
  display_from: string;
  display_until: string | null;
  is_featured: boolean;
  views: number;
  created_by: number;
  created_at: string;
  user?: {
    first_name: string;
    last_name: string;
  };
}

type IconName = keyof typeof Ionicons.glyphMap;

const getCategoryColor = (category: string) => {
  switch (category?.toLowerCase()) {
    case "academic":
      return colors.primary[500];
    case "event":
      return colors.yellow[500];
    case "announcement":
      return colors.red[500];
    case "policy":
      return colors.primary[600];
    case "memo":
      return colors.navy[600];
    default:
      return colors.gray[500];
  }
};

const getAudienceLabel = (audience: string) => {
  switch (audience) {
    case "all":
      return "All Users";
    case "students":
      return "Students";
    case "faculty":
      return "Faculty";
    case "cwts":
      return "CWTS";
    case "rotc":
      return "ROTC";
    case "lts":
      return "LTS";
    default:
      return audience;
  }
};

const getTimeAgo = (dateString: string) => {
  const date = new Date(dateString);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString();
};

const BulletinBoardScreen: React.FC = ({ navigation }: any) => {
  const { user } = useAuth();
  const { unreadCount } = useNotifications();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [selectedAudience, setSelectedAudience] = useState<string>("all");
  const [showFilters, setShowFilters] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const userComponent =
    user?.nstp_component || user?.student?.nstp_component_selected;

  // Only faculty and admin can create bulletins
  const canCreate = user?.role === "faculty" || user?.role === "admin";

  const {
    data: bulletins,
    isLoading,
    refetch,
  } = useQuery<BulletinPost[]>({
    queryKey: ["bulletin", user?.id, "list"],
    refetchInterval: 30000,
    queryFn: async () => {
      const response = await api.get("/bulletin");
      return response.data.data;
    },
  });

  const categories = [
    { key: "all", label: "All", icon: "grid-outline" as IconName },
    { key: "general", label: "General", icon: "bookmark-outline" as IconName },
    { key: "academic", label: "Academic", icon: "school-outline" as IconName },
    { key: "event", label: "Event", icon: "calendar-outline" as IconName },
    {
      key: "announcement",
      label: "Announcement",
      icon: "megaphone-outline" as IconName,
    },
    {
      key: "policy",
      label: "Policy",
      icon: "document-text-outline" as IconName,
    },
    { key: "memo", label: "Memo", icon: "create-outline" as IconName },
  ];

  const getAvailableAudiences = () => {
    const audiences = [];
    audiences.push({ key: "all", label: "All Users" });

    if (user?.role === "student") {
      audiences.push({ key: "students", label: "Students" });
      if (userComponent) {
        audiences.push({
          key: userComponent,
          label: userComponent.toUpperCase(),
        });
      }
    } else if (user?.role === "faculty") {
      audiences.push({ key: "faculty", label: "Faculty" });
      if (userComponent) {
        audiences.push({
          key: userComponent,
          label: userComponent.toUpperCase(),
        });
      }
    } else {
      audiences.push(
        { key: "students", label: "Students" },
        { key: "faculty", label: "Faculty" },
        { key: "cwts", label: "CWTS" },
        { key: "rotc", label: "ROTC" },
        { key: "lts", label: "LTS" },
      );
    }

    return audiences;
  };

  const audiences = getAvailableAudiences();

  const filteredBulletins = bulletins?.filter((bulletin) => {
    const matchesSearch =
      bulletin.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      bulletin.content.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesCategory =
      selectedCategory === "all" || bulletin.category === selectedCategory;

    let matchesAudience = true;
    if (selectedAudience === "all") {
      matchesAudience =
        bulletin.target_audience === "all" ||
        (userComponent && bulletin.target_audience === userComponent) ||
        (user?.role === "student" && bulletin.target_audience === "students") ||
        (user?.role === "faculty" && bulletin.target_audience === "faculty");
    } else {
      matchesAudience = bulletin.target_audience === selectedAudience;
    }

    return matchesSearch && matchesCategory && matchesAudience;
  });

  const handleRefresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };

  const getUserComponentDisplay = () => {
    if (userComponent) return userComponent.toUpperCase();
    return user?.role === "student" ? "Student" : "Faculty";
  };

  const total = bulletins?.length || 0;
  const showing = filteredBulletins?.length || 0;
  const featured = bulletins?.filter((b) => b.is_featured).length || 0;

  const renderBulletin = ({ item }: { item: BulletinPost }) => {
    const catColor = getCategoryColor(item.category);
    return (
      <TouchableOpacity
        style={[styles.card, item.is_featured && styles.cardFeatured]}
        onPress={() => navigation.navigate("BulletinDetail", { id: item.id })}
        activeOpacity={0.75}
      >
        {item.is_featured && (
          <View style={styles.featuredBadge}>
            <Ionicons name="star" size={11} color="#FFFFFF" />
            <Text style={styles.featuredBadgeText}>Featured</Text>
          </View>
        )}

        <View style={styles.cardTop}>
          <View
            style={[styles.categoryBadge, { backgroundColor: catColor + "20" }]}
          >
            <Text style={[styles.categoryBadgeText, { color: catColor }]}>
              {item.category?.toUpperCase() || "GENERAL"}
            </Text>
          </View>
          <View style={styles.audienceBadge}>
            <Text style={styles.audienceBadgeText}>
              {getAudienceLabel(item.target_audience)}
            </Text>
          </View>
        </View>

        <Text style={styles.cardTitle} numberOfLines={2}>
          {item.title}
        </Text>
        <Text style={styles.cardContent} numberOfLines={3}>
          {item.content}
        </Text>

        <View style={styles.cardFooter}>
          <Text style={styles.cardAuthor} numberOfLines={1}>
            {item.user?.first_name} {item.user?.last_name}
          </Text>
          <View style={styles.cardStats}>
            <View style={styles.statItem}>
              <Ionicons name="eye-outline" size={13} color={colors.gray[400]} />
              <Text style={styles.statText}>{item.views || 0}</Text>
            </View>
            <Text style={styles.timeText}>{getTimeAgo(item.created_at)}</Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  if (isLoading && !refreshing) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.navy[600]} />
        <Text style={styles.loadingText}>Loading bulletins…</Text>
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
            <Text style={styles.title}>Bulletin board</Text>
            <TouchableOpacity accessibilityRole="button" onPress={() => navigation.navigate('Notifications')}><Text style={{color:'#f3d77e',fontSize:13,paddingVertical:10}}>Notifications · {unreadCount} unread ›</Text></TouchableOpacity>
            <Text style={styles.subtitle}>
              News and updates for {getUserComponentDisplay()}
            </Text>
          </View>
          <TouchableOpacity
            style={styles.filterToggle}
            onPress={() => setShowFilters(!showFilters)}
            activeOpacity={0.85}
          >
            <Ionicons
              name={showFilters ? "close" : "options-outline"}
              size={16}
              color={colors.navy[900]}
            />
            <Text style={styles.filterToggleText}>
              {showFilters ? "Hide" : "Filter"}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Search */}
      <View style={styles.searchCard}>
        <Ionicons name="search" size={18} color={colors.gray[400]} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search bulletins…"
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
          >
            <Ionicons name="close-circle" size={20} color={colors.gray[400]} />
          </TouchableOpacity>
        )}
      </View>

      {/* Summary */}
      <View style={styles.summary}>
        <SummaryItem value={total} label="Total" />
        <View style={styles.summaryDivider} />
        <SummaryItem
          value={featured}
          label="Featured"
          accent={colors.gold[500]}
        />
        <View style={styles.summaryDivider} />
        <SummaryItem
          value={showing}
          label="Showing"
          accent={colors.primary[500]}
        />
      </View>

      {/* Filters Panel */}
      {showFilters && (
        <View style={styles.filterPanel}>
          {/* Category */}
          <View style={styles.filterGroup}>
            <View style={styles.filterGroupHeader}>
              <Ionicons name="grid-outline" size={14} color={colors.gray[500]} />
              <Text style={styles.filterGroupTitle}>Category</Text>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterScrollContent}
            >
              {categories.map((cat) => {
                const active = selectedCategory === cat.key;
                return (
                  <TouchableOpacity
                    key={cat.key}
                    style={[
                      styles.filterChip,
                      active && styles.filterChipActive,
                    ]}
                    onPress={() => setSelectedCategory(cat.key)}
                    activeOpacity={0.85}
                  >
                    <Ionicons
                      name={cat.icon}
                      size={14}
                      color={active ? "#FFFFFF" : colors.gray[600]}
                    />
                    <Text
                      style={[
                        styles.filterChipText,
                        active && styles.filterChipTextActive,
                      ]}
                    >
                      {cat.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {/* Audience */}
          {audiences.length > 0 && (
            <View style={styles.filterGroup}>
              <View style={styles.filterGroupHeader}>
                <Ionicons
                  name="people-outline"
                  size={14}
                  color={colors.gray[500]}
                />
                <Text style={styles.filterGroupTitle}>Audience</Text>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterScrollContent}
              >
                {audiences.map((aud) => {
                  const active = selectedAudience === aud.key;
                  return (
                    <TouchableOpacity
                      key={aud.key}
                      style={[
                        styles.filterChip,
                        active && styles.filterChipActive,
                      ]}
                      onPress={() => setSelectedAudience(aud.key)}
                      activeOpacity={0.85}
                    >
                      <Text
                        style={[
                          styles.filterChipText,
                          active && styles.filterChipTextActive,
                        ]}
                      >
                        {aud.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          )}

          {/* Clear */}
          <View style={styles.filterActions}>
            <TouchableOpacity
              style={styles.clearButton}
              onPress={() => {
                setSelectedCategory("all");
                setSelectedAudience("all");
                setSearchQuery("");
              }}
              activeOpacity={0.75}
            >
              <Ionicons
                name="refresh-outline"
                size={14}
                color={colors.primary[600]}
              />
              <Text style={styles.clearButtonText}>Clear all filters</Text>
            </TouchableOpacity>
            <Text style={styles.resultsText}>{showing} results</Text>
          </View>
        </View>
      )}
    </View>
  );

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />
      <FlatList
        data={filteredBulletins}
        keyExtractor={(item) => item.id.toString()}
        renderItem={renderBulletin}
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
              <Ionicons
                name={searchQuery ? "search-outline" : "megaphone-outline"}
                size={34}
                color={colors.gold[700]}
              />
            </View>
            <Text style={styles.emptyTitle}>
              {searchQuery ? "No matching bulletins" : "No bulletins yet"}
            </Text>
            <Text style={styles.emptyText}>
              {searchQuery ||
              selectedCategory !== "all" ||
              selectedAudience !== "all"
                ? "Try adjusting your filters."
                : "Check back later for updates."}
            </Text>
          </View>
        }
      />

      {/* Floating action button — faculty/admin only */}
      {canCreate && (
        <TouchableOpacity
          style={styles.fab}
          onPress={() => navigation.navigate("CreateBulletin")}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Create bulletin"
        >
          <Ionicons name="add" size={28} color="#FFFFFF" />
        </TouchableOpacity>
      )}
    </View>
  );
};

/* ------------------------------------------------------------------ */

const SummaryItem: React.FC<{
  value: number;
  label: string;
  accent?: string;
}> = ({ value, label, accent }) => (
  <View style={styles.summaryItem}>
    <Text style={[styles.summaryValue, accent ? { color: accent } : null]}>
      {value}
    </Text>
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
  filterToggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingVertical: 10,
    paddingLeft: 12,
    paddingRight: 16,
    borderRadius: 999,
    backgroundColor: colors.gold[200],
  },
  filterToggleText: {
    color: colors.navy[900],
    fontWeight: "700",
    fontSize: 14,
  },

  /* Search */
  searchCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: -28,
    marginHorizontal: spacing.lg,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    paddingHorizontal: spacing.md,
    shadowColor: colors.navy[900],
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 20,
    elevation: 8,
  },
  searchInput: {
    flex: 1,
    ...typography.body,
    color: colors.navy[900],
    fontSize: 15,
    minHeight: 52,
  },

  /* Summary */
  summary: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    paddingVertical: spacing.md,
    borderWidth: 1,
    borderColor: colors.gray[200],
  },
  summaryItem: { flex: 1, alignItems: "center" },
  summaryValue: {
    ...typography.h3,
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

  /* Filter panel */
  filterPanel: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.gray[200],
  },
  filterGroup: { marginBottom: spacing.md },
  filterGroupHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: spacing.sm,
  },
  filterGroupTitle: {
    ...typography.caption,
    fontWeight: "700",
    color: colors.gray[600],
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  filterScrollContent: {
    gap: spacing.sm,
    paddingVertical: 2,
  },
  filterChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: colors.gray[100],
    marginRight: spacing.sm,
    borderWidth: 1,
    borderColor: "transparent",
  },
  filterChipActive: {
    backgroundColor: colors.navy[600],
    borderColor: colors.navy[600],
  },
  filterChipText: {
    ...typography.caption,
    color: colors.gray[600],
    fontWeight: "600",
    fontSize: 12,
  },
  filterChipTextActive: { color: "#FFFFFF" },
  filterActions: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.gray[100],
  },
  clearButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingVertical: 4,
  },
  clearButtonText: {
    ...typography.caption,
    color: colors.primary[600],
    fontWeight: "700",
    fontSize: 12,
  },
  resultsText: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
  },

  /* Cards */
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: spacing.md,
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm + 2,
    borderWidth: 1,
    borderColor: colors.gray[200],
    shadowColor: colors.navy[900],
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
    overflow: "hidden",
  },
  cardFeatured: {
    borderColor: colors.gold[300],
    backgroundColor: colors.gold[50],
  },
  featuredBadge: {
    position: "absolute",
    top: 0,
    right: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: colors.gold[500],
    borderBottomLeftRadius: 12,
  },
  featuredBadgeText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "700",
  },
  cardTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    marginBottom: spacing.sm,
    flexWrap: "wrap",
    paddingRight: 80,
  },
  categoryBadge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
  },
  categoryBadgeText: {
    fontSize: 10,
    fontWeight: "700",
  },
  audienceBadge: {
    backgroundColor: colors.gray[100],
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
  },
  audienceBadgeText: {
    fontSize: 10,
    color: colors.gray[600],
    fontWeight: "600",
  },
  cardTitle: {
    ...typography.h3,
    color: colors.navy[900],
    fontWeight: "700",
  },
  cardContent: {
    ...typography.bodySmall,
    color: colors.gray[600],
    marginTop: 4,
    lineHeight: 19,
  },
  cardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    marginTop: spacing.md,
    paddingTop: spacing.sm + 2,
    borderTopWidth: 1,
    borderTopColor: colors.gray[100],
  },
  cardAuthor: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
    flex: 1,
  },
  cardStats: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  statItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  statText: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
  },
  timeText: {
    ...typography.caption,
    color: colors.gray[400],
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

  /* FAB */
  fab: {
    position: "absolute",
    right: spacing.lg,
    bottom: spacing.lg,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.gold[500],
    alignItems: "center",
    justifyContent: "center",
    shadowColor: colors.navy[900],
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 6,
  },
});

export default BulletinBoardScreen;