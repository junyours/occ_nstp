// src/screens/faculty/MaterialUploadScreen.tsx
import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  TextInput,
  ActivityIndicator,
  Platform,
} from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../../api/client";
import { colors, spacing, typography } from "../../styles";

// ============================================================
// ALLOWED UPLOAD TYPES — keep in sync with backend
// ============================================================
const ALLOWED_MIME_TYPES = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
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

interface MaterialUploadScreenProps {
  route: {
    params: {
      classId: number;
    };
  };
  navigation: any;
}

type IconName = keyof typeof Ionicons.glyphMap;

const getFileIcon = (name: string): IconName => {
  const ext = name?.split(".").pop()?.toLowerCase();
  if (ext === "pdf") return "document-text";
  if (["doc", "docx"].includes(ext || "")) return "document";
  if (["ppt", "pptx"].includes(ext || "")) return "easel";
  if (["xls", "xlsx", "csv"].includes(ext || "")) return "grid";
  if (["txt"].includes(ext || "")) return "document-text";
  return "attach";
};

const formatFileSize = (bytes: number) => {
  if (!bytes) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const MaterialUploadScreen: React.FC<MaterialUploadScreenProps> = ({
  route,
  navigation,
}) => {
  const { classId } = route.params;
  const queryClient = useQueryClient();

  const [formData, setFormData] = useState({
    title: "",
    description: "",
    topic: "",
  });
  const [selectedFile, setSelectedFile] = useState<any>(null);
  const [uploadProgress, setUploadProgress] = useState(0);

  const uploadMutation = useMutation({
    mutationFn: async (formData: FormData) => {
      const response = await api.post(
        `/faculty/classes/${classId}/materials`,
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
      Alert.alert("Success", "Material uploaded successfully!", [
        { text: "OK", onPress: () => navigation.goBack() },
      ]);
    },
    onError: (error: any) => {
      console.error("Upload error:", error);
      Alert.alert("Error", error.response?.data?.message || "Failed to upload material");
    },
  });

  const handlePickFile = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ALLOWED_MIME_TYPES,
        copyToCacheDirectory: true,
      });

      if (result.assets && result.assets.length > 0) {
        const file = result.assets[0];
        const name = file.name || "file";
        const mime = file.mimeType || "";

        if (!isAllowedFile(name, mime)) {
          Alert.alert(
            "Unsupported file",
            "Please pick a PDF, DOC, DOCX, PPT, PPTX, CSV, or TXT file.",
          );
          return;
        }

        setSelectedFile(file);
      }
    } catch (error) {
      console.error("Error picking file:", error);
      Alert.alert("Error", "Failed to pick file");
    }
  };

  const handleUpload = async () => {
    if (!formData.title.trim()) {
      Alert.alert("Error", "Please enter a title");
      return;
    }
    if (!selectedFile) {
      Alert.alert("Error", "Please select a file");
      return;
    }

    try {
      const uploadData = new FormData();
      uploadData.append("title", formData.title.trim());
      uploadData.append("description", formData.description.trim());
      uploadData.append("topic", formData.topic.trim());

      const fileInfo = {
        uri: selectedFile.uri,
        name: selectedFile.name,
        type: selectedFile.mimeType || "application/octet-stream",
      };
      uploadData.append("file", fileInfo as any);

      await uploadMutation.mutateAsync(uploadData);
    } catch (error) {
      console.error("Upload error:", error);
      Alert.alert("Error", "Failed to upload file");
    }
  };

  const isBusy = uploadMutation.isPending;
  const canSubmit = !!formData.title.trim() && !!selectedFile && !isBusy;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.overscroll} pointerEvents="none" />

      <View style={styles.header}>
        <Text style={styles.title}>Upload material</Text>
        <Text style={styles.subtitle}>Share a file with your students. Max 10 MB.</Text>
      </View>

      {/* File card */}
      <View style={styles.fileCard}>
        <TouchableOpacity
          style={styles.filePicker}
          onPress={handlePickFile}
          activeOpacity={0.85}
          disabled={isBusy}
        >
          <View style={styles.filePlaceholder}>
            <View style={styles.fileIconWrap}>
              <Ionicons
                name={selectedFile ? getFileIcon(selectedFile.name) : "cloud-upload-outline"}
                size={36}
                color={colors.navy[600]}
              />
            </View>
            <Text style={styles.filePickerText} numberOfLines={1}>
              {selectedFile ? selectedFile.name : "Tap to select a file"}
            </Text>
            {selectedFile ? (
              <Text style={styles.fileSize}>
                {formatFileSize(selectedFile.size || 0)}
              </Text>
            ) : (
              <Text style={styles.fileHint}>PDF, DOC, DOCX, PPT, PPTX, CSV, TXT</Text>
            )}
          </View>
        </TouchableOpacity>

        {selectedFile && (
          <TouchableOpacity
            style={styles.removeFileButton}
            onPress={() => setSelectedFile(null)}
            disabled={isBusy}
          >
            <Ionicons name="close-circle-outline" size={18} color={colors.red[500]} />
            <Text style={styles.removeFileText}>Remove file</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Progress */}
      {isBusy && (
        <View style={styles.progressContainer}>
          <View style={styles.progressHeader}>
            <Text style={styles.progressText}>
              Uploading… {Math.round(uploadProgress)}%
            </Text>
            <ActivityIndicator size="small" color={colors.navy[600]} />
          </View>
          <View style={styles.progressBar}>
            <View
              style={[styles.progressFill, { width: `${Math.min(uploadProgress, 100)}%` }]}
            />
          </View>
        </View>
      )}

      {/* Form */}
      <View style={styles.formCard}>
        <View style={styles.inputContainer}>
          <Text style={styles.label}>
            Title <Text style={styles.required}>*</Text>
          </Text>
          <TextInput
            style={styles.input}
            placeholder="Enter material title"
            placeholderTextColor={colors.gray[400]}
            value={formData.title}
            onChangeText={(text) => setFormData({ ...formData, title: text })}
            editable={!isBusy}
          />
        </View>

        <View style={styles.inputContainer}>
          <Text style={styles.label}>Topic</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g., Chapter 1, Introduction"
            placeholderTextColor={colors.gray[400]}
            value={formData.topic}
            onChangeText={(text) => setFormData({ ...formData, topic: text })}
            editable={!isBusy}
          />
        </View>

        <View style={styles.inputContainer}>
          <Text style={styles.label}>Description</Text>
          <TextInput
            style={[styles.input, styles.textarea]}
            placeholder="Enter description"
            placeholderTextColor={colors.gray[400]}
            value={formData.description}
            onChangeText={(text) => setFormData({ ...formData, description: text })}
            multiline
            numberOfLines={4}
            textAlignVertical="top"
            editable={!isBusy}
          />
        </View>
      </View>

      {/* Actions */}
      <View style={styles.actions}>
        <TouchableOpacity
          style={[styles.actionButton, styles.cancelButton]}
          onPress={() => navigation.goBack()}
          disabled={isBusy}
        >
          <Text style={styles.cancelButtonText}>Cancel</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[
            styles.actionButton,
            styles.uploadButton,
            !canSubmit && styles.uploadButtonDisabled,
          ]}
          onPress={handleUpload}
          disabled={!canSubmit}
        >
          {isBusy ? (
            <ActivityIndicator color="#FFFFFF" size="small" />
          ) : (
            <>
              <Ionicons name="cloud-upload-outline" size={20} color="#FFFFFF" />
              <Text style={styles.uploadButtonText}>Upload</Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      {/* Info card */}
      <View style={styles.infoCard}>
        <View style={styles.infoHeader}>
          <Ionicons name="information-circle" size={20} color={colors.gold[700]} />
          <Text style={styles.infoTitle}>Supported file types</Text>
        </View>
        {[
          "PDF documents (.pdf)",
          "Word documents (.doc, .docx)",
          "PowerPoint (.ppt, .pptx)",
          "CSV / text (.csv, .txt)",
        ].map((item) => (
          <View key={item} style={styles.infoItem}>
            <Ionicons name="checkmark-circle" size={14} color={colors.gold[700]} />
            <Text style={styles.infoText}>{item}</Text>
          </View>
        ))}
        <Text style={styles.infoNote}>Max file size: 10 MB</Text>
      </View>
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

  header: {
    backgroundColor: colors.navy[900],
    paddingHorizontal: spacing.lg,
    paddingTop: Platform.OS === "ios" ? 64 : 48,
    paddingBottom: 64,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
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

  fileCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: spacing.md,
    marginTop: -40,
    marginHorizontal: spacing.lg,
    borderWidth: 1,
    borderColor: colors.gray[200],
    shadowColor: colors.navy[900],
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 20,
    elevation: 8,
  },
  filePicker: { alignItems: "center", justifyContent: "center", minHeight: 180 },
  filePlaceholder: { alignItems: "center", justifyContent: "center", padding: spacing.md },
  fileIconWrap: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: colors.gold[50],
    borderWidth: 1,
    borderColor: colors.gold[200],
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.md,
  },
  filePickerText: {
    ...typography.body,
    color: colors.navy[900],
    fontWeight: "700",
    textAlign: "center",
  },
  fileSize: {
    ...typography.caption,
    color: colors.gray[500],
    marginTop: 4,
    fontSize: 12,
  },
  fileHint: {
    ...typography.caption,
    color: colors.gray[400],
    marginTop: 4,
    fontSize: 12,
  },
  removeFileButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: spacing.sm,
    marginTop: spacing.xs,
  },
  removeFileText: {
    ...typography.bodySmall,
    color: colors.red[500],
    fontWeight: "700",
    fontSize: 13,
  },

  progressContainer: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: spacing.md,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    borderWidth: 1,
    borderColor: colors.primary[200],
  },
  progressHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: spacing.sm,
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

  formCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: spacing.lg,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    borderWidth: 1,
    borderColor: colors.gray[200],
  },
  inputContainer: { marginBottom: spacing.md },
  label: {
    ...typography.bodySmall,
    fontWeight: "600",
    color: colors.navy[700],
    marginBottom: spacing.xs,
    fontSize: 13,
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
    minHeight: 110,
    textAlignVertical: "top",
    paddingTop: spacing.sm + 2,
  },

  actions: {
    flexDirection: "row",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    marginTop: spacing.lg,
  },
  actionButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: spacing.md,
    borderRadius: 14,
    minHeight: 52,
  },
  cancelButton: { backgroundColor: colors.gray[100] },
  cancelButtonText: {
    ...typography.body,
    color: colors.gray[600],
    fontWeight: "700",
  },
  uploadButton: { backgroundColor: colors.navy[600], flex: 2 },
  uploadButtonDisabled: { opacity: 0.5 },
  uploadButtonText: {
    ...typography.body,
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 15,
  },

  infoCard: {
    backgroundColor: colors.gold[50],
    borderRadius: 16,
    padding: spacing.md,
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
    borderWidth: 1,
    borderColor: colors.gold[200],
  },
  infoHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  infoTitle: {
    ...typography.bodySmall,
    fontWeight: "700",
    color: colors.gold[700],
    fontSize: 14,
  },
  infoItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: 3,
  },
  infoText: {
    ...typography.caption,
    color: colors.gray[700],
    fontSize: 12,
    flex: 1,
  },
  infoNote: {
    ...typography.caption,
    color: colors.gold[700],
    marginTop: spacing.sm,
    fontWeight: "700",
    fontSize: 12,
  },
});

export default MaterialUploadScreen;