// src/screens/faculty/MaterialsScreen.tsx
import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Alert,
  Modal,
  TextInput,
  ActivityIndicator,
  Share,
  FlatList,
  Platform,
  StatusBar,
} from "react-native";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../../api/client";
import { colors, spacing, typography } from "../../styles";

// ============================================================
// ALLOWED UPLOAD TYPES — keep in sync with backend
// ============================================================
const ALLOWED_MIME_TYPES = [
  // PDF
  "application/pdf",
  // Word
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  // PowerPoint
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  // CSV / plain text
  "text/csv",
  "text/comma-separated-values",
  "application/csv",
  "text/plain",
];

const ALLOWED_EXTENSIONS = ["pdf", "doc", "docx", "ppt", "pptx", "csv", "txt"];

const isAllowedFile = (name: string, mime?: string | null): boolean => {
  const ext = (name.split(".").pop() || "").toLowerCase();
  if (ALLOWED_EXTENSIONS.includes(ext)) return true;
  if (mime && ALLOWED_MIME_TYPES.includes(mime)) return true;
  return false;
};

// ============================================================
// TYPES
// ============================================================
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
  creator?: {
    first_name: string;
    last_name: string;
  };
}

interface ClassInfo {
  id: number;
  name: string;
  description: string;
  component_type: string;
}

interface SelectedFile {
  id: string;
  uri: string;
  name: string;
  size: number;
  mimeType?: string;
  title: string;
  description: string;
  uploadStatus: "pending" | "uploading" | "success" | "error";
  errorMessage?: string;
}

type IconName = keyof typeof Ionicons.glyphMap;

interface FileVisual {
  icon: IconName;
  bg: string;
  fg: string;
}

const getFileVisual = (fileName: string): FileVisual => {
  const ext = fileName.split(".").pop()?.toLowerCase() || "";
  if (ext === "pdf")
    return { icon: "document-text", bg: colors.red[100], fg: colors.red[700] };
  if (["doc", "docx"].includes(ext))
    return { icon: "document", bg: colors.primary[100], fg: colors.primary[700] };
  if (["ppt", "pptx"].includes(ext))
    return { icon: "easel", bg: colors.gold[50], fg: colors.gold[700] };
  if (["xls", "xlsx", "csv"].includes(ext))
    return { icon: "grid", bg: colors.green[100], fg: colors.green[700] };
  if (["jpg", "jpeg", "png", "gif", "webp"].includes(ext))
    return { icon: "image", bg: colors.primary[100], fg: colors.primary[700] };
  if (["zip", "rar", "7z"].includes(ext))
    return { icon: "archive", bg: colors.gray[100], fg: colors.gray[600] };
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

// ============================================================
// SCREEN
// ============================================================
const DOWNLOAD_MIME_BY_EXT: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  csv: "text/csv",
  txt: "text/plain",
};

// Remembers the folder the user picked on Android for the rest of the session
let savedAndroidDownloadDir: string | null = null;

const blobToBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result as string;
      resolve(result?.split(",")[1] ?? "");
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

const MaterialsScreen: React.FC = ({ route, navigation }: any) => {
  const { classId } = route.params;
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedMaterial, setSelectedMaterial] = useState<Material | null>(null);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState<Material | null>(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editForm, setEditForm] = useState({ title: "", description: "", topic: "" });

  // Bulk upload
  const [showBulkUploadModal, setShowBulkUploadModal] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<SelectedFile[]>([]);
  const [bulkTopic, setBulkTopic] = useState("");
  const [bulkDescription, setBulkDescription] = useState("");
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isUploading, setIsUploading] = useState(false);

  const { data: classData, isLoading: classLoading } = useQuery<ClassInfo>({
    queryKey: ["faculty", "class", classId],
    queryFn: async () => {
      const response = await api.get(`/faculty/class/${classId}`);
      return response.data.data;
    },
  });

  const { data: materials, isLoading, refetch } = useQuery<Material[]>({
    queryKey: ["faculty", "materials", classId],
    queryFn: async () => {
      const response = await api.get(`/faculty/classes/${classId}/materials`);
      return response.data.data;
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await api.delete(`/faculty/materials/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["faculty", "materials", classId] });
      Alert.alert("Success", "Material deleted successfully");
    },
    onError: (error: any) => {
      Alert.alert("Error", error.response?.data?.message || "Failed to delete material");
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: number; data: any }) => {
      const response = await api.put(`/faculty/materials/${id}`, data);
      return response.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["faculty", "materials", classId] });
      setShowEditModal(false);
      setEditingMaterial(null);
      setEditForm({ title: "", description: "", topic: "" });
      Alert.alert("Success", "Material updated successfully");
    },
    onError: (error: any) => {
      Alert.alert("Error", error.response?.data?.message || "Failed to update material");
    },
  });

  const bulkUploadMutation = useMutation({
    mutationFn: async (formData: FormData) => {
      const response = await api.post(
        `/faculty/classes/${classId}/materials/bulk`,
        formData,
        {
          headers: { "Content-Type": "multipart/form-data" },
          onUploadProgress: (progressEvent: any) => {
            if (progressEvent.total) {
              setUploadProgress((progressEvent.loaded / progressEvent.total) * 100);
            }
          },
        },
      );
      return response.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["faculty", "materials", classId] });
      setShowBulkUploadModal(false);
      setSelectedFiles([]);
      setBulkTopic("");
      setBulkDescription("");
      setUploadProgress(0);
      setIsUploading(false);
      Alert.alert("Success", "All materials uploaded successfully!");
    },
    onError: (error: any) => {
      setIsUploading(false);
      Alert.alert("Error", error.response?.data?.message || "Failed to upload materials");
    },
  });

  const handleRefresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };

  const handleDelete = (material: Material) => {
    Alert.alert(
      "Delete Material",
      `Are you sure you want to delete "${material.title}"?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          onPress: () => deleteMutation.mutate(material.id),
          style: "destructive",
        },
      ],
    );
  };

  const handleEdit = (material: Material) => {
    setEditingMaterial(material);
    setEditForm({
      title: material.title,
      description: material.description || "",
      topic: material.topic || "",
    });
    setShowEditModal(true);
  };

  const handleUpdate = () => {
    if (!editForm.title.trim()) {
      Alert.alert("Error", "Please enter a title");
      return;
    }
    updateMutation.mutate({
      id: editingMaterial!.id,
      data: {
        title: editForm.title.trim(),
        description: editForm.description.trim(),
        topic: editForm.topic.trim(),
      },
    });
  };

  const handleDownload = async (material: Material) => {
    try {
      const response = await api.get(`/faculty/materials/${material.id}/download`, {
        responseType: "blob",
      });
      const base64 = await blobToBase64(response.data as Blob);
      if (!base64) throw new Error("Empty file");

      const dot = material.file_name.lastIndexOf(".");
      const ext = dot >= 0 ? material.file_name.slice(dot + 1).toLowerCase() : "";
      const baseName = dot >= 0 ? material.file_name.slice(0, dot) : material.file_name;
      const mime = DOWNLOAD_MIME_BY_EXT[ext] || "application/octet-stream";

      // ANDROID: save straight into a folder the user chooses (real download)
      if (Platform.OS === "android") {
        const SAF = FileSystem.StorageAccessFramework;

        for (let attempt = 0; attempt < 2; attempt++) {
          if (!savedAndroidDownloadDir) {
            const perm = await SAF.requestDirectoryPermissionsAsync();
            if (!perm.granted) {
              Alert.alert(
                "Download cancelled",
                "Choose a folder (for example Documents) to save the file.",
              );
              return;
            }
            savedAndroidDownloadDir = perm.directoryUri;
          }

          try {
            const fileUri = await SAF.createFileAsync(savedAndroidDownloadDir, baseName, mime);
            await FileSystem.writeAsStringAsync(fileUri, base64, {
              encoding: FileSystem.EncodingType.Base64,
            });
            Alert.alert("Downloaded", `"${material.file_name}" was saved to the folder you selected.`);
            return;
          } catch (err) {
            // Folder permission may be stale; ask again once
            savedAndroidDownloadDir = null;
            if (attempt === 1) throw err;
          }
        }
        return;
      }

      // iOS has no public Downloads folder: use the share sheet's "Save to Files"
      const fileUri = FileSystem.documentDirectory + material.file_name;
      await FileSystem.writeAsStringAsync(fileUri, base64, {
        encoding: FileSystem.EncodingType.Base64,
      });
      await Sharing.shareAsync(fileUri, { mimeType: mime, dialogTitle: material.file_name });
    } catch {
      Alert.alert("Download failed", "We couldn't download this file. Try again.");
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

  const handleViewDetail = (material: Material) => {
    setSelectedMaterial(material);
    setShowDetailModal(true);
  };

  // ------------------------------------------------------------
  // BULK UPLOAD — file picker with type restrictions
  // ------------------------------------------------------------
  const handlePickFiles = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        // ✅ Limit to the allowed types
        type: ALLOWED_MIME_TYPES,
        copyToCacheDirectory: true,
        multiple: true,
      });

      if (result.assets && result.assets.length > 0) {
        // Filter out anything the OS let through that we don't want
        const rejected: string[] = [];
        const accepted: SelectedFile[] = [];

        result.assets.forEach((asset, index) => {
          const mime = asset.mimeType || "";
          const name = asset.name || "file";

          if (!isAllowedFile(name, mime)) {
            rejected.push(name);
            return;
          }

          accepted.push({
            id: `file-${Date.now()}-${index}`,
            uri: asset.uri,
            name,
            size: asset.size || 0,
            mimeType: mime || "application/octet-stream",
            title: name.replace(/\.[^/.]+$/, ""),
            description: "",
            uploadStatus: "pending",
          });
        });

        if (rejected.length > 0) {
          Alert.alert(
            "Some files were skipped",
            `These files are not allowed:\n\n${rejected.slice(0, 5).join("\n")}${
              rejected.length > 5 ? `\n…and ${rejected.length - 5} more` : ""
            }\n\nAllowed types: PDF, DOC, DOCX, PPT, PPTX, CSV, TXT.`,
          );
        }

        setSelectedFiles((prev) => [...prev, ...accepted]);
      }
    } catch (error) {
      console.error("Error picking files:", error);
      Alert.alert("Error", "Failed to pick files");
    }
  };

  const removeFile = (id: string) => {
    setSelectedFiles((prev) => prev.filter((file) => file.id !== id));
  };

  const updateFileField = (id: string, field: keyof SelectedFile, value: any) => {
    setSelectedFiles((prev) =>
      prev.map((file) => (file.id === id ? { ...file, [field]: value } : file)),
    );
  };

  const handleBulkUpload = async () => {
    if (selectedFiles.length === 0) {
      Alert.alert("Error", "Please select at least one file");
      return;
    }

    const invalidFiles = selectedFiles.filter((file) => !file.title.trim());
    if (invalidFiles.length > 0) {
      Alert.alert("Error", `Please enter titles for ${invalidFiles.length} file(s)`);
      return;
    }

    setIsUploading(true);
    setUploadProgress(0);

    try {
      const formData = new FormData();

      if (bulkTopic.trim()) formData.append("topic", bulkTopic.trim());
      if (bulkDescription.trim()) formData.append("description", bulkDescription.trim());

      selectedFiles.forEach((file, index) => {
        const fileInfo = {
          uri: file.uri,
          name: file.name,
          type: file.mimeType || "application/octet-stream",
        };
        formData.append(`files[${index}]`, fileInfo as any);
        formData.append(`metadata[${index}][title]`, file.title.trim());
        formData.append(
          `metadata[${index}][description]`,
          file.description.trim() || "",
        );
      });

      await bulkUploadMutation.mutateAsync(formData);
    } catch (error) {
      console.error("Bulk upload error:", error);
    } finally {
      setIsUploading(false);
    }
  };

  const filteredMaterials = materials?.filter((material) => {
    if (!searchQuery) return true;
    const query = searchQuery.toLowerCase();
    return (
      material.title.toLowerCase().includes(query) ||
      material.description?.toLowerCase().includes(query) ||
      material.topic?.toLowerCase().includes(query) ||
      material.file_name.toLowerCase().includes(query)
    );
  });

  const renderFileItem = ({ item }: { item: SelectedFile }) => (
    <View style={styles.bulkFileItem}>
      <View style={styles.bulkFileHeader}>
        <View style={styles.bulkFileInfo}>
          <View style={styles.bulkFileIcon}>
            <Ionicons
              name={getFileVisual(item.name).icon}
              size={22}
              color={getFileVisual(item.name).fg}
            />
          </View>
          <View style={styles.bulkFileDetails}>
            <TextInput
              style={styles.bulkFileTitleInput}
              placeholder="Enter title"
              placeholderTextColor={colors.gray[400]}
              value={item.title}
              onChangeText={(text) => updateFileField(item.id, "title", text)}
            />
            <Text style={styles.bulkFileName} numberOfLines={1}>
              {item.name}
            </Text>
            <Text style={styles.bulkFileSize}>{formatFileSize(item.size)}</Text>
          </View>
        </View>
        <TouchableOpacity
          style={styles.bulkRemoveButton}
          onPress={() => removeFile(item.id)}
        >
          <Ionicons name="close-circle" size={22} color={colors.gray[400]} />
        </TouchableOpacity>
      </View>
      <TextInput
        style={styles.bulkFileDescriptionInput}
        placeholder="Add description (optional)"
        placeholderTextColor={colors.gray[400]}
        value={item.description}
        onChangeText={(text) => updateFileField(item.id, "description", text)}
        multiline
        textAlignVertical="top"
      />
    </View>
  );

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
  const withTopics = materials?.filter((m) => m.topic).length || 0;

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />
      <ScrollView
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
        <View style={styles.overscroll} pointerEvents="none" />

        <View style={styles.header}>
          <View style={styles.headerRow}>
            <View style={styles.headerText}>
              <Text style={styles.title}>Learning materials</Text>
              {classData && (
                <Text style={styles.subtitle} numberOfLines={1}>
                  {classData.name}
                  {classData.component_type
                    ? `  ·  ${classData.component_type.toUpperCase()}`
                    : ""}
                </Text>
              )}
            </View>
            <TouchableOpacity
              style={styles.bulkButton}
              onPress={() => setShowBulkUploadModal(true)}
              activeOpacity={0.85}
            >
              <Ionicons name="layers-outline" size={16} color={colors.navy[900]} />
              <Text style={styles.bulkButtonText}>Bulk</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.searchCard}>
          <Ionicons name="search" size={18} color={colors.gray[400]} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search materials…"
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholderTextColor={colors.gray[400]}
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

        <View style={styles.summary}>
          <SummaryItem value={total} label="Total" />
          <View style={styles.summaryDivider} />
          <SummaryItem value={withTopics} label="With topics" accent={colors.primary[500]} />
          <View style={styles.summaryDivider} />
          <SummaryItem value={showing} label="Showing" accent={colors.gold[500]} />
        </View>

        <View style={styles.list}>
          {showing === 0 ? (
            <View style={styles.emptyState}>
              <View style={styles.emptyIconWrap}>
                <Ionicons
                  name={searchQuery ? "search-outline" : "folder-open-outline"}
                  size={34}
                  color={colors.gold[700]}
                />
              </View>
              <Text style={styles.emptyTitle}>
                {searchQuery ? "No matching materials" : "No materials yet"}
              </Text>
              <Text style={styles.emptyText}>
                {searchQuery
                  ? "Try a different search."
                  : "Upload learning materials for your students."}
              </Text>
              {searchQuery && (
                <TouchableOpacity onPress={() => setSearchQuery("")}>
                  <Text style={styles.linkText}>Clear search</Text>
                </TouchableOpacity>
              )}
            </View>
          ) : (
            filteredMaterials?.map((material) => {
              const visual = getFileVisual(material.file_name);
              return (
                <TouchableOpacity
                  key={material.id}
                  style={styles.card}
                  onPress={() => handleViewDetail(material)}
                  activeOpacity={0.75}
                >
                  <View style={styles.cardHeader}>
                    <View style={[styles.fileIconWrap, { backgroundColor: visual.bg }]}>
                      <Ionicons name={visual.icon} size={24} color={visual.fg} />
                    </View>
                    <View style={styles.cardInfo}>
                      <Text style={styles.cardTitle} numberOfLines={2}>
                        {material.title}
                      </Text>
                      <Text style={styles.cardMeta} numberOfLines={1}>
                        {material.file_name} · {formatFileSize(material.file_size)}
                      </Text>
                    </View>
                  </View>

                  {!!material.topic && (
                    <View style={styles.topicBadge}>
                      <Ionicons
                        name="pricetag-outline"
                        size={11}
                        color={colors.primary[700]}
                      />
                      <Text style={styles.topicText}>{material.topic}</Text>
                    </View>
                  )}

                  {!!material.description && (
                    <Text style={styles.cardDescription} numberOfLines={2}>
                      {material.description}
                    </Text>
                  )}

                  <View style={styles.cardFooter}>
                    <Text style={styles.cardDate} numberOfLines={1}>
                      {getTimeAgo(material.created_at)}
                    </Text>
                    <View style={styles.actionButtons}>
                      <TouchableOpacity
                        style={styles.iconButton}
                        onPress={() => handleShare(material)}
                      >
                        <Ionicons name="share-outline" size={18} color={colors.navy[600]} />
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.iconButton}
                        onPress={() => handleEdit(material)}
                      >
                        <Ionicons
                          name="create-outline"
                          size={18}
                          color={colors.primary[600]}
                        />
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.downloadButton}
                        onPress={() => handleDownload(material)}
                      >
                        <Ionicons name="download-outline" size={18} color="#FFFFFF" />
                        <Text style={styles.downloadText}>Download</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.deleteButton}
                        onPress={() => handleDelete(material)}
                      >
                        <Ionicons name="trash-outline" size={18} color={colors.red[600]} />
                      </TouchableOpacity>
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })
          )}
        </View>
      </ScrollView>

      {/* BULK UPLOAD MODAL */}
      <Modal
        visible={showBulkUploadModal}
        animationType="slide"
        onRequestClose={() => {
          if (!isUploading) {
            setShowBulkUploadModal(false);
            setSelectedFiles([]);
            setBulkTopic("");
            setBulkDescription("");
          }
        }}
      >
        <View style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Bulk upload materials</Text>
            <TouchableOpacity
              style={styles.modalCloseButton}
              onPress={() => {
                if (!isUploading) {
                  setShowBulkUploadModal(false);
                  setSelectedFiles([]);
                }
              }}
              disabled={isUploading}
            >
              <Ionicons name="close" size={24} color={colors.gray[400]} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.modalBody}>
            <View style={styles.bulkCommonFields}>
              <View style={styles.inputContainer}>
                <Text style={styles.label}>Common topic (optional)</Text>
                <TextInput
                  style={styles.input}
                  placeholder="e.g. Chapter 1, Introduction"
                  placeholderTextColor={colors.gray[400]}
                  value={bulkTopic}
                  onChangeText={setBulkTopic}
                  editable={!isUploading}
                />
              </View>

              <View style={styles.inputContainer}>
                <Text style={styles.label}>Common description (optional)</Text>
                <TextInput
                  style={[styles.input, styles.textarea]}
                  placeholder="Description for all files (can be overridden per file)"
                  placeholderTextColor={colors.gray[400]}
                  value={bulkDescription}
                  onChangeText={setBulkDescription}
                  multiline
                  numberOfLines={2}
                  textAlignVertical="top"
                  editable={!isUploading}
                />
              </View>

              <TouchableOpacity
                style={[styles.bulkAddButton, isUploading && styles.bulkAddButtonDisabled]}
                onPress={handlePickFiles}
                disabled={isUploading}
                activeOpacity={0.85}
              >
                <Ionicons
                  name="add-circle-outline"
                  size={20}
                  color={colors.primary[600]}
                />
                <Text style={styles.bulkAddButtonText}>Add files</Text>
              </TouchableOpacity>

              {/* Restrictions info */}
              <View style={styles.restrictionInfo}>
                <Ionicons name="information-circle-outline" size={14} color={colors.gray[500]} />
                <Text style={styles.restrictionText}>
                  Allowed: PDF, DOC, DOCX, PPT, PPTX, CSV, TXT
                </Text>
              </View>

              <Text style={styles.bulkFileCount}>
                {selectedFiles.length} file
                {selectedFiles.length !== 1 ? "s" : ""} selected
              </Text>
            </View>

            {selectedFiles.length > 0 && (
              <View style={styles.bulkFileList}>
                <FlatList
                  data={selectedFiles}
                  keyExtractor={(item) => item.id}
                  renderItem={renderFileItem}
                  scrollEnabled={false}
                  contentContainerStyle={styles.bulkFileListContent}
                />
              </View>
            )}

            {isUploading && (
              <View style={styles.progressContainer}>
                <View style={styles.progressHeader}>
                  <Text style={styles.progressText}>
                    Uploading… {Math.round(uploadProgress)}%
                  </Text>
                  <ActivityIndicator size="small" color={colors.navy[600]} />
                </View>
                <View style={styles.progressBar}>
                  <View
                    style={[
                      styles.progressFill,
                      { width: `${Math.min(uploadProgress, 100)}%` },
                    ]}
                  />
                </View>
              </View>
            )}

            <View style={styles.bulkActions}>
              <TouchableOpacity
                style={[styles.bulkActionButton, styles.bulkCancelButton]}
                onPress={() => {
                  if (!isUploading) {
                    setShowBulkUploadModal(false);
                    setSelectedFiles([]);
                  }
                }}
                disabled={isUploading}
              >
                <Text style={styles.bulkCancelButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.bulkActionButton,
                  styles.bulkUploadActionButton,
                  (selectedFiles.length === 0 || isUploading) && styles.bulkUploadDisabled,
                ]}
                onPress={handleBulkUpload}
                disabled={selectedFiles.length === 0 || isUploading}
              >
                {isUploading ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <>
                    <Ionicons name="cloud-upload-outline" size={18} color="#FFFFFF" />
                    <Text style={styles.bulkUploadActionButtonText}>
                      Upload all ({selectedFiles.length})
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </Modal>

      {/* DETAIL MODAL */}
      <Modal
        visible={showDetailModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowDetailModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalSheetHandleWrap}>
              <View style={styles.modalSheetHandle} />
            </View>
            <View style={styles.modalSheetHeader}>
              <Text style={styles.modalSheetTitle}>Material details</Text>
              <TouchableOpacity
                style={styles.modalSheetClose}
                onPress={() => setShowDetailModal(false)}
              >
                <Ionicons name="close" size={22} color={colors.gray[500]} />
              </TouchableOpacity>
            </View>
            {selectedMaterial && (
              <ScrollView style={styles.modalSheetBody}>
                <View style={styles.detailIconContainer}>
                  <View
                    style={[
                      styles.detailIconWrap,
                      { backgroundColor: getFileVisual(selectedMaterial.file_name).bg },
                    ]}
                  >
                    <Ionicons
                      name={getFileVisual(selectedMaterial.file_name).icon}
                      size={36}
                      color={getFileVisual(selectedMaterial.file_name).fg}
                    />
                  </View>
                </View>
                <Text style={styles.detailTitle}>{selectedMaterial.title}</Text>
                {!!selectedMaterial.topic && (
                  <View style={styles.detailTopicBadge}>
                    <Ionicons
                      name="pricetag-outline"
                      size={12}
                      color={colors.primary[700]}
                    />
                    <Text style={styles.detailTopicText}>{selectedMaterial.topic}</Text>
                  </View>
                )}
                <View style={styles.detailMeta}>
                  <View style={styles.detailMetaRow}>
                    <Ionicons name="document-outline" size={16} color={colors.gray[500]} />
                    <Text style={styles.detailMetaText} numberOfLines={1}>
                      {selectedMaterial.file_name}
                    </Text>
                  </View>
                  <View style={styles.detailMetaRow}>
                    <Ionicons name="cube-outline" size={16} color={colors.gray[500]} />
                    <Text style={styles.detailMetaText}>
                      {formatFileSize(selectedMaterial.file_size)}
                    </Text>
                  </View>
                  <View style={styles.detailMetaRow}>
                    <Ionicons name="calendar-outline" size={16} color={colors.gray[500]} />
                    <Text style={styles.detailMetaText}>
                      {new Date(selectedMaterial.created_at).toLocaleDateString()}
                    </Text>
                  </View>
                </View>
                {!!selectedMaterial.description && (
                  <View style={styles.detailDescription}>
                    <Text style={styles.detailDescriptionLabel}>Description</Text>
                    <Text style={styles.detailDescriptionText}>
                      {selectedMaterial.description}
                    </Text>
                  </View>
                )}
                <View style={styles.detailActions}>
                  <TouchableOpacity
                    style={[styles.detailActionButton, styles.detailDownloadButton]}
                    onPress={() => {
                      setShowDetailModal(false);
                      handleDownload(selectedMaterial);
                    }}
                  >
                    <Ionicons name="download-outline" size={18} color="#FFFFFF" />
                    <Text style={styles.detailActionButtonText}>Download</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.detailActionButton, styles.detailShareButton]}
                    onPress={() => {
                      setShowDetailModal(false);
                      handleShare(selectedMaterial);
                    }}
                  >
                    <Ionicons name="share-outline" size={18} color="#FFFFFF" />
                    <Text style={styles.detailActionButtonText}>Share</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.detailActionButton, styles.detailEditButton]}
                    onPress={() => {
                      setShowDetailModal(false);
                      handleEdit(selectedMaterial);
                    }}
                  >
                    <Ionicons name="create-outline" size={18} color="#FFFFFF" />
                    <Text style={styles.detailActionButtonText}>Edit</Text>
                  </TouchableOpacity>
                </View>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      {/* EDIT MODAL */}
      <Modal
        visible={showEditModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowEditModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalSheetHandleWrap}>
              <View style={styles.modalSheetHandle} />
            </View>
            <View style={styles.modalSheetHeader}>
              <Text style={styles.modalSheetTitle}>Edit material</Text>
              <TouchableOpacity
                style={styles.modalSheetClose}
                onPress={() => setShowEditModal(false)}
              >
                <Ionicons name="close" size={22} color={colors.gray[500]} />
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.modalSheetBody}>
              <View style={styles.inputContainer}>
                <Text style={styles.label}>
                  Title <Text style={styles.required}>*</Text>
                </Text>
                <TextInput
                  style={styles.input}
                  placeholder="Enter material title"
                  placeholderTextColor={colors.gray[400]}
                  value={editForm.title}
                  onChangeText={(text) => setEditForm({ ...editForm, title: text })}
                />
              </View>
              <View style={styles.inputContainer}>
                <Text style={styles.label}>Topic</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Enter topic"
                  placeholderTextColor={colors.gray[400]}
                  value={editForm.topic}
                  onChangeText={(text) => setEditForm({ ...editForm, topic: text })}
                />
              </View>
              <View style={styles.inputContainer}>
                <Text style={styles.label}>Description</Text>
                <TextInput
                  style={[styles.input, styles.textarea]}
                  placeholder="Enter description"
                  placeholderTextColor={colors.gray[400]}
                  value={editForm.description}
                  onChangeText={(text) => setEditForm({ ...editForm, description: text })}
                  multiline
                  numberOfLines={3}
                  textAlignVertical="top"
                />
              </View>
              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={[styles.modalActionButton, styles.modalCancelButton]}
                  onPress={() => setShowEditModal(false)}
                >
                  <Text style={styles.modalCancelButtonText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.modalActionButton, styles.modalSaveButton]}
                  onPress={handleUpdate}
                  disabled={updateMutation.isPending}
                >
                  {updateMutation.isPending ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.modalSaveButtonText}>Save changes</Text>
                  )}
                </TouchableOpacity>
              </View>
            </ScrollView>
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
  },
  loadingText: {
    ...typography.body,
    color: colors.gray[500],
    marginTop: spacing.md,
  },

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
  bulkButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingVertical: 10,
    paddingLeft: 12,
    paddingRight: 16,
    borderRadius: 999,
    backgroundColor: colors.gold[200],
  },
  bulkButtonText: {
    color: colors.navy[900],
    fontWeight: "700",
    fontSize: 14,
  },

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

  list: { paddingHorizontal: spacing.lg, marginTop: spacing.md },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: spacing.md,
    marginBottom: spacing.sm,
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
  cardTitle: {
    ...typography.body,
    color: colors.navy[900],
    fontWeight: "700",
  },
  cardMeta: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
    marginTop: 2,
  },
  topicBadge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 4,
    backgroundColor: colors.primary[100],
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    marginTop: spacing.sm,
  },
  topicText: {
    ...typography.caption,
    color: colors.primary[700],
    fontSize: 11,
    fontWeight: "600",
  },
  cardDescription: {
    ...typography.bodySmall,
    color: colors.gray[600],
    lineHeight: 19,
    marginTop: 6,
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
    flexWrap: "wrap",
  },
  cardDate: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
    flex: 1,
    minWidth: 80,
  },
  actionButtons: { flexDirection: "row", alignItems: "center", gap: 6 },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.gray[100],
  },
  downloadButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: colors.navy[600],
  },
  downloadText: { color: "#FFFFFF", fontWeight: "700", fontSize: 12 },
  deleteButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.red[100],
  },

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
  linkText: {
    ...typography.bodySmall,
    color: colors.primary[500],
    fontWeight: "600",
    marginTop: spacing.sm,
  },

  /* Bulk Upload Modal */
  modalContainer: {
    flex: 1,
    backgroundColor: colors.gray[50],
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    paddingTop: Platform.OS === "ios" ? 64 : 48,
    paddingBottom: spacing.md,
    backgroundColor: colors.navy[900],
  },
  modalTitle: {
    ...typography.h3,
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 18,
  },
  modalCloseButton: { padding: spacing.sm },
  modalBody: { flex: 1, padding: spacing.lg },
  bulkCommonFields: { marginBottom: spacing.md },
  bulkAddButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: colors.primary[50],
    paddingVertical: spacing.md,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.primary[200],
    borderStyle: "dashed",
  },
  bulkAddButtonDisabled: { opacity: 0.5 },
  bulkAddButtonText: {
    ...typography.body,
    color: colors.primary[600],
    fontWeight: "700",
  },
  restrictionInfo: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: spacing.sm,
  },
  restrictionText: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 11,
  },
  bulkFileCount: {
    ...typography.caption,
    color: colors.gray[500],
    textAlign: "center",
    marginTop: spacing.sm,
  },
  bulkFileList: { marginTop: spacing.sm },
  bulkFileListContent: { gap: spacing.sm },
  bulkFileItem: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: spacing.sm,
    borderWidth: 1,
    borderColor: colors.gray[200],
  },
  bulkFileHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  bulkFileInfo: { flexDirection: "row", flex: 1 },
  bulkFileIcon: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: colors.gray[100],
    alignItems: "center",
    justifyContent: "center",
  },
  bulkFileDetails: { marginLeft: spacing.sm, flex: 1 },
  bulkFileTitleInput: {
    ...typography.bodySmall,
    color: colors.navy[900],
    borderWidth: 1,
    borderColor: colors.gray[200],
    borderRadius: 10,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    minHeight: 36,
    backgroundColor: "#FFFFFF",
  },
  bulkFileName: {
    ...typography.caption,
    color: colors.gray[500],
    marginTop: 4,
    fontSize: 11,
  },
  bulkFileSize: {
    ...typography.caption,
    color: colors.gray[400],
    fontSize: 11,
  },
  bulkRemoveButton: { padding: spacing.xs, marginLeft: spacing.sm },
  bulkFileDescriptionInput: {
    ...typography.caption,
    color: colors.gray[600],
    borderWidth: 1,
    borderColor: colors.gray[200],
    borderRadius: 10,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    minHeight: 44,
    marginTop: spacing.xs,
    backgroundColor: "#FFFFFF",
  },
  progressContainer: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: spacing.md,
    marginVertical: spacing.md,
    borderWidth: 1,
    borderColor: colors.primary[200],
  },
  progressHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: spacing.xs,
  },
  progressText: {
    ...typography.bodySmall,
    color: colors.navy[900],
    fontWeight: "600",
  },
  progressBar: {
    width: "100%",
    height: 8,
    backgroundColor: colors.gray[200],
    borderRadius: 4,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    backgroundColor: colors.primary[500],
    borderRadius: 4,
  },
  bulkActions: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.md,
    marginBottom: spacing.xl,
  },
  bulkActionButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: spacing.md,
    borderRadius: 14,
    minHeight: 50,
  },
  bulkCancelButton: { backgroundColor: colors.gray[100] },
  bulkCancelButtonText: {
    ...typography.body,
    color: colors.gray[600],
    fontWeight: "700",
  },
  bulkUploadActionButton: { backgroundColor: colors.navy[600] },
  bulkUploadDisabled: { opacity: 0.5 },
  bulkUploadActionButtonText: {
    ...typography.body,
    color: "#FFFFFF",
    fontWeight: "700",
  },

  /* Bottom Sheet Modal */
  modalOverlay: { flex: 1, justifyContent: "flex-end" },
  modalSheet: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: "88%",
    overflow: "hidden",
  },
  modalSheetHandleWrap: {
    alignItems: "center",
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
  },
  modalSheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.gray[300],
  },
  modalSheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.gray[200],
  },
  modalSheetTitle: {
    ...typography.h3,
    color: colors.navy[900],
    fontWeight: "700",
    fontSize: 18,
  },
  modalSheetClose: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.gray[100],
  },
  modalSheetBody: { padding: spacing.lg },

  detailIconContainer: { alignItems: "center", marginBottom: spacing.md },
  detailIconWrap: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  detailTitle: {
    ...typography.h2,
    color: colors.navy[900],
    textAlign: "center",
    fontWeight: "700",
  },
  detailTopicBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.primary[100],
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
    borderRadius: 999,
    alignSelf: "center",
    marginTop: spacing.sm,
  },
  detailTopicText: {
    ...typography.caption,
    color: colors.primary[700],
    fontWeight: "700",
    fontSize: 12,
  },
  detailMeta: {
    marginTop: spacing.md,
    gap: spacing.sm,
    backgroundColor: colors.gray[50],
    padding: spacing.md,
    borderRadius: 14,
  },
  detailMetaRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  detailMetaText: {
    ...typography.bodySmall,
    color: colors.navy[900],
    fontWeight: "500",
    flex: 1,
  },
  detailDescription: {
    marginTop: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.gray[50],
    borderRadius: 14,
  },
  detailDescriptionLabel: {
    ...typography.caption,
    fontWeight: "700",
    color: colors.gray[500],
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  detailDescriptionText: {
    ...typography.body,
    color: colors.gray[700],
    lineHeight: 22,
  },
  detailActions: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.lg,
    marginBottom: spacing.md,
  },
  detailActionButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: spacing.sm + 2,
    borderRadius: 12,
    minHeight: 46,
  },
  detailDownloadButton: { backgroundColor: colors.navy[600] },
  detailShareButton: { backgroundColor: colors.primary[500] },
  detailEditButton: { backgroundColor: colors.gold[500] },
  detailActionButtonText: {
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 12,
  },

  inputContainer: { marginBottom: spacing.md },
  label: {
    ...typography.bodySmall,
    fontWeight: "600",
    color: colors.navy[700],
    marginBottom: spacing.xs,
  },
  required: { color: colors.red[500] },
  input: {
    ...typography.body,
    color: colors.navy[900],
    borderWidth: 1.5,
    borderColor: colors.gray[200],
    borderRadius: 12,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 50,
    backgroundColor: "#FFFFFF",
  },
  textarea: {
    minHeight: 100,
    textAlignVertical: "top",
  },
  modalActions: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.sm,
    marginBottom: spacing.lg,
  },
  modalActionButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: spacing.md,
    borderRadius: 14,
    minHeight: 50,
  },
  modalCancelButton: { backgroundColor: colors.gray[100] },
  modalCancelButtonText: {
    ...typography.body,
    color: colors.gray[600],
    fontWeight: "700",
  },
  modalSaveButton: { backgroundColor: colors.navy[600] },
  modalSaveButtonText: {
    ...typography.body,
    color: "#FFFFFF",
    fontWeight: "700",
  },
});

export default MaterialsScreen;