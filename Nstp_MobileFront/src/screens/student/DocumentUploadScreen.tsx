// src/screens/student/DocumentUploadScreen.tsx
import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Image,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import { studentApi } from "../../api/client";
import { colors, spacing, typography } from "../../styles";
import { DocumentUploadContext } from "../../types";

interface DocumentUploadScreenProps {
  route: {
    params?: {
      context?: DocumentUploadContext;
    };
  };
  navigation: any;
}

type IconName = keyof typeof Ionicons.glyphMap;

const MAX_FILE_BYTES = 5 * 1024 * 1024;

const DOCUMENT_TYPES = [
  "Certificate of Registration",
  "Good Moral Certificate",
  "Medical Certificate",
  "NSTP Waiver",
  "Parent Consent",
  "Assignment",
  "Project",
  "Activity Report",
  "Other",
];

const formatFileSize = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const DocumentUploadScreen: React.FC<DocumentUploadScreenProps> = ({
  route,
  navigation,
}) => {
  const queryClient = useQueryClient();
  const context = route?.params?.context || { type: "general" };
  const [selectedFile, setSelectedFile] = useState<any>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [documentType, setDocumentType] = useState("");
  const [description, setDescription] = useState("");
  const [descriptionFocused, setDescriptionFocused] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  const getContextTitle = () => {
    switch (context.type) {
      case "activity":
        return `Activity: ${context.name || ""}`;
      case "class":
        return `Class: ${context.name || ""}`;
      default:
        return "General documents";
    }
  };

  const getContextSubtitle = () => {
    switch (context.type) {
      case "activity":
        return "Upload documents for this activity";
      case "class":
        return "Upload documents for this class";
      default:
        return "Upload your general NSTP documents";
    }
  };

  const contextIcon: IconName =
    context.type === "activity"
      ? "calendar-outline"
      : context.type === "class"
        ? "book-outline"
        : "folder-outline";

  const uploadMutation = useMutation({
    mutationFn: async (formData: FormData) => {
      return await studentApi.uploadDocument(formData);
    },
    onSuccess: (res: any) => {
      queryClient.invalidateQueries({ queryKey: ["student", "documents"] });

      // Offline — queued response shape
      if (res?.queued) {
        Alert.alert(
          "Saved Offline",
          "You're offline. Your document is queued and will upload automatically when you're back online.",
          [{ text: "OK", onPress: () => navigation.goBack() }],
        );
        return;
      }

      // Online success
      Alert.alert("Success", "Document uploaded successfully!", [
        { text: "OK", onPress: () => navigation.goBack() },
      ]);
    },
    onError: (error: any) => {
      Alert.alert(
        "Error",
        Object.values(error.response?.data?.errors || {}).flat().find((v: any) => typeof v === 'string') as string || error.response?.data?.message || "We couldn't upload the document. Check your connection and try again.",
      );
    },
  });

  const handlePickFile = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["application/pdf", "image/*"],
        copyToCacheDirectory: true,
      });

      if (result.assets && result.assets.length > 0) {
        const file = result.assets[0];

        if (file.size && file.size > MAX_FILE_BYTES) {
          setFileError(
            `That file is ${formatFileSize(file.size)}. Choose one under 5 MB.`,
          );
          return;
        }

        setFileError(null);
        setSelectedFile(file);
        if (file.mimeType?.startsWith("image/")) {
          setPreview(file.uri);
        } else {
          setPreview(null);
        }
      }
    } catch (error) {
      Alert.alert("Error", "Failed to pick document");
    }
  };

  const clearFile = () => {
    setSelectedFile(null);
    setPreview(null);
    setFileError(null);
  };

  const handleUpload = async () => {
    if (!documentType) {
      Alert.alert("Error", "Please select a document type");
      return;
    }
    if (!selectedFile) {
      Alert.alert("Error", "Please select a file");
      return;
    }

    setIsUploading(true);
    try {
      const formData = new FormData();

      formData.append("document_type", documentType);
      formData.append("document_sub_type", context.type);
      if (description) formData.append("description", description);
      if (context.id) formData.append("reference_id", String(context.id));
      if (context.name) formData.append("reference_name", context.name);

      const fileInfo = {
        uri: selectedFile.uri,
        name: selectedFile.name,
        type: selectedFile.mimeType || "application/octet-stream",
      };
      formData.append("file", fileInfo as any);

      await uploadMutation.mutateAsync(formData);
    } catch (error) {
      // The mutation onError already displays the server validation message.
    } finally {
      setIsUploading(false);
    }
  };

  const isImage =
    selectedFile?.mimeType?.startsWith("image/") ||
    selectedFile?.name?.match(/\.(jpg|jpeg|png|gif|webp)$/i);

  const busy = isUploading || uploadMutation.isPending;
  const canSubmit = !!documentType && !!selectedFile && !busy;

  const missingHint = !selectedFile && !documentType
    ? "Choose a file and a document type to continue."
    : !selectedFile
      ? "Choose a file to continue."
      : !documentType
        ? "Choose a document type to continue."
        : null;

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
      >
        <View style={styles.overscroll} pointerEvents="none" />

        {/* ---------------- Header ---------------- */}
        <View style={styles.header}>
          <Text style={styles.title}>Upload document</Text>
          <Text style={styles.subtitle}>
            PDF or image, up to 5 MB. We'll review it after you upload.
          </Text>
        </View>

        {/* ---------------- Context card ---------------- */}
        <View style={styles.contextCard}>
          <View style={styles.contextIconWrap}>
            <Ionicons name={contextIcon} size={22} color={colors.navy[600]} />
          </View>
          <View style={styles.contextText}>
            <Text style={styles.contextTitle} numberOfLines={2}>
              {getContextTitle()}
            </Text>
            <Text style={styles.contextSubtitle}>{getContextSubtitle()}</Text>
          </View>
        </View>

        {/* ---------------- File ---------------- */}
        <View style={styles.section}>
          <Text style={styles.label}>
            File <Text style={styles.required}>*</Text>
          </Text>

          {!selectedFile ? (
            <TouchableOpacity
              style={[styles.dropzone, !!fileError && styles.dropzoneError]}
              onPress={handlePickFile}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Choose a file to upload"
            >
              <View style={styles.dropIconWrap}>
                <Ionicons name="cloud-upload-outline" size={30} color={colors.navy[600]} />
              </View>
              <Text style={styles.dropTitle}>Tap to choose a file</Text>
              <Text style={styles.dropHint}>PDF, JPG, PNG or GIF · up to 5 MB</Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.fileCard}>
              {preview && isImage && (
                <Image
                  source={{ uri: preview }}
                  style={styles.imagePreview}
                  resizeMode="cover"
                  accessibilityLabel="Preview of the selected image"
                />
              )}
              <View style={styles.fileRow}>
                <View
                  style={[
                    styles.fileIconWrap,
                    {
                      backgroundColor: isImage ? colors.primary[100] : colors.red[100],
                    },
                  ]}
                >
                  <Ionicons
                    name={isImage ? "image" : "document-text"}
                    size={22}
                    color={isImage ? colors.primary[700] : colors.red[700]}
                  />
                </View>
                <View style={styles.fileInfo}>
                  <Text style={styles.fileName} numberOfLines={1}>
                    {selectedFile.name}
                  </Text>
                  <Text style={styles.fileSize}>
                    {selectedFile.size ? formatFileSize(selectedFile.size) : "Ready to upload"}
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.changeButton}
                  onPress={handlePickFile}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel="Choose a different file"
                >
                  <Text style={styles.changeText}>Change</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={clearFile}
                  disabled={busy}
                  hitSlop={{ top: 10, bottom: 10, left: 6, right: 10 }}
                  accessibilityRole="button"
                  accessibilityLabel="Remove file"
                >
                  <Ionicons name="close-circle" size={22} color={colors.gray[400]} />
                </TouchableOpacity>
              </View>
            </View>
          )}

          {!!fileError && (
            <View style={styles.errorRow} accessibilityLiveRegion="polite">
              <Ionicons name="alert-circle" size={14} color={colors.red[500]} />
              <Text style={styles.errorText}>{fileError}</Text>
            </View>
          )}
        </View>

        {/* ---------------- Document type ---------------- */}
        <View style={styles.section}>
          <Text style={styles.label}>
            Document type <Text style={styles.required}>*</Text>
          </Text>
          <View style={styles.typeGrid}>
            {DOCUMENT_TYPES.map((type) => {
              const active = documentType === type;
              return (
                <TouchableOpacity
                  key={type}
                  style={[styles.typeChip, active && styles.typeChipActive]}
                  onPress={() => setDocumentType(type)}
                  activeOpacity={0.8}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                >
                  {active && <Ionicons name="checkmark" size={15} color="#FFFFFF" />}
                  <Text style={[styles.typeText, active && styles.typeTextActive]}>
                    {type}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* ---------------- Description ---------------- */}
        <View style={styles.section}>
          <Text style={styles.label}>
            Description <Text style={styles.optional}>(optional)</Text>
          </Text>
          <TextInput
            style={[styles.textarea, descriptionFocused && styles.textareaFocused]}
            placeholder="Add a note for your reviewer"
            placeholderTextColor={colors.gray[400]}
            selectionColor={colors.navy[600]}
            value={description}
            onChangeText={setDescription}
            onFocus={() => setDescriptionFocused(true)}
            onBlur={() => setDescriptionFocused(false)}
            multiline
            numberOfLines={3}
            textAlignVertical="top"
          />
        </View>

        {/* ---------------- Required documents ---------------- */}
        {context.type !== "general" && context.required_documents && (
          <View style={styles.requiredCard}>
            <View style={styles.requiredHeader}>
              <Ionicons name="list-outline" size={18} color={colors.yellow[700]} />
              <Text style={styles.requiredTitle}>Required for this {context.type}</Text>
            </View>
            {context.required_documents.map((doc, index) => (
              <View key={index} style={styles.requiredItem}>
                <View style={styles.requiredBullet} />
                <Text style={styles.requiredText}>{doc}</Text>
              </View>
            ))}
          </View>
        )}

        {/* ---------------- Offline hint ---------------- */}
        <View style={styles.offlineHint}>
          <Ionicons name="cloud-offline-outline" size={18} color={colors.primary[700]} />
          <Text style={styles.offlineHintText}>
            No connection? Your upload is saved and sent automatically when you're back online.
          </Text>
        </View>
      </ScrollView>

      {/* ---------------- Action bar ---------------- */}
      <View style={styles.actionBar}>
        {!!missingHint && <Text style={styles.actionHint}>{missingHint}</Text>}
        <View style={styles.actions}>
          <TouchableOpacity
            style={[styles.actionButton, styles.cancelButton]}
            onPress={() => navigation.goBack()}
            disabled={busy}
            activeOpacity={0.8}
            accessibilityRole="button"
          >
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.actionButton,
              styles.uploadButton,
              !canSubmit && styles.uploadButtonDisabled,
            ]}
            onPress={handleUpload}
            disabled={!canSubmit}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityState={{ disabled: !canSubmit, busy }}
          >
            {busy ? (
              <>
                <ActivityIndicator color="#FFFFFF" size="small" />
                <Text style={styles.uploadText}>Uploading…</Text>
              </>
            ) : (
              <>
                <Ionicons name="cloud-upload-outline" size={20} color="#FFFFFF" />
                <Text style={styles.uploadText}>Upload</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
};

/* ------------------------------------------------------------------ */

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.gray[50] },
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
    paddingTop: spacing.md,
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
    lineHeight: 20,
    marginTop: 6,
  },

  /* Context */
  contextCard: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: -40,
    marginHorizontal: spacing.lg,
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: spacing.md,
    shadowColor: colors.navy[900],
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 20,
    elevation: 8,
  },
  contextIconWrap: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.gold[50],
    borderWidth: 1,
    borderColor: colors.gold[200],
    alignItems: "center",
    justifyContent: "center",
    marginRight: spacing.md,
  },
  contextText: { flex: 1 },
  contextTitle: {
    ...typography.body,
    color: colors.navy[900],
    fontWeight: "700",
  },
  contextSubtitle: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
    marginTop: 2,
  },

  /* Sections */
  section: { marginHorizontal: spacing.lg, marginTop: spacing.lg },
  label: {
    ...typography.bodySmall,
    color: colors.navy[700],
    fontWeight: "700",
    fontSize: 14,
    marginBottom: spacing.sm,
  },
  required: { color: colors.red[500] },
  optional: { color: colors.gray[400], fontWeight: "500" },

  /* Dropzone */
  dropzone: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.lg,
    borderRadius: 20,
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: colors.gold[200],
    backgroundColor: colors.gold[50],
  },
  dropzoneError: { borderColor: colors.red[500] },
  dropIconWrap: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.sm,
  },
  dropTitle: {
    ...typography.body,
    color: colors.navy[900],
    fontWeight: "700",
  },
  dropHint: {
    ...typography.caption,
    color: colors.gray[600],
    fontSize: 12,
    marginTop: 4,
  },

  /* Selected file */
  fileCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.gray[200],
    overflow: "hidden",
  },
  imagePreview: { width: "100%", height: 180, backgroundColor: colors.gray[100] },
  fileRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: spacing.md,
    gap: spacing.sm + 2,
  },
  fileIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  fileInfo: { flex: 1 },
  fileName: {
    ...typography.bodySmall,
    color: colors.navy[900],
    fontWeight: "700",
  },
  fileSize: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
    marginTop: 2,
  },
  changeButton: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: colors.gray[100],
  },
  changeText: {
    ...typography.caption,
    color: colors.navy[700],
    fontWeight: "700",
    fontSize: 12,
  },
  errorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 8,
  },
  errorText: {
    ...typography.caption,
    color: colors.red[500],
    fontSize: 12,
    flex: 1,
  },

  /* Type chips */
  typeGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  typeChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: colors.gray[200],
  },
  typeChipActive: {
    backgroundColor: colors.navy[600],
    borderColor: colors.navy[600],
  },
  typeText: {
    ...typography.bodySmall,
    color: colors.gray[600],
    fontWeight: "600",
    fontSize: 13,
  },
  typeTextActive: { color: "#FFFFFF" },

  /* Description */
  textarea: {
    ...typography.body,
    color: colors.navy[900],
    fontSize: 15,
    minHeight: 100,
    borderWidth: 1.5,
    borderColor: colors.gray[200],
    borderRadius: 14,
    paddingHorizontal: spacing.md,
    paddingTop: 14,
    paddingBottom: 14,
    backgroundColor: "#FFFFFF",
    textAlignVertical: "top",
  },
  textareaFocused: { borderColor: colors.navy[600] },

  /* Required docs */
  requiredCard: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
    backgroundColor: colors.yellow[50],
    borderWidth: 1,
    borderColor: colors.yellow[200],
    borderRadius: 16,
    padding: spacing.md,
  },
  requiredHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: spacing.sm,
  },
  requiredTitle: {
    ...typography.bodySmall,
    color: colors.yellow[700],
    fontWeight: "700",
  },
  requiredItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: 3,
  },
  requiredBullet: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.yellow[600],
  },
  requiredText: {
    ...typography.bodySmall,
    color: colors.yellow[700],
    flex: 1,
  },

  /* Offline */
  offlineHint: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
    backgroundColor: colors.primary[50],
    borderWidth: 1,
    borderColor: colors.primary[100],
    borderRadius: 14,
    padding: spacing.md,
  },
  offlineHintText: {
    ...typography.caption,
    color: colors.primary[700],
    fontSize: 12,
    lineHeight: 17,
    flex: 1,
  },

  /* Action bar */
  actionBar: {
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: colors.gray[200],
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm + 2,
    paddingBottom: Platform.OS === "ios" ? spacing.lg : spacing.md,
  },
  actionHint: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
    textAlign: "center",
    marginBottom: spacing.sm,
  },
  actions: { flexDirection: "row", gap: spacing.sm },
  actionButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    minHeight: 52,
    borderRadius: 14,
  },
  cancelButton: { flex: 1, backgroundColor: colors.gray[100] },
  cancelText: {
    ...typography.body,
    color: colors.gray[600],
    fontWeight: "700",
  },
  uploadButton: { flex: 2, backgroundColor: colors.navy[600] },
  uploadButtonDisabled: { opacity: 0.45 },
  uploadText: {
    ...typography.body,
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 16,
  },
});

export default DocumentUploadScreen;