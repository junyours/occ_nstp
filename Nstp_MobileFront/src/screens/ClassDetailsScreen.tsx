import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Alert,
} from "react-native";
import { useAuth } from "../contexts/AuthContext";
import { api } from "../api/client";
import { colors, spacing, typography } from "../styles";
import AttendanceScanModal from "../screens/student/AttendanceScanModal";

interface ClassDetailsStats {
  class_name: string;
  component: string;
  status: string;
  enrolled_count: number;
  attended_count: number;
  completion_percentage: number;
}

interface ClassDetailsScreenProps {
  navigation: any;
  route?: any;
}

const ClassDetailsScreen: React.FC<ClassDetailsScreenProps> = ({ route }) => {
  const { user } = useAuth();
  const [classId] = useState<number | null>(route?.params?.classId || 1);
  const [classDetails, setClassDetails] = useState<ClassDetailsStats | null>(null);
  const [isPolling, setIsPolling] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [sessionData, setSessionData] = useState<any | null>(null);

  // Polling engine: check for active sessions every 10 seconds
  useEffect(() => {
    let cancelled = false;

    const pollBroadcast = async () => {
      try {
        if (!classId) return;

        const response = await api.post("/attendance/check-active-broadcast", {
          class_id: classId,
        });
        const data = response.data;

        if (data.has_active_broadcast && !modalVisible) {
          const sessionResponse = await api.get(
            `/attendance/sessions/${data.session_id}`
          );
          if (!cancelled) {
            setSessionData(sessionResponse.data.data);
            setModalVisible(true);
          }
        } else if (!data.has_active_broadcast && modalVisible) {
          if (!cancelled) {
            setModalVisible(false);
            setSessionData(null);
          }
        }
      } catch (error) {
        console.error("Polling error:", error);
      }
    };

    pollBroadcast();
    const intervalId = setInterval(pollBroadcast, 10000);

    return () => {
      cancelled = true;
      clearInterval(intervalId);
    };
  }, [user?.student_id, classId, modalVisible]);

  // Fetch class details when classId changes
  useEffect(() => {
    if (classId) {
      setClassDetails({
        class_name: "CWTS Section A",
        component: "CWTS",
        status: "Active",
        enrolled_count: 45,
        attended_count: 0,
        completion_percentage: 0,
      });
    }
  }, [classId]);

  return (
    <ScrollView
      style={styles.container}
      refreshControl={
        <RefreshControl
          refreshing={isPolling}
          onRefresh={() => setIsPolling(true)}
        />
      }
    >
      {/* Class Header */}
      <View style={styles.header}>
        <View style={styles.headerContent}>
          <Text style={styles.headerTitle}>My Class Schedule</Text>
          <Text style={styles.headerSubTitle}>{classDetails?.class_name}</Text>
        </View>
      </View>

      {/* Class Info Card */}
      <View style={styles.infoCard}>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Component:</Text>
          <Text style={styles.infoValue}>{classDetails?.component}</Text>
        </View>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Status:</Text>
          <Text
            style={[
              styles.infoValue,
              {
                color:
                  classDetails?.status === "Active"
                    ? colors.green[500]
                    : colors.red[500],
              },
            ]}
          >
            {classDetails?.status}
          </Text>
        </View>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Enrolled:</Text>
          <Text style={styles.infoValue}>
            {classDetails?.enrolled_count} students
          </Text>
        </View>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Attendance:</Text>
          <Text style={styles.infoValue}>
            {classDetails?.attended_count} of {classDetails?.enrolled_count} (
            {classDetails?.completion_percentage}%)
          </Text>
        </View>
      </View>

      {/* Broadcast Status */}
      <View style={styles.broadcastCard}>
        <Text style={styles.broadcastTitle}>Attendance Broadcast</Text>
        {modalVisible ? (
          <AttendanceScanModal
            visible={modalVisible}
            sessionData={sessionData}
            onSuccess={() => {
              setModalVisible(false);
              setSessionData(null);
              Alert.alert(
                "Attendance",
                "Face recognized! Attendance logged successfully."
              );
            }}
            onClose={() => setModalVisible(false)}
            onError={(message: string) => {
              Alert.alert("Verification Failed", message);
            }}
          />
        ) : (
          <View style={styles.broadcastStatus}>
            <Text style={styles.broadcastText}>
              No active attendance broadcast
            </Text>
            <Text style={styles.broadcastHint}>
              Tap to refresh or wait for faculty to start session
            </Text>
          </View>
        )}
      </View>

      {/* Action Button */}
      <View style={styles.actionSection}>
        <TouchableOpacity
          style={styles.refreshButton}
          onPress={() => {
            setIsPolling(true);
            api
              .post("/attendance/check-active-broadcast", { class_id: classId })
              .then(() => {
                setIsPolling(false);
              })
              .catch(() => {
                setIsPolling(false);
              });
          }}
        >
          <Text style={styles.refreshText}>
            {isPolling ? "Refreshing..." : "Refresh Broadcast Status"}
          </Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.gray[50],
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl,
    paddingBottom: spacing.md,
    backgroundColor: "#FFFFFF",
  },
  headerContent: {
    flex: 1,
  },
  headerTitle: {
    ...typography.h2,
    color: colors.navy[900],
  },
  headerSubTitle: {
    ...typography.bodySmall,
    color: colors.gray[500],
  },
  infoCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: spacing.lg,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    shadowColor: colors.navy[500],
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  infoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: spacing.sm,
  },
  infoLabel: {
    ...typography.caption,
    color: colors.gray[500],
  },
  infoValue: {
    ...typography.body,
    color: colors.navy[900],
    fontWeight: "500",
  },
  broadcastCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: spacing.lg,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    shadowColor: colors.navy[500],
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  broadcastTitle: {
    ...typography.body,
    fontWeight: "600",
    color: colors.navy[900],
    marginBottom: spacing.md,
  },
  broadcastStatus: {
    padding: spacing.md,
    backgroundColor: colors.gray[100],
    borderRadius: 12,
    marginBottom: spacing.md,
  },
  broadcastText: {
    ...typography.body,
    color: colors.gray[600],
  },
  broadcastHint: {
    ...typography.caption,
    color: colors.primary[500],
    marginTop: spacing.xs,
  },
  actionSection: {
    paddingHorizontal: spacing.lg,
    marginTop: spacing.lg,
  },
  refreshButton: {
    backgroundColor: colors.navy[600],
    borderRadius: 12,
    paddingVertical: spacing.md,
    alignItems: "center",
    justifyContent: "center",
  },
  refreshText: {
    ...typography.body,
    color: "#FFFFFF",
    fontWeight: "500",
  },
});

export default ClassDetailsScreen;