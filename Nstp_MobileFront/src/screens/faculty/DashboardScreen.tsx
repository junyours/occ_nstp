import ProfilePhotoAvatar from "../../components/community/ProfilePhotoAvatar";
// src/screens/faculty/DashboardScreen.tsx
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
  my_students: number;
  completed_students: number;
  pending_students: number;
  in_progress_students: number;
  deficient_students: number;
  eligible_students: number;
  active_sessions: number;
  today_checkins: number;
  today_attendance: Array<{
    student: string;
    student_id: string;
    time: string;
    status: string;
    session_id?: number;
  }>;
  weekly_attendance: Array<{
    date: string;
    count: number;
  }>;
  recent_sessions: Array<{
    id: number;
    class_id?: number;
    class_name?: string;
    component: string;
    start_time: string;
    status: string;
    logs_count: number;
  }>;
  pending_documents: number;
  component: string;
  faculty_name: string;
  component_distribution: {
    cwts: number;
    rotc: number;
    lts: number;
    unassigned: number;
  };
}

type IconName = keyof typeof Ionicons.glyphMap;

interface QuickAction {
  label: string;
  icon: IconName;
  route: string;
}

const QUICK_ACTIONS: QuickAction[] = [
  { label: "Attendance Sessions", icon: "scan-outline", route: "AttendanceSession" },
  { label: "View Students", icon: "people-outline", route: "Students" },
  { label: "My Classes", icon: "book-outline", route: "Classes" },
  { label: "Activities", icon: "calendar-outline", route: "Activities" },
  { label: "Create Activity", icon: "add-circle-outline", route: "ActivityCreate" },
  { label: "Bulletin Board", icon: "megaphone-outline", route: "BulletinBoard" },
];

const getStatusColor = (status: string) => {
  switch (status) {
    case "active":
      return colors.green[500];
    case "closed":
      return colors.gray[500];
    default:
      return colors.yellow[500];
  }
};

const getAttendanceStatusColor = (status: string) => {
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
    queryKey: ["faculty", "dashboard"],
    queryFn: async () => {
      const response = await api.get("/faculty/dashboard");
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

  const initials = `${user?.first_name?.[0] || ""}${
    user?.last_name?.[0] || ""
  }`.toUpperCase();

  const maxCount = Math.max(
    ...(stats?.weekly_attendance?.map((d) => d.count) || [1]),
  );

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
          <View style={styles.avatar}>
            <ProfilePhotoAvatar user={user} />
          </View>
        </View>

        <View style={styles.metaRow}>
          <View style={styles.metaChip}>
            <Ionicons name="briefcase-outline" size={14} color={colors.gold[200]} />
            <Text style={styles.metaChipText}>
              {stats?.component?.toUpperCase() || "Faculty"}
            </Text>
          </View>
        </View>
      </View>

      {/* ---------------- Stats hero ---------------- */}
      <View style={styles.hero}>
        <View style={styles.heroGrid}>
          <View style={styles.heroStat}>
            <Text style={styles.heroValue}>{stats?.my_students || 0}</Text>
            <Text style={styles.heroLabel}>Total Students</Text>
          </View>
          <View style={styles.heroDivider} />
          <View style={styles.heroStat}>
            <Text style={[styles.heroValue, { color: colors.green[600] }]}>
              {stats?.active_sessions || 0}
            </Text>
            <Text style={styles.heroLabel}>Active Sessions</Text>
          </View>
          <View style={styles.heroDivider} />
        </View>
      </View>

      {/* ---------------- Mini stats ---------------- */}
      <View style={styles.miniRow}>
        <MiniStat
          icon="checkmark-circle-outline"
          value={stats?.completed_students ?? 0}
          label="Completed"
          color={colors.green[500]}
        />
        <MiniStat
          icon="sync-outline"
          value={stats?.in_progress_students ?? 0}
          label="In Progress"
          color={colors.primary[500]}
        />
        <MiniStat
          icon="alert-circle-outline"
          value={stats?.deficient_students ?? 0}
          label="Deficient"
          color={colors.red[500]}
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

      {/* ---------------- Student Status ---------------- */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Student status</Text>
        <View style={styles.statusCard}>
          <View style={styles.statusGrid}>
            <View style={styles.statusItem}>
              <View style={[styles.statusDot, { backgroundColor: colors.green[500] }]} />
              <Text style={styles.statusValue}>{stats?.completed_students || 0}</Text>
              <Text style={styles.statusLabel}>Completed</Text>
            </View>
            <View style={styles.statusItem}>
              <View style={[styles.statusDot, { backgroundColor: colors.primary[500] }]} />
              <Text style={styles.statusValue}>{stats?.in_progress_students || 0}</Text>
              <Text style={styles.statusLabel}>In Progress</Text>
            </View>
            <View style={styles.statusItem}>
              <View style={[styles.statusDot, { backgroundColor: colors.red[500] }]} />
              <Text style={styles.statusValue}>{stats?.deficient_students || 0}</Text>
              <Text style={styles.statusLabel}>Deficient</Text>
            </View>
            <View style={styles.statusItem}>
              <View style={[styles.statusDot, { backgroundColor: colors.yellow[500] }]} />
              <Text style={styles.statusValue}>{stats?.pending_students || 0}</Text>
              <Text style={styles.statusLabel}>Pending</Text>
            </View>
          </View>
          <View style={styles.eligibleRow}>
            <Text style={styles.eligibleLabel}>Eligible for Completion:</Text>
            <View style={styles.eligibleBadge}>
              <Text style={styles.eligibleBadgeText}>
                {stats?.eligible_students || 0} students
              </Text>
            </View>
          </View>
        </View>
      </View>

      {/* ---------------- Weekly Attendance Chart ---------------- */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Weekly attendance</Text>
        <View style={styles.chartCard}>
          <View style={styles.chartContainer}>
            {stats?.weekly_attendance?.map((day, index) => {
              const height = maxCount > 0 ? (day.count / maxCount) * 100 : 0;
              return (
                <View key={index} style={styles.chartBar}>
                  <View style={[styles.chartFill, { height: Math.max(height, 4) }]}>
                    {day.count > 0 && (
                      <Text style={styles.chartValue}>{day.count}</Text>
                    )}
                  </View>
                  <Text style={styles.chartLabel}>{day.date}</Text>
                </View>
              );
            })}
          </View>
        </View>
      </View>

      {/* ---------------- Recent Sessions ---------------- */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, styles.sectionTitleInline]}>
            Recent sessions
          </Text>
          <TouchableOpacity
            onPress={() => navigation.navigate("AttendanceSession")}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Text style={styles.seeAll}>View all</Text>
          </TouchableOpacity>
        </View>
        {stats?.recent_sessions?.slice(0, 3).map((session) => (
          <TouchableOpacity
            key={session.id}
            style={styles.sessionItem}
            onPress={() =>
              navigation.navigate("AttendanceLogs", { sessionId: session.id })
            }
            activeOpacity={0.75}
          >
            <View style={styles.sessionInfo}>
              <Text style={styles.sessionCode}>
                {session.class_name || `Session #${session.id}`}
              </Text>
              <Text style={styles.sessionComponent}>
                {session.component?.toUpperCase() || "All"}
              </Text>
            </View>
            <View style={styles.sessionMeta}>
              <Text style={styles.sessionCount}>{session.logs_count} students</Text>
              <View
                style={[
                  styles.sessionStatus,
                  { backgroundColor: getStatusColor(session.status) + "20" },
                ]}
              >
                <Text
                  style={[
                    styles.sessionStatusText,
                    { color: getStatusColor(session.status) },
                  ]}
                >
                  {session.status.toUpperCase()}
                </Text>
              </View>
            </View>
          </TouchableOpacity>
        ))}
        {(!stats?.recent_sessions || stats.recent_sessions.length === 0) && (
          <View style={styles.emptyCard}>
            <Ionicons name="calendar-outline" size={26} color={colors.gray[400]} />
            <Text style={styles.emptyTitle}>No recent sessions</Text>
          </View>
        )}
      </View>

      {/* ---------------- Today's Attendance ---------------- */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Today's attendance</Text>
        <View style={styles.attendanceCard}>
          {stats?.today_attendance && stats.today_attendance.length > 0 ? (
            stats.today_attendance.map((item, index) => (
              <View key={index} style={styles.attendanceItem}>
                <View style={styles.attendanceInfo}>
                  <Text style={styles.attendanceName}>{item.student}</Text>
                  <Text style={styles.attendanceId}>{item.student_id}</Text>
                </View>
                <View style={styles.attendanceMeta}>
                  <Text style={styles.attendanceTime}>{item.time}</Text>
                  <View
                    style={[
                      styles.attendanceStatus,
                      { backgroundColor: getAttendanceStatusColor(item.status) + "20" },
                    ]}
                  >
                    <Text
                      style={[
                        styles.attendanceStatusText,
                        { color: getAttendanceStatusColor(item.status) },
                      ]}
                    >
                      {item.status.toUpperCase()}
                    </Text>
                  </View>
                </View>
              </View>
            ))
          ) : (
            <View style={styles.emptyCard}>
              <Ionicons name="people-outline" size={26} color={colors.gray[400]} />
              <Text style={styles.emptyTitle}>No check-ins today</Text>
            </View>
          )}
        </View>
      </View>

      {/* ---------------- Latest Bulletins ---------------- */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, styles.sectionTitleInline]}>
            Latest bulletins
          </Text>
          <TouchableOpacity
            onPress={() => navigation.navigate("BulletinBoard")}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Text style={styles.seeAll}>See all</Text>
          </TouchableOpacity>
        </View>
        {recentBulletins.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="megaphone-outline" size={26} color={colors.gray[400]} />
            <Text style={styles.emptyTitle}>No bulletins yet</Text>
          </View>
        ) : (
          recentBulletins.map((item: any) => (
            <TouchableOpacity
              key={item.id}
              style={styles.bulletin}
              activeOpacity={0.75}
              onPress={() => navigation.navigate("BulletinDetail", { id: item.id })}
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
              <Ionicons name="chevron-forward" size={18} color={colors.gray[400]} />
            </TouchableOpacity>
          ))
        )}
      </View>
    </ScrollView>
  );
};

/* ------------------------------------------------------------------ */

const MiniStat: React.FC<{
  icon: IconName;
  value: number;
  label: string;
  color?: string;
}> = ({ icon, value, label, color }) => (
  <View style={styles.miniStat} accessibilityLabel={`${label}: ${value}`}>
    <Ionicons name={icon} size={20} color={color || colors.gold[700]} />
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
  heroGrid: {
    flexDirection: "row",
    alignItems: "center",
  },
  heroStat: { flex: 1, alignItems: "center" },
  heroValue: {
    ...typography.h1,
    color: colors.navy[900],
    fontSize: 28,
    fontWeight: "800",
  },
  heroLabel: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
    marginTop: 2,
  },
  heroDivider: { width: 1, height: 40, backgroundColor: colors.gray[200] },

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
    fontSize: 11,
  },

  /* Status */
  statusCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.gray[200],
  },
  statusGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-around",
  },
  statusItem: {
    alignItems: "center",
    padding: spacing.sm,
    minWidth: 60,
  },
  statusDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginBottom: 4,
  },
  statusValue: {
    ...typography.h3,
    color: colors.navy[900],
  },
  statusLabel: {
    ...typography.caption,
    color: colors.gray[500],
  },
  eligibleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.gray[100],
  },
  eligibleLabel: {
    ...typography.bodySmall,
    color: colors.gray[600],
    fontWeight: "500",
  },
  eligibleBadge: {
    backgroundColor: colors.green[100],
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: 12,
  },
  eligibleBadgeText: {
    ...typography.caption,
    color: colors.green[700],
    fontWeight: "600",
  },

  /* Chart */
  chartCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.gray[200],
  },
  chartContainer: {
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "flex-end",
    height: 140,
    paddingTop: spacing.sm,
  },
  chartBar: { alignItems: "center", flex: 1 },
  chartFill: {
    width: 28,
    backgroundColor: colors.gold[500],
    borderRadius: 4,
    minHeight: 4,
    justifyContent: "flex-start",
    paddingTop: 2,
  },
  chartValue: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "bold",
    textAlign: "center",
  },
  chartLabel: {
    ...typography.caption,
    color: colors.gray[500],
    marginTop: 4,
  },

  /* Sessions */
  sessionItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    padding: spacing.md,
    borderRadius: 16,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.gray[200],
  },
  sessionInfo: { flex: 1 },
  sessionCode: {
    ...typography.body,
    fontWeight: "600",
    color: colors.navy[900],
  },
  sessionComponent: {
    ...typography.caption,
    color: colors.gray[500],
    marginTop: 2,
  },
  sessionMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  sessionCount: {
    ...typography.caption,
    color: colors.gray[500],
  },
  sessionStatus: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: 12,
  },
  sessionStatusText: {
    fontSize: 10,
    fontWeight: "700",
  },

  /* Attendance */
  attendanceCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.gray[200],
  },
  attendanceItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.gray[100],
  },
  attendanceInfo: { flex: 1 },
  attendanceName: {
    ...typography.body,
    fontWeight: "500",
    color: colors.navy[900],
  },
  attendanceId: {
    ...typography.caption,
    color: colors.gray[400],
  },
  attendanceMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  attendanceTime: {
    ...typography.caption,
    color: colors.gray[500],
  },
  attendanceStatus: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: 12,
  },
  attendanceStatusText: {
    fontSize: 10,
    fontWeight: "700",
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

  /* Empty */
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
});

export default DashboardScreen;