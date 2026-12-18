import {certificateVerificationUrl,downloadCertificateFile} from '../../utils/certificateFiles';
// src/screens/student/CertificatesScreen.tsx
import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  RefreshControl,
  Share,
  Alert,
  FlatList,
  ActivityIndicator,
  Platform,
  StatusBar,
} from "react-native";
import { useQuery } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { api } from "../../api/client";
import { colors, spacing, typography } from "../../styles";

interface Certificate {
  id: number;
  certificate_number: string;
  certificate_type: string;
  status: string;
  issued_at: string;
  file_path: string;
  qr_code_path?: string;
  description?: string;
}

type IconName = keyof typeof Ionicons.glyphMap;

const MONO = Platform.select({ ios: "Menlo", default: "monospace" });

const getTypeIcon = (type: string): IconName => {
  switch (type) {
    case "completion":
      return "school";
    case "participation":
      return "ribbon";
    case "training":
      return "clipboard";
    default:
      return "document-text";
  }
};

const getTypeLabel = (type: string) => {
  switch (type) {
    case "completion":
      return "Completion";
    case "participation":
      return "Participation";
    case "training":
      return "Training";
    default:
      return type;
  }
};

const getStatusColor = (status: string) => {
  switch (status) {
    case "issued":
      return colors.green[500];
    case "revoked":
      return colors.red[500];
    default:
      return colors.yellow[500];
  }
};

const getStatusLabel = (status: string) => {
  switch (status) {
    case "issued":
      return "Issued";
    case "revoked":
      return "Revoked";
    default:
      return "Draft";
  }
};

const getStatusIcon = (status: string): IconName => {
  switch (status) {
    case "issued":
      return "checkmark-circle";
    case "revoked":
      return "close-circle";
    default:
      return "time";
  }
};

const CertificatesScreen: React.FC = ({ navigation }: any) => {
  const [refreshing, setRefreshing] = useState(false);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);

  const {
    data: certificates,
    isLoading,
    refetch,
  } = useQuery<Certificate[]>({
    queryKey: ["student", "certificates"],
    queryFn: async () => {
      const response = await api.get("/student/certificates");
      return response.data.data;
    },
  });

  const handleRefresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };

  const handleDownload = async (certificate: Certificate) => {
    if (downloadingId !== null) return;
    setDownloadingId(certificate.id);
    try {
      await downloadCertificateFile(certificate.id, certificate.certificate_number);
      Alert.alert("Certificate saved", "Your PDF is saved on this phone. You can use the share menu to save a copy elsewhere.");
    } catch (error: any) {
      Alert.alert("Download failed", error?.message || "We couldn't download this certificate. Please try again.");
    } finally { setDownloadingId(null); }
  };

  const handleShare = async (certificate: Certificate) => {
    try {
      const url = certificateVerificationUrl(certificate.certificate_number);
      await Share.share({
        message: `Verify my NSTP Certificate: ${url}`,
        title: "NSTP Certificate Verification",
      });
    } catch (error) {
      Alert.alert("Error", "Failed to share certificate");
    }
  };

  if (isLoading && !refreshing) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.navy[600]} />
        <Text style={styles.loadingText}>Loading certificates…</Text>
      </View>
    );
  }

  const count = certificates?.length || 0;

  const listHeader = (
    <View>
      <View style={styles.overscroll} pointerEvents="none" />
      <View style={styles.header}>
        <Text style={styles.title}>My certificates</Text>
        <Text style={styles.subtitle}>
          Download or share proof of your NSTP training
        </Text>
        <View style={styles.countChip}>
          <Ionicons name="ribbon-outline" size={14} color={colors.gold[200]} />
          <Text style={styles.countChipText}>
            {count} {count === 1 ? "certificate" : "certificates"}
          </Text>
        </View>
      </View>
      <View style={styles.headerSpacer} />
    </View>
  );

  const renderCertificate = ({ item }: { item: Certificate }) => {
    const statusColor = getStatusColor(item.status);
    const isDownloading = downloadingId === item.id;

    return (
      <TouchableOpacity
        style={styles.card}
        onPress={() => navigation.navigate("CertificateDetail", { id: item.id })}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={`${getTypeLabel(item.certificate_type)} certificate ${item.certificate_number}, ${getStatusLabel(item.status)}`}
      >
        <View style={styles.cardHeader}>
          <View style={styles.typeIconWrap}>
            <Ionicons
              name={getTypeIcon(item.certificate_type)}
              size={24}
              color={colors.gold[700]}
            />
          </View>
          <View style={styles.cardInfo}>
            <Text style={styles.cardType}>
              {getTypeLabel(item.certificate_type)} certificate
            </Text>
            <Text style={styles.cardNumber} numberOfLines={1}>
              {item.certificate_number}
            </Text>
          </View>
          <View style={[styles.statusPill, { backgroundColor: statusColor + "20" }]}>
            <Ionicons name={getStatusIcon(item.status)} size={14} color={statusColor} />
            <Text style={styles.statusPillText}>{getStatusLabel(item.status)}</Text>
          </View>
        </View>

        {!!item.description && (
          <Text style={styles.cardDescription} numberOfLines={2}>
            {item.description}
          </Text>
        )}

        <View style={styles.cardFooter}>
          <View style={styles.dateRow}>
            <Ionicons name="calendar-outline" size={14} color={colors.gray[500]} />
            <Text style={styles.dateText}>
              {new Date(item.issued_at).toLocaleDateString(undefined, {
                month: "short",
                day: "numeric",
                year: "numeric",
              })}
            </Text>
          </View>

          <View style={styles.actions}>
            <TouchableOpacity
              style={styles.shareButton}
              onPress={() => handleShare(item)}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={`Share certificate ${item.certificate_number}`}
            >
              <Ionicons name="share-outline" size={19} color={colors.navy[600]} />
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.downloadButton,
                downloadingId !== null && !isDownloading && styles.downloadDisabled,
              ]}
              onPress={() => handleDownload(item)}
              disabled={downloadingId !== null}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={`Download certificate ${item.certificate_number}`}
              accessibilityState={{ busy: isDownloading }}
            >
              {isDownloading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons name="download-outline" size={18} color="#FFFFFF" />
              )}
              <Text style={styles.downloadText}>
                {isDownloading ? "Saving…" : "PDF"}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />
      <FlatList
        data={certificates}
        keyExtractor={(item) => item.id.toString()}
        renderItem={renderCertificate}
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
              <Ionicons name="ribbon-outline" size={34} color={colors.gold[700]} />
            </View>
            <Text style={styles.emptyTitle}>No certificates yet</Text>
            <Text style={styles.emptyText}>
              Complete your NSTP requirements and your certificates will appear here.
            </Text>
          </View>
        }
      />
    </View>
  );
};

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
    paddingBottom: 40,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
  headerSpacer: { height: spacing.xs },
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
  countChip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    marginTop: spacing.md,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.1)",
  },
  countChipText: {
    ...typography.caption,
    color: "#FFFFFF",
    fontWeight: "600",
    fontSize: 12,
  },

  /* Cards */
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: spacing.md,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    borderWidth: 1,
    borderColor: colors.gray[200],
    shadowColor: colors.navy[900],
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  typeIconWrap: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: colors.gold[50],
    borderWidth: 1,
    borderColor: colors.gold[200],
    alignItems: "center",
    justifyContent: "center",
  },
  cardInfo: { flex: 1 },
  cardType: {
    ...typography.body,
    color: colors.navy[900],
    fontWeight: "700",
  },
  cardNumber: {
    ...typography.caption,
    color: colors.gray[500],
    fontFamily: MONO,
    fontSize: 12,
    letterSpacing: 0.5,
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
  cardDescription: {
    ...typography.bodySmall,
    color: colors.gray[600],
    lineHeight: 19,
    marginTop: spacing.sm + 2,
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
  dateRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  dateText: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
  },
  actions: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  shareButton: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.gray[100],
  },
  downloadButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 42,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: colors.navy[600],
  },
  downloadDisabled: { opacity: 0.4 },
  downloadText: { color: "#FFFFFF", fontWeight: "700", fontSize: 13 },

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
  emptyTitle: { ...typography.h3, color: colors.navy[900], fontWeight: "700" },
  emptyText: {
    ...typography.bodySmall,
    color: colors.gray[500],
    textAlign: "center",
    marginTop: spacing.xs,
  },
});

export default CertificatesScreen;