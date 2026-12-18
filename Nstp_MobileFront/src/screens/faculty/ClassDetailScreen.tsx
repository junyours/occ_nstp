import ClassRecord from "../../components/attendance/ClassRecord";
// src/screens/faculty/ClassDetailScreen.tsx
import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Alert,
  FlatList,
  ActivityIndicator,
  Platform,
} from "react-native";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../../api/client";
import { colors, spacing, typography } from "../../styles";

interface ClassDetail {
  id: number;
  name: string;
  description: string;
  component_type: string;
  class_code?: string | null;
  school_year?: string | null;
  academic_year?: {
    id: number;
    academic_year: string;
    semester: string;
  } | null;
  status: "active" | "archived";
  students: Array<{
    id: number;
    student_id: string;
    user: {
      first_name: string;
      last_name: string;
    };
  }>;
  students_count: number;
  created_at: string;
}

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

const ClassDetailScreen: React.FC = ({ route, navigation }: any) => {
  const { id } = route.params;
  const queryClient = useQueryClient();
  const [showStudents, setShowStudents] = useState(true);

  const {
    data: classData,
    isLoading,
    refetch,
  } = useQuery<ClassDetail>({
    queryKey: ["faculty", "class", id],
    queryFn: async () => {
      const response = await api.get(`/faculty/class/${id}`);
      return response.data.data;
    },
  });

  const archiveMutation = useMutation({
    mutationFn: async () => {
      const response = await api.patch(`/faculty/classes/${id}/archive`);
      return response.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["faculty", "class", id] });
      queryClient.invalidateQueries({ queryKey: ["faculty", "classes"] });
      Alert.alert(
        "Success",
        `Class ${classData?.status === "active" ? "archived" : "activated"} successfully`,
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      await api.delete(`/faculty/classes/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["faculty", "classes"] });
      Alert.alert("Success", "Class deleted successfully");
      navigation.goBack();
    },
  });

  const handleArchive = () => {
    Alert.alert(
      classData?.status === "active" ? "Archive Class" : "Activate Class",
      `Are you sure you want to ${classData?.status === "active" ? "archive" : "activate"} this class?`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Confirm", onPress: () => archiveMutation.mutate() },
      ],
    );
  };

  const handleDelete = () => {
    Alert.alert(
      "Delete Class",
      "Are you sure you want to delete this class? This action cannot be undone.",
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

  const renderStudent = ({ item }: { item: ClassDetail["students"][0] }) => (
    <TouchableOpacity
      style={styles.studentItem}
      onPress={() => navigation.navigate("StudentDetail", { id: item.id })}
      activeOpacity={0.75}
    >
      <View style={styles.studentAvatar}>
        <Text style={styles.studentAvatarText}>
          {item.user.first_name.charAt(0)}
          {item.user.last_name.charAt(0)}
        </Text>
      </View>
      <View style={styles.studentInfo}>
        <Text style={styles.studentName} numberOfLines={1}>
          {item.user.first_name} {item.user.last_name}
        </Text>
        <Text style={styles.studentId}>{item.student_id}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.gray[400]} />
    </TouchableOpacity>
  );

  if (isLoading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.navy[600]} />
        <Text style={styles.loadingText}>Loading class details…</Text>
      </View>
    );
  }

  if (!classData) {
    return (
      <View style={styles.centered}>
        <View style={styles.stateIconWrap}>
          <Ionicons name="file-tray-outline" size={36} color={colors.gray[400]} />
        </View>
        <Text style={styles.stateTitle}>Class not found</Text>
        <TouchableOpacity
          style={styles.secondaryButton}
          onPress={() => navigation.goBack()}
        >
          <Text style={styles.secondaryButtonText}>Go back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const isActive = classData.status === "active";
  const comp = getComponentColor(classData.component_type);
  const schoolYear =
    classData.school_year || classData.academic_year?.academic_year || "—";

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
      <View style={styles.overscroll} pointerEvents="none" />

      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerChips}>
          <View style={styles.headerChip}>
            <Ionicons name="flag-outline" size={13} color={colors.gold[200]} />
            <Text style={styles.headerChipText}>
              {getComponentLabel(classData.component_type)}
            </Text>
          </View>
          <View style={styles.headerChip}>
            <View
              style={[
                styles.statusDot,
                { backgroundColor: isActive ? colors.green[500] : colors.gray[400] },
              ]}
            />
            <Text style={styles.headerChipText}>
              {isActive ? "Active" : "Archived"}
            </Text>
          </View>
        </View>
        <Text style={styles.className}>{classData.name}</Text>
        {!!classData.description && (
          <Text style={styles.classDescription}>{classData.description}</Text>
        )}
      </View>

      {/* Stats card */}
      <View style={styles.statsCard}>
        <View style={styles.statItem}>
          <Ionicons name="people-outline" size={20} color={colors.gold[700]} />
          <Text style={styles.statValue}>{classData.students_count || 0}</Text>
          <Text style={styles.statLabel}>Students</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.statItem}>
          <Ionicons name="school-outline" size={20} color={colors.gold[700]} />
          <Text style={styles.statValue} numberOfLines={1}>
            {schoolYear}
          </Text>
          <Text style={styles.statLabel}>School year</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.statItem}>
          <Ionicons name="calendar-outline" size={20} color={colors.gold[700]} />
          <Text style={styles.statValue}>
            {new Date(classData.created_at).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
            })}
          </Text>
          <Text style={styles.statLabel}>Created</Text>
        </View>
      </View>

      {/* Class code */}
      {!!classData.class_code && (
        <View style={styles.codeCard}>
          <View style={styles.codeIconWrap}>
            <Ionicons name="key-outline" size={18} color={colors.gold[700]} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.codeLabel}>Class code</Text>
            <Text style={styles.codeValue} selectable>
              {classData.class_code}
            </Text>
          </View>
        </View>
      )}

      {/* Actions */}
      <View style={styles.actionRow}>
        <TouchableOpacity
          style={[styles.actionButton, styles.materialsButton]}
          onPress={() => navigation.navigate("Materials", { classId: classData.id })}
          activeOpacity={0.85}
        >
          <Ionicons name="folder-open-outline" size={20} color="#FFFFFF" />
          <Text style={styles.actionPrimaryText}>Materials</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.actionRow}>
        <TouchableOpacity
          style={[styles.actionButton, styles.actionSecondary]}
          onPress={handleArchive}
          disabled={archiveMutation.isPending}
          activeOpacity={0.85}
        >
          {archiveMutation.isPending ? (
            <ActivityIndicator size="small" color={colors.navy[600]} />
          ) : (
            <>
              <Ionicons
                name={isActive ? "archive-outline" : "refresh-outline"}
                size={20}
                color={colors.navy[600]}
              />
              <Text style={styles.actionSecondaryText}>
                {isActive ? "Archive" : "Activate"}
              </Text>
            </>
          )}
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.actionButton, styles.actionDanger]}
          onPress={handleDelete}
          disabled={deleteMutation.isPending}
          activeOpacity={0.85}
        >
          {deleteMutation.isPending ? (
            <ActivityIndicator size="small" color={colors.red[600]} />
          ) : (
            <>
              <Ionicons name="trash-outline" size={20} color={colors.red[600]} />
              <Text style={styles.actionDangerText}>Delete</Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      {/* Students */}
      <View style={styles.studentsCard}>
        <TouchableOpacity
          style={styles.studentsHeader}
          onPress={() => setShowStudents(!showStudents)}
          activeOpacity={0.75}
        >
          <View style={styles.studentsHeaderLeft}>
            <Ionicons name="people" size={18} color={colors.navy[600]} />
            <Text style={styles.studentsTitle}>Students</Text>
            <View style={styles.countPill}>
              <Text style={styles.countPillText}>
                {classData.students?.length || 0}
              </Text>
            </View>
          </View>
          <Ionicons
            name={showStudents ? "chevron-up" : "chevron-down"}
            size={20}
            color={colors.gray[400]}
          />
        </TouchableOpacity>

        {showStudents && (
          <View style={styles.studentsBody}>
            {classData.students?.length === 0 ? (
              <Text style={styles.emptyStudents}>No students enrolled yet</Text>
            ) : (
              <FlatList
                data={classData.students}
                keyExtractor={(item) => item.id.toString()}
                renderItem={renderStudent}
                scrollEnabled={false}
                ItemSeparatorComponent={() => <View style={styles.studentSep} />}
              />
            )}
          </View>
        )}
      </View>
      <ClassRecord classId={Number(id)}/>
    </ScrollView>
  );
};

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
  headerChips: { flexDirection: "row", gap: spacing.sm, marginBottom: spacing.md },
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
  className: {
    ...typography.h2,
    color: "#FFFFFF",
    fontSize: 26,
    fontWeight: "700",
  },
  classDescription: {
    ...typography.body,
    color: colors.gold[200],
    fontSize: 14,
    lineHeight: 21,
    marginTop: spacing.sm,
  },

  /* Stats */
  statsCard: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: -40,
    marginHorizontal: spacing.lg,
    backgroundColor: colors.gold[50],
    borderWidth: 1,
    borderColor: colors.gold[200],
    borderRadius: 20,
    paddingVertical: spacing.md,
    shadowColor: colors.navy[900],
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 20,
    elevation: 8,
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
  statDivider: { width: 1, height: 36, backgroundColor: colors.gold[200] },

  /* Code */
  codeCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: colors.gray[200],
    borderRadius: 16,
    padding: spacing.md,
  },
  codeIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.gold[50],
    borderWidth: 1,
    borderColor: colors.gold[200],
    alignItems: "center",
    justifyContent: "center",
  },
  codeLabel: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
  },
  codeValue: {
    ...typography.body,
    color: colors.gold[900],
    fontFamily: MONO,
    fontWeight: "700",
    fontSize: 17,
    letterSpacing: 1.5,
    marginTop: 1,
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
  materialsButton: { backgroundColor: colors.navy[600] },
  actionPrimaryText: { color: "#FFFFFF", fontWeight: "700", fontSize: 15 },
  actionSecondary: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1.5,
    borderColor: colors.navy[600],
  },
  actionSecondaryText: {
    color: colors.navy[600],
    fontWeight: "700",
    fontSize: 15,
  },
  actionDanger: {
    backgroundColor: colors.red[50],
    borderWidth: 1.5,
    borderColor: colors.red[200],
  },
  actionDangerText: {
    color: colors.red[600],
    fontWeight: "700",
    fontSize: 15,
  },

  /* Students */
  studentsCard: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.gray[200],
    overflow: "hidden",
  },
  studentsHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: spacing.md,
  },
  studentsHeaderLeft: { flexDirection: "row", alignItems: "center", gap: 8 },
  studentsTitle: {
    ...typography.body,
    color: colors.navy[900],
    fontWeight: "700",
  },
  countPill: {
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    paddingHorizontal: 8,
    backgroundColor: colors.gray[100],
    alignItems: "center",
    justifyContent: "center",
  },
  countPillText: {
    ...typography.caption,
    color: colors.gray[600],
    fontWeight: "700",
    fontSize: 12,
  },
  studentsBody: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
  },
  studentItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: spacing.sm,
  },
  studentSep: { height: 1, backgroundColor: colors.gray[100] },
  studentAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.navy[100],
    alignItems: "center",
    justifyContent: "center",
    marginRight: spacing.sm + 2,
  },
  studentAvatarText: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.navy[600],
  },
  studentInfo: { flex: 1 },
  studentName: {
    ...typography.bodySmall,
    fontWeight: "600",
    color: colors.navy[900],
  },
  studentId: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
  },
  emptyStudents: {
    ...typography.bodySmall,
    color: colors.gray[500],
    textAlign: "center",
    paddingVertical: spacing.md,
  },
});

export default ClassDetailScreen;