// src/screens/faculty/StudentsScreen.tsx
import React, { useState, useEffect, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  TextInput,
  FlatList,
  ActivityIndicator,
  Modal,
  Pressable,
  Alert,
  Platform,
  StatusBar,
} from "react-native";
import { useQuery } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import { facultyApi } from "../../api/client";
import StaleIndicator from "../../components/common/StaleIndicator";
import { colors, spacing, typography } from "../../styles";

interface Student {
  id: number;
  student_id: string;
  user: {
    first_name: string;
    last_name: string;
    email: string;
    contact_number?: string;
    profile_photo?: string | null;
    profile_photo_url?: string | null;
  };
  course: string;
  year_level: number;
  section: string;
  nstp_component_selected: string;
  completion_status: "pending" | "in_progress" | "completed" | "deficient";
  is_eligible_for_completion: boolean;
  completed_training_hours: number;
  total_training_hours: number;
  gender: string;
  birth_date?: string;
  address?: string;
  emergency_contact_name?: string;
  emergency_contact_number?: string;
}

type StatusFilter = "all" | "completed" | "in_progress" | "pending" | "deficient";
type IconName = keyof typeof Ionicons.glyphMap;

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const getStatusBadge = (status: string) => {
  const map: Record<
    string,
    { bg: string; text: string; label: string; icon: IconName }
  > = {
    completed: {
      bg: colors.green[100],
      text: colors.green[700],
      label: "Completed",
      icon: "checkmark-circle",
    },
    in_progress: {
      bg: colors.primary[100],
      text: colors.primary[700],
      label: "In Progress",
      icon: "time",
    },
    deficient: {
      bg: colors.red[100],
      text: colors.red[700],
      label: "Deficient",
      icon: "alert-circle",
    },
    pending: {
      bg: colors.yellow[100],
      text: colors.yellow[700],
      label: "Pending",
      icon: "hourglass-outline",
    },
  };
  return (
    map[status] || {
      bg: colors.gray[100],
      text: colors.gray[700],
      label: status,
      icon: "help-circle-outline" as IconName,
    }
  );
};

const getComponentColor = (comp?: string | null) => {
  const map: Record<string, { bg: string; text: string; label: string }> = {
    cwts: { bg: colors.primary[100], text: colors.primary[700], label: "CWTS" },
    rotc: { bg: colors.red[100], text: colors.red[700], label: "ROTC" },
    lts: { bg: colors.green[100], text: colors.green[700], label: "LTS" },
  };
  return (
    map[comp || ""] || {
      bg: colors.gray[100],
      text: colors.gray[600],
      label: "Unassigned",
    }
  );
};

const getInitials = (s: Student) => {
  const f = s.user?.first_name?.charAt(0) || "";
  const l = s.user?.last_name?.charAt(0) || "";
  return (f + l).toUpperCase() || "?";
};

const getAvatarColor = (s: Student) => {
  const palette = [
    colors.primary[500],
    colors.gold[500],
    colors.green[500],
    colors.red[500],
    colors.yellow[600],
  ];
  return palette[s.id % palette.length];
};

const formatDate = (d?: string) => {
  if (!d) return "N/A";
  try {
    return new Date(d).toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  } catch {
    return "N/A";
  }
};

/* ------------------------------------------------------------------ */
/* Screen                                                              */
/* ------------------------------------------------------------------ */

const FacultyStudents: React.FC = ({ navigation }: any) => {
  const [searchTerm, setSearchTerm] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [showDetailsModal, setShowDetailsModal] = useState(false);

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchTerm), 400);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const {
    data: response,
    isLoading,
    error,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: ["faculty", "students", search],
    queryFn: async () => {
      const res = await facultyApi.getStudents(search);
      return res as any;
    },
    staleTime: 30000,
  });

  const students: Student[] = useMemo(() => {
    if (!response) return [];
    if (Array.isArray(response)) return response;
    return response.data ?? [];
  }, [response]);

  const classCount: number =
    (response && !Array.isArray(response) && response.meta?.class_count) || 0;

  const stats = useMemo(() => {
    const s = students;
    return {
      total: s.length,
      completed: s.filter((x) => x.completion_status === "completed").length,
      inProgress: s.filter((x) => x.completion_status === "in_progress").length,
      pending: s.filter((x) => x.completion_status === "pending").length,
      deficient: s.filter((x) => x.completion_status === "deficient").length,
      eligible: s.filter((x) => x.is_eligible_for_completion).length,
    };
  }, [students]);

  const filteredStudents = useMemo(() => {
    let list = [...students];

    if (statusFilter !== "all") {
      list = list.filter((s) => s.completion_status === statusFilter);
    }

    const genderOrder = (g: string) => {
      const gl = (g || "").toLowerCase();
      if (gl === "male") return 0;
      if (gl === "female") return 1;
      return 2;
    };

    list.sort((a, b) => {
      const g = genderOrder(a.gender) - genderOrder(b.gender);
      if (g !== 0) return g;
      const al = (a.user?.last_name || "").toLowerCase();
      const bl = (b.user?.last_name || "").toLowerCase();
      return al.localeCompare(bl);
    });

    return list;
  }, [students, statusFilter]);

  const openDetails = (student: Student) => {
    setSelectedStudent(student);
    setShowDetailsModal(true);
  };

  const closeDetails = () => {
    setShowDetailsModal(false);
    setTimeout(() => setSelectedStudent(null), 250);
  };

  const filterOptions: Array<{
    key: StatusFilter;
    label: string;
    count: number;
    color: string;
  }> = [
    { key: "all", label: "All", count: stats.total, color: colors.navy[600] },
    {
      key: "completed",
      label: "Completed",
      count: stats.completed,
      color: colors.green[500],
    },
    {
      key: "in_progress",
      label: "In Progress",
      count: stats.inProgress,
      color: colors.primary[500],
    },
    {
      key: "pending",
      label: "Pending",
      count: stats.pending,
      color: colors.yellow[500],
    },
    {
      key: "deficient",
      label: "Deficient",
      count: stats.deficient,
      color: colors.red[500],
    },
  ];

  /* ---------------- Loading ---------------- */
  if (isLoading && !isFetching) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.navy[600]} />
        <Text style={styles.loadingText}>Loading your students…</Text>
      </View>
    );
  }

  /* ---------------- Error ---------------- */
  if (error) {
    return (
      <View style={styles.centered}>
        <View style={[styles.stateIconWrap, { backgroundColor: "#FEF2F2" }]}>
          <Ionicons name="alert-circle" size={36} color={colors.red[500]} />
        </View>
        <Text style={styles.stateTitle}>Failed to load students</Text>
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
      </View>
    );
  }

  /* ---------------- List header ---------------- */
  const listHeader = (
    <View>
      <View style={styles.overscroll} pointerEvents="none" />

      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <View style={styles.headerText}>
            <Text style={styles.title}>My students</Text>
            <Text style={styles.subtitle}>
              Enrolled in your classes
              {classCount > 0 && (
                <Text style={styles.subtitleMuted}>
                  {" "}
                  · {classCount} class{classCount !== 1 ? "es" : ""}
                </Text>
              )}
            </Text>
          </View>
          <View style={styles.autoChip}>
            <Ionicons name="people-outline" size={13} color={colors.gold[200]} />
            <Text style={styles.autoChipText}>{stats.total}</Text>
          </View>
        </View>
      </View>

      {/* Summary card */}
      <View style={styles.summary}>
        <SummaryItem value={stats.total} label="Total" />
        <View style={styles.summaryDivider} />
        <SummaryItem
          value={stats.completed}
          label="Completed"
          accent={colors.green[500]}
        />
        <View style={styles.summaryDivider} />
        <SummaryItem
          value={stats.inProgress}
          label="In Progress"
          accent={colors.primary[500]}
        />
        <View style={styles.summaryDivider} />
        <SummaryItem
          value={stats.deficient}
          label="Deficient"
          accent={colors.red[500]}
        />
      </View>

      <View style={styles.staleWrap}>
        <StaleIndicator />
      </View>

      {/* Search */}
      <View style={styles.searchCard}>
        <Ionicons name="search" size={18} color={colors.gray[400]} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search by name, ID, or email…"
          placeholderTextColor={colors.gray[400]}
          value={searchTerm}
          onChangeText={setSearchTerm}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
        />
        {searchTerm.length > 0 && (
          <TouchableOpacity
            onPress={() => setSearchTerm("")}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="close-circle" size={20} color={colors.gray[400]} />
          </TouchableOpacity>
        )}
      </View>

      {/* Filters */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRow}
      >
        {filterOptions.map((opt) => {
          const active = statusFilter === opt.key;
          return (
            <TouchableOpacity
              key={opt.key}
              style={[
                styles.filterChip,
                active && {
                  backgroundColor: opt.color,
                  borderColor: opt.color,
                },
              ]}
              onPress={() => setStatusFilter(opt.key)}
              activeOpacity={0.85}
            >
              <Text
                style={[
                  styles.filterChipText,
                  active && styles.filterChipTextActive,
                ]}
              >
                {opt.label}
              </Text>
              <View
                style={[
                  styles.filterCount,
                  active && styles.filterCountActive,
                ]}
              >
                <Text
                  style={[
                    styles.filterCountText,
                    active && styles.filterCountTextActive,
                  ]}
                >
                  {opt.count}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <Text style={styles.resultText}>
        Showing {filteredStudents.length} of {stats.total} students
      </Text>
    </View>
  );

  /* ---------------- Render ---------------- */
  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />
      <FlatList
        data={filteredStudents}
        keyExtractor={(item) => item.id.toString()}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isFetching && !isLoading}
            onRefresh={refetch}
            tintColor="#FFFFFF"
            colors={[colors.navy[600]]}
          />
        }
        ListHeaderComponent={listHeader}
        ItemSeparatorComponent={() => <View style={{ height: spacing.sm }} />}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <View style={styles.emptyIconWrap}>
              <Ionicons name="people-outline" size={34} color={colors.gold[700]} />
            </View>
            <Text style={styles.emptyTitle}>
              {search
                ? "No students match your search"
                : statusFilter !== "all"
                  ? `No ${statusFilter.replace("_", " ")} students`
                  : "No students yet"}
            </Text>
            <Text style={styles.emptyText}>
              {search
                ? "Try a different name, ID, or email."
                : statusFilter !== "all"
                  ? "Try a different filter."
                  : "Students enrolled in your classes will appear here."}
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const status = getStatusBadge(item.completion_status);
          const comp = getComponentColor(item.nstp_component_selected);
          const pct =
            item.total_training_hours > 0
              ? Math.min(
                  100,
                  Math.round(
                    (item.completed_training_hours /
                      item.total_training_hours) *
                      100,
                  ),
                )
              : 0;

          return (
            <TouchableOpacity
              style={styles.card}
              onPress={() => openDetails(item)}
              activeOpacity={0.75}
            >
              <View style={styles.cardTop}>
                <View style={styles.avatarWrap}>
                  <View
                    style={[
                      styles.avatar,
                      { backgroundColor: getAvatarColor(item) },
                    ]}
                  >
                    <Text style={styles.avatarText}>{getInitials(item)}</Text>
                  </View>
                  {item.is_eligible_for_completion && (
                    <View style={styles.eligibleDot}>
                      <Ionicons name="checkmark" size={10} color="#FFFFFF" />
                    </View>
                  )}
                </View>

                <View style={styles.nameBlock}>
                  <Text style={styles.name} numberOfLines={1}>
                    {item.user?.first_name} {item.user?.last_name}
                  </Text>
                  <View style={styles.metaRow}>
                    <Text style={styles.metaId}>{item.student_id}</Text>
                    {item.course && (
                      <>
                        <Text style={styles.metaDot}>•</Text>
                        <Text style={styles.metaSmall}>{item.course}</Text>
                      </>
                    )}
                    {item.year_level && (
                      <>
                        <Text style={styles.metaDot}>•</Text>
                        <Text style={styles.metaSmall}>
                          Yr {item.year_level}
                        </Text>
                      </>
                    )}
                  </View>
                </View>

                <View
                  style={[styles.statusPill, { backgroundColor: status.bg }]}
                >
                  <Ionicons
                    name={status.icon}
                    size={11}
                    color={status.text}
                  />
                  <Text style={[styles.statusText, { color: status.text }]}>
                    {status.label}
                  </Text>
                </View>
              </View>

              <View style={styles.chipRow}>
                <View
                  style={[styles.componentChip, { backgroundColor: comp.bg }]}
                >
                  <Text
                    style={[styles.componentChipText, { color: comp.text }]}
                  >
                    {comp.label}
                  </Text>
                </View>
                {item.section && (
                  <View style={styles.sectionChip}>
                    <Ionicons
                      name="people-outline"
                      size={11}
                      color={colors.gray[600]}
                    />
                    <Text style={styles.sectionChipText}>
                      Sec {item.section}
                    </Text>
                  </View>
                )}
                {item.gender && (
                  <View style={styles.sectionChip}>
                    <Ionicons
                      name={
                        item.gender.toLowerCase() === "male"
                          ? "male"
                          : item.gender.toLowerCase() === "female"
                            ? "female"
                            : "person"
                      }
                      size={11}
                      color={colors.gray[600]}
                    />
                    <Text style={styles.sectionChipText}>{item.gender}</Text>
                  </View>
                )}
              </View>

              <View style={styles.progressBlock}>
                <View style={styles.progressHeader}>
                  <Text style={styles.progressLabel}>Training hours</Text>
                  <Text style={styles.progressValue}>
                    {item.completed_training_hours} /{" "}
                    {item.total_training_hours || 90}
                    <Text style={styles.progressPct}> ({pct}%)</Text>
                  </Text>
                </View>
                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressFill,
                      {
                        width: `${pct}%`,
                        backgroundColor:
                          pct >= 100
                            ? colors.green[500]
                            : pct >= 60
                              ? colors.primary[500]
                              : colors.yellow[500],
                      },
                    ]}
                  />
                </View>
              </View>

              <View style={styles.cardFooter}>
                <Text style={styles.emailText} numberOfLines={1}>
                  {item.user?.email}
                </Text>
                <View style={styles.viewBtn}>
                  <Text style={styles.viewBtnText}>View</Text>
                  <Ionicons
                    name="chevron-forward"
                    size={14}
                    color={colors.navy[600]}
                  />
                </View>
              </View>
            </TouchableOpacity>
          );
        }}
      />

      {/* ==================== DETAILS MODAL ==================== */}
      <Modal
        visible={showDetailsModal}
        animationType="slide"
        transparent
        onRequestClose={closeDetails}
      >
        <View style={styles.modalOverlay}>
          <Pressable style={styles.modalBackdrop} onPress={closeDetails} />

          <View style={styles.modalSheet}>
            {selectedStudent && (
              <>
                {/* Handle bar */}
                <View style={styles.modalHandleWrap}>
                  <View style={styles.modalHandle} />
                </View>

                {/* Header */}
                <View style={styles.modalHeader}>
                  <View style={styles.modalHeaderLeft}>
                    <View
                      style={[
                        styles.modalAvatar,
                        { backgroundColor: getAvatarColor(selectedStudent) },
                      ]}
                    >
                      <Text style={styles.modalAvatarInitials}>
                        {getInitials(selectedStudent)}
                      </Text>
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.modalName} numberOfLines={1}>
                        {selectedStudent.user?.first_name}{" "}
                        {selectedStudent.user?.last_name}
                      </Text>
                      <View style={styles.modalIdRow}>
                        <Text style={styles.modalId}>
                          {selectedStudent.student_id}
                        </Text>
                        <TouchableOpacity
                          onPress={async () => {
                            await Clipboard.setStringAsync(
                              selectedStudent.student_id,
                            );
                            Alert.alert("Copied", "Student ID copied");
                          }}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          <Ionicons
                            name="copy-outline"
                            size={14}
                            color={colors.gray[400]}
                          />
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>
                  <TouchableOpacity
                    style={styles.modalCloseBtn}
                    onPress={closeDetails}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Ionicons name="close" size={22} color={colors.gray[500]} />
                  </TouchableOpacity>
                </View>

                {/* Body */}
                <ScrollView
                  style={styles.modalBody}
                  contentContainerStyle={styles.modalBodyContent}
                  showsVerticalScrollIndicator={false}
                >
                  {/* Status banner */}
                  <View
                    style={[
                      styles.statusBanner,
                      {
                        backgroundColor: getStatusBadge(
                          selectedStudent.completion_status,
                        ).bg,
                      },
                    ]}
                  >
                    <Ionicons
                      name={
                        getStatusBadge(selectedStudent.completion_status).icon
                      }
                      size={20}
                      color={
                        getStatusBadge(selectedStudent.completion_status).text
                      }
                    />
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[
                          styles.statusBannerTitle,
                          {
                            color: getStatusBadge(
                              selectedStudent.completion_status,
                            ).text,
                          },
                        ]}
                      >
                        {getStatusBadge(selectedStudent.completion_status).label}
                      </Text>
                      <Text
                        style={[
                          styles.statusBannerSub,
                          {
                            color: getStatusBadge(
                              selectedStudent.completion_status,
                            ).text,
                          },
                        ]}
                      >
                        {selectedStudent.is_eligible_for_completion
                          ? "Eligible for completion"
                          : "Not yet eligible for completion"}
                      </Text>
                    </View>
                  </View>

                  {/* Training hours */}
                  {(() => {
                    const pct =
                      selectedStudent.total_training_hours > 0
                        ? Math.min(
                            100,
                            Math.round(
                              (selectedStudent.completed_training_hours /
                                selectedStudent.total_training_hours) *
                                100,
                            ),
                          )
                        : 0;
                    return (
                      <View style={styles.detailSection}>
                        <Text style={styles.detailSectionTitle}>
                          Training hours
                        </Text>
                        <View style={styles.hoursRow}>
                          <View style={styles.hoursBox}>
                            <Text style={styles.hoursValue}>
                              {selectedStudent.completed_training_hours}
                            </Text>
                            <Text style={styles.hoursLabel}>Completed</Text>
                          </View>
                          <View style={styles.hoursBox}>
                            <Text style={styles.hoursValue}>
                              {selectedStudent.total_training_hours || 90}
                            </Text>
                            <Text style={styles.hoursLabel}>Required</Text>
                          </View>
                          <View style={styles.hoursBox}>
                            <Text
                              style={[
                                styles.hoursValue,
                                {
                                  color:
                                    pct >= 100
                                      ? colors.green[600]
                                      : pct >= 60
                                        ? colors.primary[600]
                                        : colors.yellow[600],
                                },
                              ]}
                            >
                              {pct}%
                            </Text>
                            <Text style={styles.hoursLabel}>Progress</Text>
                          </View>
                        </View>
                        <View style={styles.progressTrack}>
                          <View
                            style={[
                              styles.progressFill,
                              {
                                width: `${pct}%`,
                                backgroundColor:
                                  pct >= 100
                                    ? colors.green[500]
                                    : pct >= 60
                                      ? colors.primary[500]
                                      : colors.yellow[500],
                              },
                            ]}
                          />
                        </View>
                      </View>
                    );
                  })()}

                  {/* Academic */}
                  <View style={styles.detailSection}>
                    <Text style={styles.detailSectionTitle}>Academic</Text>
                    <DetailRow
                      icon="school-outline"
                      label="Course"
                      value={selectedStudent.course || "N/A"}
                    />
                    <DetailRow
                      icon="calendar-outline"
                      label="Year level"
                      value={
                        selectedStudent.year_level
                          ? `Year ${selectedStudent.year_level}`
                          : "N/A"
                      }
                    />
                    <DetailRow
                      icon="people-outline"
                      label="Section"
                      value={selectedStudent.section || "N/A"}
                    />
                  </View>

                  {/* Contact */}
                  <View style={styles.detailSection}>
                    <Text style={styles.detailSectionTitle}>Contact</Text>
                    <DetailRow
                      icon="mail-outline"
                      label="Email"
                      value={selectedStudent.user?.email || "N/A"}
                    />
                    <DetailRow
                      icon="call-outline"
                      label="Phone"
                      value={
                        selectedStudent.user?.contact_number || "Not provided"
                      }
                    />
                  </View>

                  {/* Personal */}
                  <View style={styles.detailSection}>
                    <Text style={styles.detailSectionTitle}>Personal</Text>
                    <DetailRow
                      icon="male-female-outline"
                      label="Gender"
                      value={
                        selectedStudent.gender
                          ? selectedStudent.gender.charAt(0).toUpperCase() +
                            selectedStudent.gender.slice(1)
                          : "N/A"
                      }
                    />
                    <DetailRow
                      icon="gift-outline"
                      label="Birth date"
                      value={formatDate(selectedStudent.birth_date)}
                    />
                    <DetailRow
                      icon="location-outline"
                      label="Address"
                      value={selectedStudent.address || "N/A"}
                    />
                  </View>

                  {/* NSTP */}
                  <View style={styles.detailSection}>
                    <Text style={styles.detailSectionTitle}>NSTP</Text>
                    <DetailRow
                      icon="flag-outline"
                      label="Component"
                      value={
                        selectedStudent.nstp_component_selected?.toUpperCase() ||
                        "Unassigned"
                      }
                    />
                    <DetailRow
                      icon="checkmark-circle-outline"
                      label="Eligible"
                      value={
                        selectedStudent.is_eligible_for_completion
                          ? "Yes"
                          : "No"
                      }
                    />
                  </View>

                  {/* Emergency */}
                  {(selectedStudent.emergency_contact_name ||
                    selectedStudent.emergency_contact_number) && (
                    <View style={styles.detailSection}>
                      <Text style={styles.detailSectionTitle}>
                        Emergency contact
                      </Text>
                      <DetailRow
                        icon="person-outline"
                        label="Name"
                        value={
                          selectedStudent.emergency_contact_name || "N/A"
                        }
                      />
                      <DetailRow
                        icon="call-outline"
                        label="Number"
                        value={
                          selectedStudent.emergency_contact_number || "N/A"
                        }
                      />
                    </View>
                  )}

                  <View style={{ height: spacing.lg }} />
                </ScrollView>

                {/* Footer */}
                <View style={styles.modalFooter}>
                  <TouchableOpacity
                    style={styles.modalFooterBtn}
                    onPress={closeDetails}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.modalFooterBtnText}>Close</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
};

/* ------------------------------------------------------------------ */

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

const DetailRow: React.FC<{
  icon: IconName;
  label: string;
  value: string;
}> = ({ icon, label, value }) => (
  <View style={styles.detailRow}>
    <Ionicons
      name={icon}
      size={16}
      color={colors.gray[400]}
      style={styles.detailRowIcon}
    />
    <Text style={styles.detailRowLabel}>{label}</Text>
    <Text style={styles.detailRowValue} numberOfLines={2}>
      {value}
    </Text>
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
  subtitleMuted: { color: colors.gold[200], opacity: 0.7 },
  autoChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.1)",
  },
  autoChipText: {
    ...typography.caption,
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 13,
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
  staleWrap: { paddingHorizontal: spacing.lg, marginTop: spacing.sm },

  /* Search */
  searchCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.gray[200],
  },
  searchInput: {
    flex: 1,
    ...typography.body,
    color: colors.navy[900],
    fontSize: 15,
    minHeight: 52,
  },

  /* Filters */
  filterRow: {
    flexDirection: "row",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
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
    marginRight: spacing.sm,
  },
  filterChipText: {
    ...typography.bodySmall,
    color: colors.gray[600],
    fontWeight: "600",
    fontSize: 13,
  },
  filterChipTextActive: { color: "#FFFFFF" },
  filterCount: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    backgroundColor: colors.gray[100],
    alignItems: "center",
    justifyContent: "center",
  },
  filterCountActive: { backgroundColor: "rgba(255,255,255,0.25)" },
  filterCountText: {
    ...typography.caption,
    color: colors.gray[600],
    fontWeight: "700",
    fontSize: 11,
  },
  filterCountTextActive: { color: "#FFFFFF" },
  resultText: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
    paddingHorizontal: spacing.lg,
    marginTop: spacing.sm,
  },

  /* Card */
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: spacing.md,
    marginHorizontal: spacing.lg,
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
    gap: spacing.sm,
  },
  avatarWrap: { position: "relative" },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.navy[100],
  },
  avatarText: { fontSize: 15, fontWeight: "700", color: "#FFFFFF" },
  eligibleDot: {
    position: "absolute",
    bottom: -2,
    right: -2,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.green[500],
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#FFFFFF",
  },
  nameBlock: { flex: 1, minWidth: 0 },
  name: {
    ...typography.body,
    fontWeight: "700",
    color: colors.navy[900],
    fontSize: 15,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 2,
    flexWrap: "wrap",
  },
  metaId: {
    ...typography.caption,
    color: colors.navy[600],
    fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }),
    fontSize: 11,
    fontWeight: "600",
  },
  metaDot: { ...typography.caption, color: colors.gray[300], fontSize: 10 },
  metaSmall: { ...typography.caption, color: colors.gray[500], fontSize: 11 },

  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  statusText: { fontSize: 10, fontWeight: "700" },

  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: spacing.sm,
  },
  componentChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  componentChipText: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  sectionChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: colors.gray[100],
  },
  sectionChipText: {
    fontSize: 10,
    color: colors.gray[600],
    fontWeight: "600",
  },

  progressBlock: {
    marginTop: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.gray[100],
  },
  progressHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  progressLabel: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 10,
    textTransform: "uppercase",
    letterSpacing: 0.6,
    fontWeight: "700",
  },
  progressValue: {
    ...typography.caption,
    color: colors.navy[900],
    fontSize: 11,
    fontWeight: "700",
  },
  progressPct: { color: colors.gray[500], fontWeight: "500" },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.gray[100],
    overflow: "hidden",
  },
  progressFill: { height: "100%", borderRadius: 3 },

  cardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  emailText: {
    ...typography.caption,
    color: colors.gray[400],
    fontSize: 11,
    flex: 1,
  },
  viewBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: colors.gray[50],
  },
  viewBtnText: {
    ...typography.caption,
    color: colors.navy[600],
    fontWeight: "700",
    fontSize: 11,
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
    textAlign: "center",
  },
  emptyText: {
    ...typography.bodySmall,
    color: colors.gray[500],
    textAlign: "center",
    marginTop: spacing.xs,
    maxWidth: 280,
  },

  /* Modal */
  modalOverlay: {
    flex: 1,
    justifyContent: "flex-end",
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.5)",
  },
  modalSheet: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: "88%",
    overflow: "hidden",
  },
  modalHandleWrap: {
    alignItems: "center",
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
  },
  modalHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.gray[300],
  },

  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.gray[200],
  },
  modalHeaderLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    flex: 1,
    minWidth: 0,
  },
  modalAvatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
  },
  modalAvatarInitials: { fontSize: 18, fontWeight: "800", color: "#FFFFFF" },
  modalName: {
    ...typography.h3,
    color: colors.navy[900],
    fontSize: 17,
    fontWeight: "700",
  },
  modalIdRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 2,
  },
  modalId: {
    ...typography.caption,
    color: colors.gray[500],
    fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }),
    fontSize: 12,
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.gray[100],
  },

  modalBody: { flexGrow: 1 },
  modalBodyContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
  },

  statusBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: 14,
    marginBottom: spacing.md,
  },
  statusBannerTitle: {
    ...typography.body,
    fontWeight: "800",
    fontSize: 14,
  },
  statusBannerSub: {
    ...typography.caption,
    fontSize: 11,
    marginTop: 1,
    opacity: 0.9,
  },

  detailSection: {
    marginBottom: spacing.md,
    backgroundColor: colors.gray[50],
    borderRadius: 14,
    padding: spacing.md,
  },
  detailSectionTitle: {
    ...typography.caption,
    color: colors.gray[500],
    fontWeight: "700",
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: 0.6,
    marginBottom: spacing.sm,
  },

  hoursRow: {
    flexDirection: "row",
    justifyContent: "space-around",
    marginBottom: spacing.sm,
  },
  hoursBox: { alignItems: "center", flex: 1 },
  hoursValue: {
    ...typography.h3,
    color: colors.navy[900],
    fontSize: 20,
    fontWeight: "800",
  },
  hoursLabel: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 10,
    marginTop: 2,
  },

  detailRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.gray[100],
  },
  detailRowIcon: { marginTop: 2 },
  detailRowLabel: {
    ...typography.caption,
    color: colors.gray[500],
    width: 90,
    fontSize: 12,
  },
  detailRowValue: {
    ...typography.bodySmall,
    color: colors.navy[900],
    fontWeight: "600",
    flex: 1,
    fontSize: 13,
  },

  modalFooter: {
    padding: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.gray[200],
    backgroundColor: "#FFFFFF",
  },
  modalFooterBtn: {
    backgroundColor: colors.navy[600],
    paddingVertical: spacing.md,
    borderRadius: 14,
    alignItems: "center",
    minHeight: 52,
    justifyContent: "center",
  },
  modalFooterBtnText: {
    ...typography.body,
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 15,
  },
});

export default FacultyStudents;