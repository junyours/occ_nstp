// src/screens/student/ClassMaterialsScreen.tsx
import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  Share,
  FlatList,
  TextInput,
  Platform,
} from "react-native";
import { useQuery } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import * as IntentLauncher from "expo-intent-launcher";
import * as SecureStore from "expo-secure-store";
import { api } from "../../api/client";
import { colors, spacing, typography } from "../../styles";

interface Material {
  id: number;
  title: string;
  description: string;
  file_name: string;
  file_type: string;
  file_size: number;
  file_path: string;
  topic: string;
  created_by: number;
  created_at: string;
  creator?: { first_name: string; last_name: string };
}

interface ClassInfo {
  id: number;
  name: string;
  description: string;
  component_type: string;
}

type IconName = keyof typeof Ionicons.glyphMap;
interface FileVisual {
  icon: IconName;
  bg: string;
  fg: string;
}

const DOWNLOAD_DIR = `${FileSystem.documentDirectory}NSTP_Downloads/`;

// ============================================================
// VISUAL HELPERS
// ============================================================
const getFileVisual = (fileName: string): FileVisual => {
  const ext = fileName.split(".").pop()?.toLowerCase() || "";
  if (ext === "pdf") return { icon: "document-text", bg: colors.red[100], fg: colors.red[700] };
  if (["doc", "docx"].includes(ext)) return { icon: "document", bg: colors.primary[100], fg: colors.primary[700] };
  if (["ppt", "pptx"].includes(ext)) return { icon: "easel", bg: colors.gold[50], fg: colors.gold[700] };
  if (["xls", "xlsx", "csv"].includes(ext)) return { icon: "grid", bg: colors.green[100], fg: colors.green[700] };
  if (ext === "txt") return { icon: "document-text", bg: colors.gray[100], fg: colors.gray[600] };
  return { icon: "attach", bg: colors.gray[100], fg: colors.gray[600] };
};

const formatFileSize = (bytes: number) => {
  if (!bytes) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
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

const getMimeType = (fileName: string, serverMime?: string): string => {
  const ext = fileName.split(".").pop()?.toLowerCase() || "";
  const map: Record<string, string> = {
    pdf: "application/pdf",
    doc: "application/msword",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ppt: "application/vnd.ms-powerpoint",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    xls: "application/vnd.ms-excel",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    csv: "text/csv",
    txt: "text/plain",
  };
  return map[ext] || serverMime || "application/octet-stream";
};

// ============================================================
// FILE SYSTEM HELPERS
// ============================================================
const sanitizeFileName = (name: string): string =>
  name.replace(/[\\/:*?"<>|]/g, "_").replace(/\s+/g, "_").slice(0, 180);

const ensureDownloadDir = async () => {
  const info = await FileSystem.getInfoAsync(DOWNLOAD_DIR);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(DOWNLOAD_DIR, { intermediates: true });
  }
};

const getAuthToken = async (): Promise<string | null> => {
  try {
    let token = await SecureStore.getItemAsync("token");
    if (!token) token = await SecureStore.getItemAsync("nstp_token");
    return token;
  } catch {
    return null;
  }
};

const openFileAndroid = async (fileUri: string, mimeType: string) => {
  try {
    const contentUri = await FileSystem.getContentUriAsync(fileUri);
    await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
      data: contentUri,
      flags: 1,
      type: mimeType || "application/octet-stream",
    });
  } catch (error: any) {
    Alert.alert("Can't open file", error?.message || "No app available.");
  }
};

const openSavedFile = async (fileUri: string, serverMime?: string) => {
  const fileName = fileUri.split("/").pop() || "";
  const mime = getMimeType(fileName, serverMime);
  if (Platform.OS === "android") {
    const info = await FileSystem.getInfoAsync(fileUri);
    if (!info.exists) {
      Alert.alert("File missing", "The file was removed from your device.");
      return;
    }
    await openFileAndroid(fileUri, mime);
  } else {
    const canShare = await Sharing.isAvailableAsync();
    if (!canShare) {
      Alert.alert("Unsupported", "Opening files is not available.");
      return;
    }
    await Sharing.shareAsync(fileUri, { mimeType: mime, dialogTitle: "Open or save file", UTI: mime });
  }
};

const shareSavedFile = async (fileUri: string, serverMime?: string) => {
  try {
    const fileName = fileUri.split("/").pop() || "";
    const mime = getMimeType(fileName, serverMime);
    const canShare = await Sharing.isAvailableAsync();
    if (!canShare) {
      Alert.alert("Unsupported", "Sharing is not available.");
      return;
    }
    await Sharing.shareAsync(fileUri, { mimeType: mime, dialogTitle: "Share file" });
  } catch (error: any) {
    Alert.alert("Error", error?.message || "Failed to share file.");
  }
};

const clearCorruptFiles = async () => {
  try {
    await ensureDownloadDir();
    const files = await FileSystem.readDirectoryAsync(DOWNLOAD_DIR).catch(() => [] as string[]);
    for (const name of files) {
      const uri = `${DOWNLOAD_DIR}${name}`;
      const info = await FileSystem.getInfoAsync(uri);
      if (!info.exists || !info.size || info.size < 500) {
        await FileSystem.deleteAsync(uri, { idempotent: true });
      }
    }
  } catch {}
};

// ============================================================
// SCREEN
// ============================================================
const ClassMaterialsScreen: React.FC = ({ route, navigation }: any) => {
  const { classId } = route.params || {};
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [topicFilter, setTopicFilter] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<number>(0);

  useEffect(() => {
    clearCorruptFiles();
  }, []);

  const { data: classData, isLoading: classLoading } = useQuery<ClassInfo>({
    queryKey: ["student", "class", classId],
    queryFn: async () => {
      const response = await api.get(`/student/classes/${classId}`);
      return response.data.data;
    },
    enabled: !!classId,
  });

  const { data: materials, isLoading, refetch } = useQuery<Material[]>({
    queryKey: ["student", "materials", classId],
    queryFn: async () => {
      const response = await api.get(`/student/classes/${classId}/materials`);
      return response.data.data;
    },
    enabled: !!classId,
  });

  const handleRefresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };

  const handleDownload = async (material: Material) => {
    if (downloadingId !== null) return;
    setDownloadingId(material.id);
    setDownloadProgress(0);

    try {
      await ensureDownloadDir();
      const safeName = sanitizeFileName(material.file_name);
      const localUri = `${DOWNLOAD_DIR}${safeName}`;

      const existing = await FileSystem.getInfoAsync(localUri);
      if (existing.exists && existing.size && existing.size > 500) {
        setDownloadingId(null);
        Alert.alert(
          "Already downloaded",
          `${material.file_name} (${formatFileSize(existing.size)}) is already saved.`,
          [
            { text: "Close", style: "cancel" },
            { text: "Open", onPress: () => openSavedFile(localUri, material.file_type) },
          ],
        );
        return;
      }

      const token = await getAuthToken();
      if (!token) throw new Error("You are not signed in. Please log in again.");

      const API_URL = process.env.EXPO_PUBLIC_API_URL;
      if (!API_URL) throw new Error("API URL is not configured.");

      // ✅ Correct URL for the student download route
      const downloadUrl = `${API_URL}/student/materials/${material.id}/download`;
      console.log("🔍 Download URL:", downloadUrl);

      const resumable = FileSystem.createDownloadResumable(
        downloadUrl,
        localUri,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: "application/octet-stream",
          },
        },
        (progress) => {
          const total = progress.totalBytesExpectedToWrite;
          if (total > 0) setDownloadProgress((progress.totalBytesWritten / total) * 100);
        },
      );

      const result = await resumable.downloadAsync();
      if (!result || !result.uri) throw new Error("Download returned no file.");

      const info = await FileSystem.getInfoAsync(result.uri);
      if (!info.exists || !info.size) throw new Error("Downloaded file is empty.");

      const info2 = await FileSystem.getInfoAsync(result.uri);
console.log("🔍 File info:", info2);

const preview = await FileSystem.readAsStringAsync(result.uri, {
  encoding: FileSystem.EncodingType.UTF8,
  length: 500,
  position: 0,
}).catch((e) => {
  console.log("🔍 Could not read as UTF8:", e?.message);
  return "(binary — could not read as UTF8)";
});

console.log("🔍 ============================================");
console.log("🔍 URL:", downloadUrl);
console.log("🔍 File size:", info2.exists ? info2.size : "N/A");
console.log("🔍 First 500 chars:");
console.log(preview);
console.log("🔍 ============================================");

// Check the raw status via fetch
try {
  const rawRes = await fetch(downloadUrl, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/octet-stream",
    },
  });
  console.log("🔍 HTTP status:", rawRes.status);
  console.log("🔍 Content-Type:", rawRes.headers.get("Content-Type"));
  console.log("🔍 Content-Length:", rawRes.headers.get("Content-Length"));
  console.log("🔍 Content-Disposition:", rawRes.headers.get("Content-Disposition"));
  const rawBody = await rawRes.text();
  console.log("🔍 Raw body (first 500):", rawBody.substring(0, 500));
} catch (e: any) {
  console.log("🔍 fetch failed:", e?.message);
}

      const trimmed = preview.trimStart();
      const looksLikeError =
        trimmed.startsWith("<!DOCTYPE") ||
        trimmed.startsWith("<html") ||
        trimmed.startsWith('{"message"') ||
        trimmed.startsWith('{"success":false');

      if (looksLikeError) {
        await FileSystem.deleteAsync(result.uri, { idempotent: true });
        throw new Error("The server returned an error page instead of a file.");
      }

      setDownloadingId(null);
      setDownloadProgress(100);

      Alert.alert(
        "Download complete",
        `${material.file_name} (${formatFileSize(info.size)})\n\nSaved to:\nNSTP_Downloads/${safeName}`,
        [
          { text: "OK", style: "cancel" },
          { text: "Share", onPress: () => shareSavedFile(result.uri!, material.file_type) },
          { text: "Open", onPress: () => openSavedFile(result.uri!, material.file_type) },
        ],
      );
    } catch (error: any) {
      console.error("Download error:", error);
      setDownloadingId(null);
      setDownloadProgress(0);
      Alert.alert("Download failed", error?.message || "Please try again.");
    }
  };

  const handleShare = async (material: Material) => {
    try {
      await Share.share({
        title: material.title,
        message: `${material.title}\n\n${material.description || ""}\n\nFile: ${material.file_name}`,
      });
    } catch {
      Alert.alert("Error", "Failed to share");
    }
  };

  const topics = Array.from(new Set((materials || []).map((m) => m.topic).filter(Boolean)));

  const filteredMaterials = materials?.filter((material) => {
    if (topicFilter && material.topic !== topicFilter) return false;
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (
      material.title.toLowerCase().includes(q) ||
      material.description?.toLowerCase().includes(q) ||
      material.topic?.toLowerCase().includes(q) ||
      material.file_name.toLowerCase().includes(q)
    );
  });

  if (isLoading || classLoading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.navy[600]} />
        <Text style={styles.loadingText}>Loading materials…</Text>
      </View>
    );
  }

  const total = materials?.length || 0;
  const showing = filteredMaterials?.length || 0;
  const isFiltering = !!searchQuery || !!topicFilter;

  const listHeader = (
    <View>
      <View style={styles.overscroll} pointerEvents="none" />
      <View style={styles.header}>
        <Text style={styles.title}>Learning materials</Text>
        {classData && (
          <Text style={styles.subtitle} numberOfLines={1}>
            {classData.name}
            {classData.component_type ? `  ·  ${classData.component_type.toUpperCase()}` : ""}
          </Text>
        )}
        <View style={styles.countChip}>
          <Ionicons name="folder-open-outline" size={14} color={colors.gold[200]} />
          <Text style={styles.countChipText}>{total} {total === 1 ? "file" : "files"}</Text>
        </View>
      </View>

      <View style={styles.searchCard}>
        <Ionicons name="search" size={18} color={colors.gray[400]} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search by title, topic or file name"
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholderTextColor={colors.gray[400]}
          autoCorrect={false}
          returnKeyType="search"
        />
        {searchQuery.length > 0 && (
          <TouchableOpacity onPress={() => setSearchQuery("")} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Ionicons name="close-circle" size={20} color={colors.gray[400]} />
          </TouchableOpacity>
        )}
      </View>

      {topics.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.topicRow}
          keyboardShouldPersistTaps="handled"
        >
          <TopicChip label="All topics" active={topicFilter === null} onPress={() => setTopicFilter(null)} />
          {topics.map((t) => (
            <TopicChip
              key={t}
              label={t}
              active={topicFilter === t}
              onPress={() => setTopicFilter(topicFilter === t ? null : t)}
            />
          ))}
        </ScrollView>
      )}

      {isFiltering && total > 0 && (
        <Text style={styles.resultText}>
          Showing {showing} of {total}
        </Text>
      )}
    </View>
  );

  return (
    <FlatList
      style={styles.container}
      data={filteredMaterials}
      keyExtractor={(item) => item.id.toString()}
      contentContainerStyle={styles.listContent}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={handleRefresh}
          tintColor="#FFFFFF"
          colors={[colors.navy[600]]}
        />
      }
      ListHeaderComponent={listHeader}
      ListEmptyComponent={
        <View style={styles.emptyState}>
          <View style={styles.emptyIconWrap}>
            <Ionicons
              name={isFiltering ? "search-outline" : "folder-open-outline"}
              size={34}
              color={colors.gold[700]}
            />
          </View>
          <Text style={styles.emptyTitle}>
            {isFiltering ? "No matching materials" : "No materials yet"}
          </Text>
          <Text style={styles.emptyText}>
            {isFiltering ? "Try a different search or topic." : "Files your instructor uploads will show up here."}
          </Text>
          {isFiltering && (
            <TouchableOpacity
              onPress={() => {
                setSearchQuery("");
                setTopicFilter(null);
              }}
            >
              <Text style={styles.linkText}>Clear filters</Text>
            </TouchableOpacity>
          )}
        </View>
      }
      renderItem={({ item }) => {
        const visual = getFileVisual(item.file_name);
        const isDownloading = downloadingId === item.id;
        const anyDownloading = downloadingId !== null;

        return (
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <View style={[styles.fileIconWrap, { backgroundColor: visual.bg }]}>
                <Ionicons name={visual.icon} size={24} color={visual.fg} />
              </View>
              <View style={styles.cardInfo}>
                <Text style={styles.cardTitle} numberOfLines={2}>{item.title}</Text>
                <Text style={styles.cardMeta} numberOfLines={1}>
                  {item.file_name} · {formatFileSize(item.file_size)}
                </Text>
              </View>
            </View>

            {(!!item.topic || !!item.description) && (
              <View style={styles.cardBody}>
                {!!item.topic && (
                  <View style={styles.topicBadge}>
                    <Ionicons name="pricetag-outline" size={11} color={colors.primary[700]} />
                    <Text style={styles.topicText}>{item.topic}</Text>
                  </View>
                )}
                {!!item.description && (
                  <Text style={styles.cardDescription} numberOfLines={2}>{item.description}</Text>
                )}
              </View>
            )}

            <View style={styles.cardFooter}>
              <Text style={styles.cardDate} numberOfLines={2}>
                {getTimeAgo(item.created_at)}
                {item.creator ? ` · ${item.creator.first_name} ${item.creator.last_name}` : ""}
              </Text>

              <View style={styles.cardActions}>
                <TouchableOpacity
                  style={styles.shareButton}
                  onPress={() => handleShare(item)}
                  activeOpacity={0.8}
                >
                  <Ionicons name="share-outline" size={19} color={colors.navy[600]} />
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.downloadButton, anyDownloading && !isDownloading && styles.downloadDisabled]}
                  onPress={() => handleDownload(item)}
                  disabled={anyDownloading}
                  activeOpacity={0.85}
                >
                  {isDownloading ? (
                    <>
                      <ActivityIndicator size="small" color="#FFFFFF" />
                      <Text style={styles.downloadText}>
                        {downloadProgress > 0 ? `${Math.round(downloadProgress)}%` : "Starting…"}
                      </Text>
                    </>
                  ) : (
                    <>
                      <Ionicons name="download-outline" size={18} color="#FFFFFF" />
                      <Text style={styles.downloadText}>Download</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </View>

            {isDownloading && downloadProgress > 0 && (
              <View style={styles.progressTrack}>
                <View
                  style={[styles.progressFill, { width: `${Math.min(downloadProgress, 100)}%` }]}
                />
              </View>
            )}
          </View>
        );
      }}
    />
  );
};

const TopicChip: React.FC<{ label: string; active: boolean; onPress: () => void }> = ({
  label,
  active,
  onPress,
}) => (
  <TouchableOpacity
    style={[styles.topicChip, active && styles.topicChipActive]}
    onPress={onPress}
    activeOpacity={0.8}
  >
    <Text style={[styles.topicChipText, active && styles.topicChipTextActive]}>{label}</Text>
  </TouchableOpacity>
);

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
  centered: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: colors.gray[50] },
  loadingText: { ...typography.body, color: colors.gray[500], marginTop: spacing.md },

  header: {
    backgroundColor: colors.navy[900],
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: 56,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
  title: { ...typography.h2, color: "#FFFFFF", fontSize: 26, fontWeight: "700" },
  subtitle: { ...typography.body, color: colors.gold[200], fontSize: 14, marginTop: 4 },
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
  countChipText: { ...typography.caption, color: "#FFFFFF", fontWeight: "600", fontSize: 12 },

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
  searchInput: { flex: 1, ...typography.body, color: colors.navy[900], fontSize: 15, minHeight: 52 },

  topicRow: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.sm },
  topicChip: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: colors.gray[200],
  },
  topicChipActive: { backgroundColor: colors.navy[600], borderColor: colors.navy[600] },
  topicChipText: { ...typography.bodySmall, color: colors.gray[600], fontWeight: "600", fontSize: 13 },
  topicChipTextActive: { color: "#FFFFFF" },
  resultText: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
    paddingHorizontal: spacing.lg,
    marginTop: spacing.sm,
  },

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
  cardHeader: { flexDirection: "row", alignItems: "center" },
  fileIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    marginRight: spacing.md,
  },
  cardInfo: { flex: 1 },
  cardTitle: { ...typography.body, color: colors.navy[900], fontWeight: "700" },
  cardMeta: { ...typography.caption, color: colors.gray[500], fontSize: 12, marginTop: 2 },
  cardBody: { marginTop: spacing.sm + 2 },
  topicBadge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 4,
    backgroundColor: colors.primary[100],
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    marginBottom: 6,
  },
  topicText: { ...typography.caption, color: colors.primary[700], fontSize: 11, fontWeight: "600" },
  cardDescription: { ...typography.bodySmall, color: colors.gray[600], lineHeight: 19 },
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
  cardDate: { ...typography.caption, color: colors.gray[500], fontSize: 12, flex: 1 },
  cardActions: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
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
    minWidth: 110,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: colors.navy[600],
  },
  downloadDisabled: { opacity: 0.4 },
  downloadText: { color: "#FFFFFF", fontWeight: "700", fontSize: 13 },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.gray[100],
    overflow: "hidden",
    marginTop: spacing.sm,
  },
  progressFill: { height: "100%", backgroundColor: colors.gold[500], borderRadius: 2 },

  emptyState: { alignItems: "center", paddingVertical: spacing.xl, paddingHorizontal: spacing.xl },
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
  emptyText: { ...typography.bodySmall, color: colors.gray[500], textAlign: "center", marginTop: spacing.xs },
  linkText: {
    ...typography.bodySmall,
    color: colors.primary[500],
    fontWeight: "600",
    marginTop: spacing.sm,
  },
});

export default ClassMaterialsScreen;