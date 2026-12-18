import ProfilePhotoAvatar from "../../components/community/ProfilePhotoAvatar";
// src/screens/student/DashboardScreen.tsx
import React from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Platform,
  StatusBar,
} from "react-native";
import { useQuery } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../../contexts/AuthContext";
import { api } from "../../api/client";
import { colors, spacing, typography } from "../../styles";

interface DashboardStats {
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

interface QuickAction {
  label: string;
  icon: IconName;
  route: string;
}

const QUICK_ACTIONS: QuickAction[] = [
  { label: "Face Registration", icon: "scan-outline", route: "FaceRegistration" },
  { label: "My Documents", icon: "document-text-outline", route: "Documents" },
  { label: "Activities", icon: "calendar-outline", route: "Activities" },
  { label: "Bulletin Board", icon: "megaphone-outline", route: "BulletinBoard" },
  { label: "My Classes", icon: "book-outline", route: "Classes" },
  { label: "My Status", icon: "stats-chart-outline", route: "Status" },
];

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

const getGreeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
};

const DashboardScreen: React.FC<any> = ({ navigation }) => {
  const { user } = useAuth();

  const {
    data: stats,
    isLoading,
    refetch,
  } = useQuery<DashboardStats>({
    queryKey: ["student", "dashboard"],
    queryFn: async () => {
      const response = await api.get("/student/dashboard");
      return response.data.data;
    },
  });

  const { data: bulletins } = useQuery({
    queryKey: ["bulletin"],
    queryFn: async () => {
      const response = await api.get("/bulletin");
      return response.data.data;
    },
  });

  const recentBulletins = bulletins?.slice(0, 3) || [];

  const completed = stats?.completed_hours || 0;
  const required = stats?.required_hours || 90;
  const percentage = Math.min(stats?.completion_percentage || 0, 100);
  const hoursLeft = Math.max(required - completed, 0);
  const status = stats?.status || "pending";
  const statusColor = getStatusColor(status);

  const initials = `${user?.first_name?.[0] || ""}${
    user?.last_name?.[0] || ""
  }`.toUpperCase();

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={isLoading}
          onRefresh={refetch}
          tintColor="#FFFFFF"
          colors={[colors.navy[600]]}
        />
      }
    >
      <StatusBar barStyle="light-content" />

      {/* Navy backdrop so pull-to-refresh sits on the header colour */}
      <View style={styles.overscroll} pointerEvents="none" />

      {/* ---------------- Header ---------------- */}
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <View style={styles.headerText}>
            <Text style={styles.greeting}>{getGreeting()},</Text>
            <Text style={styles.userName} numberOfLines={1}>
              {user?.first_name} {user?.last_name}
            </Text>
          </View>
          <View style={styles.avatar} accessibilityLabel="Your profile photo">
            <ProfilePhotoAvatar user={user} />
          </View>
        </View>

        <View style={styles.metaRow}>
          <View style={styles.metaChip}>
            <Ionicons name="id-card-outline" size={14} color={colors.gold[200]} />
            <Text style={styles.metaChipText}>{user?.student_id}</Text>
          </View>
          <View style={styles.metaChip}>
            <Ionicons name="flag-outline" size={14} color={colors.gold[200]} />
            <Text style={styles.metaChipText}>
              {stats?.nstp_component?.toUpperCase() || "No component yet"}
            </Text>
          </View>
        </View>
      </View>

      {/* ---------------- Progress hero ---------------- */}
      <View style={styles.hero}>
        <View style={styles.heroTop}>
          <View>
            <Text style={styles.heroLabel}>Training hours</Text>
            <View style={styles.heroValueRow}>
              <Text style={styles.heroValue}>{completed}</Text>
              <Text style={styles.heroValueSuffix}>/ {required}h</Text>
            </View>
          </View>

          <View
            style={[styles.statusPill, { backgroundColor: statusColor + "1F" }]}
            accessibilityLabel={`Status: ${getStatusLabel(status)}`}
          >
            <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
            <Text style={[styles.statusText, { color: colors.navy[900] }]}>
              {getStatusLabel(status)}
            </Text>
          </View>
        </View>

        <View
          style={styles.progressTrack}
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: 100, now: percentage }}
        >
          <View style={[styles.progressFill, { width: `${percentage}%` }]} />
        </View>

        <View style={styles.progressMeta}>
          <Text style={styles.progressPercent}>{percentage}% complete</Text>
          <Text style={styles.progressRemaining}>
            {hoursLeft > 0 ? `${hoursLeft}h to go` : "All hours rendered"}
          </Text>
        </View>
      </View>

      {/* ---------------- Mini stats ---------------- */}
      <View style={styles.miniRow}>
        <MiniStat
          icon="checkmark-circle-outline"
          value={stats?.documents_approved ?? 0}
          label="Approved docs"
        />
        <MiniStat
          icon="time-outline"
          value={stats?.documents_pending ?? 0}
          label="Pending docs"
        />
        <MiniStat
          icon="ribbon-outline"
          value={stats?.certificates_count ?? 0}
          label="Certificates"
        />
      </View>

      {/* ---------------- Quick actions ---------------- */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Quick actions</Text>
        <View style={styles.actionGrid}>
          {QUICK_ACTIONS.map((action) => (
            <TouchableOpacity
              key={action.route}
              style={styles.actionItem}
              onPress={() => navigation.navigate(action.route)}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel={action.label}
            >
              <View style={styles.actionIconWrap}>
                <Ionicons name={action.icon} size={24} color={colors.navy[600]} />
              </View>
              <Text style={styles.actionLabel} numberOfLines={2}>
                {action.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* ---------------- Bulletins ---------------- */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, styles.sectionTitleInline]}>
            Latest bulletins
          </Text>
          <TouchableOpacity
            onPress={() => navigation.navigate("BulletinBoard")}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="link"
          >
            <Text style={styles.seeAll}>See all</Text>
          </TouchableOpacity>
        </View>

        {recentBulletins.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="megaphone-outline" size={26} color={colors.gray[400]} />
            <Text style={styles.emptyTitle}>No bulletins yet</Text>
            <Text style={styles.emptyText}>
              New announcements from your faculty will show up here.
            </Text>
          </View>
        ) : (
          recentBulletins.map((item: any) => (
            <TouchableOpacity
              key={item.id}
              style={styles.bulletin}
              activeOpacity={0.75}
              onPress={() =>
                navigation.navigate("BulletinDetail", { id: item.id })
              }
              accessibilityRole="button"
              accessibilityLabel={`Open bulletin: ${item.title}`}
            >
              <View style={styles.bulletinAccent} />
              <View style={styles.bulletinBody}>
                <Text style={styles.bulletinTitle} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={styles.bulletinExcerpt} numberOfLines={2}>
                  {item.content}
                </Text>
                <Text style={styles.bulletinDate}>
                  {new Date(item.created_at).toLocaleDateString(undefined, {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })}
                </Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={colors.gray[400]}
              />
            </TouchableOpacity>
          ))
        )}
      </View>
    </ScrollView>
  );
};

/* ------------------------------------------------------------------ */
/* Small stat tile                                                     */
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
/* Styles                                                              */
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

  /* Header */
  header: {
    backgroundColor: colors.navy[900],
    paddingHorizontal: spacing.lg,
    paddingTop: Platform.OS === "ios" ? 64 : 48,
    paddingBottom: 72,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
  headerTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  headerText: { flex: 1, paddingRight: spacing.md },
  greeting: {
    ...typography.body,
    color: colors.gold[200],
    fontSize: 14,
  },
  userName: {
    ...typography.h2,
    color: "#FFFFFF",
    fontSize: 24,
    fontWeight: "700",
    marginTop: 2,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.gold[50],
    borderWidth: 2,
    borderColor: colors.gold[200],
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    ...typography.body,
    color: colors.navy[900],
    fontWeight: "700",
    fontSize: 16,
  },
  metaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  metaChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.1)",
  },
  metaChipText: {
    ...typography.caption,
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "600",
  },

  /* Hero */
  hero: {
    marginTop: -48,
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
  heroTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  heroLabel: {
    ...typography.bodySmall,
    color: colors.gray[500],
    fontSize: 13,
  },
  heroValueRow: { flexDirection: "row", alignItems: "baseline", marginTop: 2 },
  heroValue: {
    ...typography.h1,
    color: colors.navy[900],
    fontSize: 40,
    fontWeight: "800",
    lineHeight: 46,
  },
  heroValueSuffix: {
    ...typography.body,
    color: colors.gray[500],
    fontSize: 16,
    marginLeft: 6,
  },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
  },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusText: {
    ...typography.bodySmall,
    fontWeight: "700",
    fontSize: 12,
  },
  progressTrack: {
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.gray[200],
    overflow: "hidden",
    marginTop: spacing.md,
  },
  progressFill: {
    height: "100%",
    borderRadius: 5,
    backgroundColor: colors.gold[500],
  },
  progressMeta: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: spacing.sm,
  },
  progressPercent: {
    ...typography.bodySmall,
    color: colors.navy[700],
    fontWeight: "700",
    fontSize: 13,
  },
  progressRemaining: {
    ...typography.bodySmall,
    color: colors.gray[500],
    fontSize: 13,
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

  /* Sections */
  section: { paddingHorizontal: spacing.lg, marginTop: spacing.lg },
  sectionTitle: {
    ...typography.h3,
    color: colors.navy[900],
    fontWeight: "700",
    marginBottom: spacing.md,
  },
  sectionTitleInline: { marginBottom: 0 },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: spacing.md,
  },
  seeAll: {
    ...typography.bodySmall,
    color: colors.primary[500],
    fontWeight: "600",
  },

  /* Quick actions */
  actionGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: spacing.sm,
  },
  actionItem: {
    width: "31.5%",
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xs,
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.gray[200],
    minHeight: 104,
  },
  actionIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.gold[50],
    borderWidth: 1,
    borderColor: colors.gold[200],
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.sm,
  },
  actionLabel: {
    ...typography.caption,
    color: colors.navy[700],
    textAlign: "center",
    fontWeight: "600",
    fontSize: 12,
  },

  /* Bulletins */
  bulletin: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.gray[200],
    paddingVertical: spacing.md,
    paddingRight: spacing.md,
    marginBottom: spacing.sm,
    overflow: "hidden",
  },
  bulletinAccent: {
    width: 4,
    alignSelf: "stretch",
    backgroundColor: colors.gold[500],
    marginRight: spacing.md,
    borderTopRightRadius: 2,
    borderBottomRightRadius: 2,
  },
  bulletinBody: { flex: 1, paddingRight: spacing.sm },
  bulletinTitle: {
    ...typography.body,
    color: colors.navy[900],
    fontWeight: "700",
  },
  bulletinExcerpt: {
    ...typography.bodySmall,
    color: colors.gray[500],
    marginTop: 2,
  },
  bulletinDate: {
    ...typography.caption,
    color: colors.gray[400],
    marginTop: 6,
  },
  emptyCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: spacing.lg,
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.gray[200],
  },
  emptyTitle: {
    ...typography.body,
    color: colors.navy[700],
    fontWeight: "600",
    marginTop: spacing.sm,
  },
  emptyText: {
    ...typography.bodySmall,
    color: colors.gray[500],
    textAlign: "center",
    marginTop: 4,
  },
});

export default DashboardScreen;