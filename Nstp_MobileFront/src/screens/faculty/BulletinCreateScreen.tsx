// src/screens/faculty/BulletinCreateScreen.tsx
import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Switch,
  TextInput,
  ActivityIndicator,
} from "react-native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api/client";
import { colors, spacing, typography } from "../../styles";

// Format a Date as "YYYY-MM-DD HH:mm:ss" using LOCAL time (not UTC).
const toLocalDateTimeString = (d: Date) => {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
  );
};

// Accepts "YYYY-MM-DD" (adds the given time) or a full datetime; returns null if invalid.
const normalizeDateInput = (value: string, defaultTime: string) => {
  const v = value.trim();
  if (!v) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return `${v} ${defaultTime}`;
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/.test(v))
    return v.replace("T", " ");
  return null;
};

interface BulletinCreateScreenProps {
  route?: {
    params?: {
      id?: number;
    };
  };
  navigation: any;
}

const BulletinCreateScreen: React.FC<BulletinCreateScreenProps> = ({
  route,
  navigation,
}) => {
  const editingId = route?.params?.id;
  const queryClient = useQueryClient();
  const [formData, setFormData] = useState({
    title: "",
    content: "",
    category: "general",
    target_audience: "all",
    display_from: "",
    display_until: "",
    is_featured: false,
  });

  const invalidateBulletinQueries = () => {
    // Refresh every cache that shows bulletins
    queryClient.invalidateQueries({ queryKey: ["bulletin"] });
    queryClient.invalidateQueries({ queryKey: ["faculty", "announcements"] });
  };

  const createMutation = useMutation({
    mutationFn: async (data: any) => {
      const response = await api.post("/faculty/announcements", data);
      return response.data;
    },
    onSuccess: () => {
      invalidateBulletinQueries();
      Alert.alert("Success", "Bulletin created successfully!", [
        { text: "OK", onPress: () => navigation.goBack() },
      ]);
    },
    onError: (error: any) => {
      Alert.alert(
        "Error",
        error.response?.data?.message || "Failed to create bulletin",
      );
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: number; data: any }) => {
      const response = await api.put(`/faculty/announcements/${id}`, data);
      return response.data;
    },
    onSuccess: () => {
      invalidateBulletinQueries();
      Alert.alert("Success", "Bulletin updated successfully!", [
        { text: "OK", onPress: () => navigation.goBack() },
      ]);
    },
    onError: (error: any) => {
      Alert.alert(
        "Error",
        error.response?.data?.message || "Failed to update bulletin",
      );
    },
  });

  const handleSubmit = () => {
    if (!formData.title.trim()) {
      Alert.alert("Error", "Please enter a title");
      return;
    }

    if (!formData.content.trim()) {
      Alert.alert("Error", "Please enter content");
      return;
    }

    const displayFrom = normalizeDateInput(formData.display_from, "00:00:00");
    const displayUntil = normalizeDateInput(formData.display_until, "23:59:59");

    if (displayFrom === null || displayUntil === null) {
      Alert.alert("Error", "Dates must be in YYYY-MM-DD format");
      return;
    }

    if (displayFrom && displayUntil && displayUntil <= displayFrom) {
      Alert.alert("Error", "Display Until must be after Display From");
      return;
    }

    const payload = {
      ...formData,
      display_from: displayFrom || toLocalDateTimeString(new Date()),
      display_until: displayUntil || null,
      is_featured: Boolean(formData.is_featured),
    };

    if (editingId) {
      updateMutation.mutate({ id: editingId, data: payload });
    } else {
      createMutation.mutate(payload);
    }
  };

  const categories = [
    { key: "general", label: "General" },
    { key: "academic", label: "Academic" },
    { key: "event", label: "Event" },
    { key: "announcement", label: "Announcement" },
    { key: "policy", label: "Policy" },
    { key: "memo", label: "Memo" },
  ];

  const audiences = [
    { key: "all", label: "All Users" },
    { key: "students", label: "Students" },
    { key: "faculty", label: "Faculty" },
    { key: "cwts", label: "CWTS" },
    { key: "rotc", label: "ROTC" },
    { key: "lts", label: "LTS" },
  ];

  const isSubmitting = createMutation.isPending || updateMutation.isPending;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>
        {editingId ? "Edit Bulletin" : "Create Bulletin"}
      </Text>

      <View style={styles.formCard}>
        {/* Title */}
        <View style={styles.inputContainer}>
          <Text style={styles.label}>
            Title <Text style={styles.required}>*</Text>
          </Text>
          <TextInput
            style={styles.input}
            placeholder="Enter bulletin title"
            placeholderTextColor={colors.gray[400]}
            value={formData.title}
            onChangeText={(text) => setFormData({ ...formData, title: text })}
            editable={!isSubmitting}
          />
        </View>

        {/* Content */}
        <View style={styles.inputContainer}>
          <Text style={styles.label}>
            Content <Text style={styles.required}>*</Text>
          </Text>
          <TextInput
            style={[styles.input, styles.textarea]}
            placeholder="Write your bulletin content here..."
            placeholderTextColor={colors.gray[400]}
            value={formData.content}
            onChangeText={(text) => setFormData({ ...formData, content: text })}
            multiline
            numberOfLines={6}
            textAlignVertical="top"
            editable={!isSubmitting}
          />
        </View>

        {/* Category */}
        <View style={styles.inputContainer}>
          <Text style={styles.label}>Category</Text>
          <View style={styles.optionsGrid}>
            {categories.map((cat) => (
              <TouchableOpacity
                key={cat.key}
                style={[
                  styles.optionChip,
                  formData.category === cat.key && styles.optionChipActive,
                ]}
                onPress={() => setFormData({ ...formData, category: cat.key })}
                disabled={isSubmitting}
              >
                <Text
                  style={[
                    styles.optionText,
                    formData.category === cat.key && styles.optionTextActive,
                  ]}
                >
                  {cat.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Target Audience */}
        <View style={styles.inputContainer}>
          <Text style={styles.label}>Target Audience</Text>
          <View style={styles.optionsGrid}>
            {audiences.map((aud) => (
              <TouchableOpacity
                key={aud.key}
                style={[
                  styles.optionChip,
                  formData.target_audience === aud.key &&
                    styles.optionChipActive,
                ]}
                onPress={() =>
                  setFormData({ ...formData, target_audience: aud.key })
                }
                disabled={isSubmitting}
              >
                <Text
                  style={[
                    styles.optionText,
                    formData.target_audience === aud.key &&
                      styles.optionTextActive,
                  ]}
                >
                  {aud.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Display Dates */}
        <View style={styles.row}>
          <View style={styles.halfField}>
            <Text style={styles.label}>Display From</Text>
            <TextInput
              style={styles.input}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={colors.gray[400]}
              value={formData.display_from}
              onChangeText={(text) =>
                setFormData({ ...formData, display_from: text })
              }
              editable={!isSubmitting}
            />
          </View>
          <View style={styles.halfField}>
            <Text style={styles.label}>Display Until</Text>
            <TextInput
              style={styles.input}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={colors.gray[400]}
              value={formData.display_until}
              onChangeText={(text) =>
                setFormData({ ...formData, display_until: text })
              }
              editable={!isSubmitting}
            />
          </View>
        </View>

        {/* Featured Switch */}
        <View style={styles.featuredContainer}>
          <Text style={styles.featuredLabel}>⭐ Featured Bulletin</Text>
          <Switch
            value={formData.is_featured}
            onValueChange={(value) =>
              setFormData({ ...formData, is_featured: value })
            }
            trackColor={{ false: colors.gray[300], true: colors.gold[500] }}
            disabled={isSubmitting}
          />
        </View>
      </View>

      {/* Actions */}
      <View style={styles.actions}>
        <TouchableOpacity
          style={[styles.actionButton, styles.cancelButton]}
          onPress={() => navigation.goBack()}
          disabled={isSubmitting}
        >
          <Text style={styles.cancelButtonText}>Cancel</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.actionButton, styles.submitButton]}
          onPress={handleSubmit}
          disabled={isSubmitting}
        >
          {isSubmitting ? (
            <ActivityIndicator color="#FFFFFF" size="small" />
          ) : (
            <Text style={styles.submitButtonText}>
              {editingId ? "Update" : "Publish"}
            </Text>
          )}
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
  content: {
    padding: spacing.lg,
    paddingBottom: spacing.xl,
  },
  title: {
    ...typography.h2,
    color: colors.navy[900],
    marginBottom: spacing.lg,
  },
  formCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: spacing.lg,
    marginBottom: spacing.lg,
    borderWidth: 1,
    borderColor: colors.gray[200],
  },
  inputContainer: {
    marginBottom: spacing.md,
  },
  label: {
    ...typography.bodySmall,
    fontWeight: "600",
    color: colors.navy[700],
    marginBottom: spacing.xs,
  },
  required: {
    color: colors.red[500],
  },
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
    minHeight: 120,
    textAlignVertical: "top",
  },
  optionsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  optionChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: 20,
    backgroundColor: colors.gray[100],
    borderWidth: 1,
    borderColor: "transparent",
  },
  optionChipActive: {
    backgroundColor: colors.navy[600],
    borderColor: colors.navy[600],
  },
  optionText: {
    ...typography.caption,
    color: colors.gray[600],
    fontWeight: "500",
  },
  optionTextActive: {
    color: "#FFFFFF",
  },
  row: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  halfField: {
    flex: 1,
  },
  featuredContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.gray[100],
  },
  featuredLabel: {
    ...typography.body,
    color: colors.navy[900],
    fontWeight: "500",
  },
  actions: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  actionButton: {
    flex: 1,
    paddingVertical: spacing.md,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 50,
  },
  cancelButton: {
    backgroundColor: colors.gray[100],
  },
  cancelButtonText: {
    ...typography.body,
    color: colors.gray[600],
    fontWeight: "600",
  },
  submitButton: {
    backgroundColor: colors.navy[600],
  },
  submitButtonText: {
    ...typography.body,
    color: "#FFFFFF",
    fontWeight: "600",
  },
});

export default BulletinCreateScreen;