import {certificateVerificationUrl,downloadCertificateFile} from '../../utils/certificateFiles';
// src/screens/student/CertificateDetailScreen.tsx
import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Share,
  Alert,
  Image,
  ActivityIndicator,
  Linking,
  Platform,
} from "react-native";
import { useQuery } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { api } from "../../api/client";
import { colors, spacing, typography } from "../../styles";

interface CertificateDetail {
  id: number;
  certificate_number: string;
  certificate_type: string;
  description: string;
  status: string;
  issued_at: string;
  file_path: string;
  qr_code_path: string;
  student: {
    student_id: string;
    user: {
      first_name: string;
      last_name: string;
    };
  };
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
      return "Completion certificate";
    case "participation":
      return "Participation certificate";
    case "training":
      return "Training certificate";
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

const CertificateDetailScreen: React.FC = ({ route, navigation }: any) => {
  const { id } = route.params;
  const [downloading, setDownloading] = useState(false);

  const {
    data: certificate,
    isLoading,
    refetch,
  } = useQuery<CertificateDetail>({
    queryKey: ["student", "certificate", id],
    queryFn: async () => {
      const response = await api.get(`/student/certificates/${id}`);
      return response.data.data;
    },
  });

  const handleDownload = async () => {
    if (!certificate || downloading) return;

    setDownloading(true);
    try {
      await downloadCertificateFile(certificate.id, certificate.certificate_number);
      Alert.alert("Certificate saved", "Your PDF is saved on this phone. You can use the share menu to save a copy elsewhere.");
    } catch (error: any) {
      Alert.alert("Download failed", error?.message || "We couldn't download this certificate. Please try again.");
    } finally { setDownloading(false); }
  };

  const handleShare = async () => {
    if (!certificate) return;

    try {
      const url = certificateVerificationUrl(certificate.certificate_number);
      await Share.share({
        message: `Verify my NSTP Certificate: ${url}\n\nCertificate Number: ${certificate.certificate_number}`,
        title: "NSTP Certificate Verification",
      });
    } catch (error) {
      Alert.alert("Error", "Failed to share certificate");
    }
  };

  const handleVerify = async () => {
    if (!certificate) return;
    try { await Linking.openURL(certificateVerificationUrl(certificate.certificate_number)); }
    catch { Alert.alert("Could not open verification", "Check your internet connection and try again."); }
  };

  /* ---------------- Loading ---------------- */
  if (isLoading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.navy[600]} />
        <Text style={styles.loadingText}>Loading certificate…</Text>
      </View>
    );
  }

  /* ---------------- Not found ---------------- */
  if (!certificate) {
    return (
      <View style={styles.centered}>
        <View style={styles.stateIconWrap}>
          <Ionicons name="document-outline" size={36} color={colors.gray[400]} />
        </View>
        <Text style={styles.stateTitle}>Certificate not found</Text>
        <Text style={styles.stateText}>
          It may have been removed or isn't available right now.
        </Text>
        <TouchableOpacity
          style={styles.retryButton}
          onPress={() => refetch()}
          activeOpacity={0.85}
          accessibilityRole="button"
        >
          <Ionicons name="refresh" size={18} color="#FFFFFF" />
          <Text style={styles.retryText}>Try again</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
        >
          <Text style={styles.backText}>Go back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const statusColor = getStatusColor(certificate.status);
  const fullName = `${certificate.student.user.first_name} ${certificate.student.user.last_name}`;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.overscroll} pointerEvents="none" />

      {/* ---------------- Header ---------------- */}
      <View style={styles.header}>
        <View style={styles.typeRing}>
          <Ionicons
            name={getTypeIcon(certificate.certificate_type)}
            size={30}
            color={colors.navy[900]}
          />
        </View>
        <Text style={styles.headerTitle}>
          {getTypeLabel(certificate.certificate_type)}
        </Text>
        <View style={styles.headerStatus}>
          <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
          <Text style={styles.headerStatusText}>
            {certificate.status.charAt(0).toUpperCase() + certificate.status.slice(1)}
          </Text>
        </View>
      </View>

      {/* ---------------- Certificate card ---------------- */}
      <View style={styles.certCard}>
        <Text style={styles.issuedLabel}>Issued to</Text>
        <Text style={styles.recipientName}>{fullName}</Text>
        <Text style={styles.recipientId}>Student ID: {certificate.student.student_id}</Text>

        {!!certificate.description && (
          <Text style={styles.description}>{certificate.description}</Text>
        )}

        <View style={styles.metaRow}>
          <View style={styles.metaItem}>
            <Text style={styles.metaLabel}>Certificate no.</Text>
            <Text style={styles.metaMono} selectable>
              {certificate.certificate_number}
            </Text>
          </View>
          <View style={styles.metaDivider} />
          <View style={styles.metaItem}>
            <Text style={styles.metaLabel}>Issued on</Text>
            <Text style={styles.metaValue}>
              {new Date(certificate.issued_at).toLocaleDateString("en-US", {
                month: "long",
                day: "numeric",
                year: "numeric",
              })}
            </Text>
          </View>
        </View>

        {!!certificate.qr_code_path && (
          <View style={styles.qrSection}>
            <View style={styles.qrFrame}>
              <Image
                source={{
                  uri: `${process.env.EXPO_PUBLIC_API_URL}/storage/${certificate.qr_code_path}`,
                }}
                style={styles.qrImage}
                resizeMode="contain"
                accessibilityLabel="Verification QR code"
              />
            </View>
            <Text style={styles.qrHint}>Scan to verify this certificate</Text>
          </View>
        )}
      </View>

      {/* ---------------- Actions ---------------- */}
      <View style={styles.actions}>
        <TouchableOpacity
          style={[styles.primaryAction, downloading && styles.actionBusy]}
          onPress={handleDownload}
          disabled={downloading}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityState={{ busy: downloading }}
        >
          {downloading ? (
            <>
              <ActivityIndicator size="small" color="#FFFFFF" />
              <Text style={styles.primaryActionText}>Saving…</Text>
            </>
          ) : (
            <>
              <Ionicons name="download-outline" size={20} color="#FFFFFF" />
              <Text style={styles.primaryActionText}>Download PDF</Text>
            </>
          )}
        </TouchableOpacity>

        <View style={styles.secondaryRow}>
          <TouchableOpacity
            style={styles.secondaryAction}
            onPress={handleShare}
            activeOpacity={0.85}
            accessibilityRole="button"
          >
            <Ionicons name="share-outline" size={20} color={colors.navy[600]} />
            <Text style={styles.secondaryActionText}>Share link</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.secondaryAction}
            onPress={handleVerify}
            activeOpacity={0.85}
            accessibilityRole="button"
          >
            <Ionicons name="shield-checkmark-outline" size={20} color={colors.navy[600]} />
            <Text style={styles.secondaryActionText}>Verify</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* ---------------- Info ---------------- */}
      <View style={styles.infoCard}>
        <Ionicons name="information-circle" size={20} color={colors.gold[700]} />
        <Text style={styles.infoText}>
          Anyone can check this certificate by scanning the QR code or entering
          the certificate number in the verification portal.
        </Text>
      </View>
    </ScrollView>
  );
};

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
  stateTitle: { ...typography.h3, color: colors.navy[900], fontWeight: "700" },
  stateText: {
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
  retryText: { color: "#FFFFFF", fontWeight: "700", fontSize: 15 },
  backButton: {
    paddingHorizontal: spacing.lg,
    paddingVertical: 14,
    borderRadius: 14,
    marginTop: spacing.sm,
    backgroundColor: colors.gray[100],
  },
  backText: { color: colors.gray[700], fontWeight: "600", fontSize: 15 },

  /* Header */
  header: {
    backgroundColor: colors.navy[900],
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: 72,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
  typeRing: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.gold[50],
    borderWidth: 3,
    borderColor: colors.gold[200],
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.md,
  },
  headerTitle: {
    ...typography.h2,
    color: "#FFFFFF",
    fontSize: 22,
    fontWeight: "700",
    textAlign: "center",
  },
  headerStatus: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: spacing.sm,
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.1)",
  },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  headerStatusText: {
    ...typography.caption,
    color: "#FFFFFF",
    fontWeight: "600",
    fontSize: 12,
  },

  /* Certificate card */
  certCard: {
    marginTop: -48,
    marginHorizontal: spacing.lg,
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: colors.gold[200],
    padding: spacing.lg,
    alignItems: "center",
    shadowColor: colors.navy[900],
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.12,
    shadowRadius: 24,
    elevation: 8,
  },
  issuedLabel: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
  },
  recipientName: {
    ...typography.h2,
    color: colors.navy[900],
    fontSize: 24,
    fontWeight: "800",
    textAlign: "center",
    marginTop: 4,
  },
  recipientId: {
    ...typography.bodySmall,
    color: colors.gray[500],
    marginTop: 4,
  },
  description: {
    ...typography.body,
    color: colors.gray[600],
    fontSize: 14,
    lineHeight: 21,
    textAlign: "center",
    marginTop: spacing.md,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "stretch",
    marginTop: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.gray[100],
  },
  metaItem: { flex: 1, alignItems: "center", paddingHorizontal: spacing.xs },
  metaLabel: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
  },
  metaMono: {
    ...typography.bodySmall,
    color: colors.navy[900],
    fontFamily: MONO,
    fontWeight: "700",
    fontSize: 13,
    letterSpacing: 0.5,
    marginTop: 4,
    textAlign: "center",
  },
  metaValue: {
    ...typography.bodySmall,
    color: colors.navy[900],
    fontWeight: "700",
    fontSize: 13,
    marginTop: 4,
    textAlign: "center",
  },
  metaDivider: { width: 1, height: 36, backgroundColor: colors.gray[200] },

  qrSection: {
    alignItems: "center",
    alignSelf: "stretch",
    marginTop: spacing.lg,
    paddingTop: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.gray[100],
  },
  qrFrame: {
    padding: spacing.sm,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colors.gold[200],
    backgroundColor: "#FFFFFF",
  },
  qrImage: { width: 160, height: 160 },
  qrHint: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
    marginTop: spacing.sm,
  },

  /* Actions */
  actions: { marginHorizontal: spacing.lg, marginTop: spacing.lg, gap: spacing.sm },
  primaryAction: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    minHeight: 54,
    borderRadius: 14,
    backgroundColor: colors.navy[600],
    shadowColor: colors.navy[600],
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 5,
  },
  actionBusy: { opacity: 0.7 },
  primaryActionText: { color: "#FFFFFF", fontWeight: "700", fontSize: 16 },
  secondaryRow: { flexDirection: "row", gap: spacing.sm },
  secondaryAction: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    minHeight: 50,
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    borderWidth: 1.5,
    borderColor: colors.navy[600],
  },
  secondaryActionText: {
    color: colors.navy[600],
    fontWeight: "700",
    fontSize: 15,
  },

  /* Info */
  infoCard: {
    flexDirection: "row",
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
    backgroundColor: colors.gold[50],
    borderWidth: 1,
    borderColor: colors.gold[200],
    borderRadius: 16,
    padding: spacing.md,
  },
  infoText: {
    ...typography.caption,
    color: colors.gray[600],
    fontSize: 12,
    lineHeight: 18,
    flex: 1,
  },
});

export default CertificateDetailScreen;