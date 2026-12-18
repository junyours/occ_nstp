// src/screens/auth/ChangePasswordFirstLoginScreen.tsx
import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StatusBar,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../../contexts/AuthContext";
import { authApi } from "../../api/client";
import { colors, spacing, typography } from "../../styles";

const ChangePasswordFirstLoginScreen: React.FC = () => {
  const { user, clearMustChangePassword, logout } = useAuth();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const tooShort = newPassword.length > 0 && newPassword.length < 8;
  const mismatch =
    confirmPassword.length > 0 && newPassword !== confirmPassword;
  const sameAsOld =
    currentPassword.length > 0 &&
    newPassword.length > 0 &&
    currentPassword === newPassword;

  const canSubmit =
    currentPassword.length > 0 &&
    newPassword.length >= 8 &&
    newPassword === confirmPassword &&
    !sameAsOld &&
    !submitting;

  const handleSubmit = async () => {
    setFormError(null);

    if (!currentPassword) {
      setFormError("Enter your current password.");
      return;
    }
    if (newPassword.length < 8) {
      setFormError("New password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setFormError("Passwords do not match.");
      return;
    }
    if (sameAsOld) {
      setFormError(
        "New password must be different from your current password.",
      );
      return;
    }

    setSubmitting(true);
    try {
      await authApi.changePasswordFirstLogin(
        currentPassword,
        newPassword,
        confirmPassword,
      );
      clearMustChangePassword();
      Alert.alert("Success", "Your password has been updated.");
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        "Failed to change password.";
      setFormError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = () => {
    Alert.alert(
      "Sign out?",
      "You need to change your password before using the app. Sign out anyway?",
      [
        { text: "Stay", style: "cancel" },
        { text: "Sign out", style: "destructive", onPress: () => logout() },
      ],
    );
  };

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <StatusBar barStyle="light-content" />

      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={false}
      >
        <View style={styles.overscroll} pointerEvents="none" />

        {/* ---------- Header ---------- */}
        <View style={styles.header}>
          <View style={styles.headerIconWrap}>
            <Ionicons
              name="shield-checkmark"
              size={32}
              color={colors.navy[900]}
            />
          </View>
          <Text style={styles.title}>Set a new password</Text>
          <Text style={styles.subtitle}>
            Welcome{user?.first_name ? `, ${user.first_name}` : ""}! For your
            security, you must change your default password before continuing.
          </Text>
        </View>

        {/* ---------- Form ---------- */}
        <View style={styles.card}>
          {!!formError && (
            <View style={styles.banner}>
              <Ionicons name="warning" size={18} color={colors.red[500]} />
              <Text style={styles.bannerText}>{formError}</Text>
            </View>
          )}

          {/* ---------- Current password ---------- */}
          <Text style={styles.label}>Current password</Text>
          <View style={styles.inputRow}>
            <Ionicons
              name="lock-closed-outline"
              size={18}
              color={colors.gray[400]}
            />
            <TextInput
              style={styles.input}
              value={currentPassword}
              onChangeText={setCurrentPassword}
              placeholder="Enter your current (default) password"
              placeholderTextColor={colors.gray[400]}
              secureTextEntry={!showCurrent}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="off"
              textContentType="none"
            />
            <TouchableOpacity
              onPress={() => setShowCurrent((s) => !s)}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Ionicons
                name={showCurrent ? "eye-off-outline" : "eye-outline"}
                size={20}
                color={colors.gray[400]}
              />
            </TouchableOpacity>
          </View>
          <Text style={styles.hintText}>
            This is the password you just logged in with.
          </Text>

          {/* ---------- New password ---------- */}
          <Text style={[styles.label, styles.labelSpaced]}>New password</Text>
          <View style={styles.inputRow}>
            <Ionicons
              name="lock-closed-outline"
              size={18}
              color={colors.gray[400]}
            />
            <TextInput
              style={styles.input}
              value={newPassword}
              onChangeText={setNewPassword}
              placeholder="At least 6 characters"
              placeholderTextColor={colors.gray[400]}
              secureTextEntry={!showNew}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="off"
              textContentType="none"
            />
            <TouchableOpacity
              onPress={() => setShowNew((s) => !s)}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Ionicons
                name={showNew ? "eye-off-outline" : "eye-outline"}
                size={20}
                color={colors.gray[400]}
              />
            </TouchableOpacity>
          </View>
          {tooShort ? (
            <Text style={styles.errorText}>
              Too short — 6 characters minimum.
            </Text>
          ) : (
            <Text style={styles.hintText}>
              Use letters, numbers & symbols for a strong password.
            </Text>
          )}

          {/* ---------- Confirm password ---------- */}
          <Text style={[styles.label, styles.labelSpaced]}>
            Confirm new password
          </Text>
          <View style={styles.inputRow}>
            <Ionicons
              name="lock-closed-outline"
              size={18}
              color={colors.gray[400]}
            />
            <TextInput
              style={styles.input}
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              placeholder="Re-enter new password"
              placeholderTextColor={colors.gray[400]}
              secureTextEntry={!showConfirm}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="off"
              textContentType="none"
            />
            <TouchableOpacity
              onPress={() => setShowConfirm((s) => !s)}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Ionicons
                name={showConfirm ? "eye-off-outline" : "eye-outline"}
                size={20}
                color={colors.gray[400]}
              />
            </TouchableOpacity>
          </View>
          {mismatch && (
            <Text style={styles.errorText}>Passwords do not match.</Text>
          )}

          {sameAsOld && (
            <View style={styles.warnRow}>
              <Ionicons
                name="alert-circle"
                size={14}
                color={colors.yellow[700]}
              />
              <Text style={styles.warnText}>
                New password must differ from your current one.
              </Text>
            </View>
          )}

          {/* ---------- Submit ---------- */}
          <TouchableOpacity
            style={[
              styles.submitButton,
              !canSubmit && styles.submitButtonDisabled,
            ]}
            onPress={handleSubmit}
            disabled={!canSubmit}
            activeOpacity={0.85}
          >
            {submitting ? (
              <>
                <ActivityIndicator size="small" color="#FFFFFF" />
                <Text style={styles.submitText}>Saving…</Text>
              </>
            ) : (
              <>
                <Ionicons
                  name="checkmark-circle"
                  size={20}
                  color="#FFFFFF"
                />
                <Text style={styles.submitText}>Update password</Text>
              </>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.logoutLink}
            onPress={handleLogout}
            activeOpacity={0.7}
          >
            <Text style={styles.logoutText}>Sign out instead</Text>
          </TouchableOpacity>
        </View>

        {/* ---------- Tips ---------- */}
        <View style={styles.tipsCard}>
          <View style={styles.tipsHeader}>
            <Ionicons name="bulb-outline" size={18} color={colors.gold[700]} />
            <Text style={styles.tipsTitle}>Password tips</Text>
          </View>
          {[
            "Use at least 8 characters",
            "Mix letters, numbers & symbols",
            "Avoid using your name or birthday",
            "Don't reuse passwords from other apps",
          ].map((tip) => (
            <View key={tip} style={styles.tipItem}>
              <Ionicons
                name="checkmark-circle"
                size={14}
                color={colors.gold[700]}
              />
              <Text style={styles.tipText}>{tip}</Text>
            </View>
          ))}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.gray[50] },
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
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    paddingTop: Platform.OS === "ios" ? 72 : 56,
    paddingBottom: 72,
    borderBottomLeftRadius: 36,
    borderBottomRightRadius: 36,
  },
  headerIconWrap: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: colors.gold[50],
    borderWidth: 3,
    borderColor: colors.gold[200],
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.md,
  },
  title: {
    ...typography.h2,
    color: "#FFFFFF",
    fontSize: 24,
    fontWeight: "700",
    textAlign: "center",
  },
  subtitle: {
    ...typography.body,
    color: colors.gold[200],
    fontSize: 14,
    lineHeight: 20,
    marginTop: 8,
    textAlign: "center",
  },

  /* Card */
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    padding: spacing.lg,
    marginTop: -40,
    marginHorizontal: spacing.lg,
    borderWidth: 1,
    borderColor: colors.gray[200],
  },

  /* Banner */
  banner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: 12,
    padding: spacing.sm + 2,
    marginBottom: spacing.md,
  },
  bannerText: {
    ...typography.bodySmall,
    color: colors.red[500],
    fontSize: 13,
    lineHeight: 18,
    flex: 1,
  },

  /* Labels */
  label: {
    ...typography.bodySmall,
    color: colors.navy[700],
    fontWeight: "600",
    fontSize: 13,
    marginBottom: 6,
  },
  labelSpaced: { marginTop: spacing.md },

  /* Plain input row */
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    height: 52,
    borderWidth: 1,
    borderColor: colors.gray[200],
    borderRadius: 14,
    paddingHorizontal: spacing.md,
    backgroundColor: "#FFFFFF",
  },
  input: {
    ...typography.body,
    color: colors.navy[900],
    fontSize: 15,
    flex: 1,
    height: "100%",
  },

  /* Hints & errors */
  hintText: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
    marginTop: 6,
    lineHeight: 16,
  },
  errorText: {
    ...typography.caption,
    color: colors.red[500],
    fontSize: 12,
    marginTop: 6,
  },
  warnRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: spacing.sm,
  },
  warnText: {
    ...typography.caption,
    color: colors.yellow[700],
    fontSize: 12,
    flex: 1,
  },

  /* Submit */
  submitButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    height: 54,
    borderRadius: 14,
    backgroundColor: colors.navy[600],
    marginTop: spacing.lg,
  },
  submitButtonDisabled: { opacity: 0.45 },
  submitText: {
    ...typography.body,
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 16,
  },
  logoutLink: {
    alignItems: "center",
    paddingVertical: spacing.md,
  },
  logoutText: {
    ...typography.bodySmall,
    color: colors.gray[500],
    fontWeight: "600",
    fontSize: 13,
  },

  /* Tips */
  tipsCard: {
    backgroundColor: colors.gold[50],
    borderRadius: 16,
    padding: spacing.md,
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
    borderWidth: 1,
    borderColor: colors.gold[200],
  },
  tipsHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  tipsTitle: {
    ...typography.bodySmall,
    color: colors.gold[700],
    fontWeight: "700",
    fontSize: 14,
  },
  tipItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    paddingVertical: 3,
  },
  tipText: {
    ...typography.caption,
    color: colors.gray[700],
    fontSize: 12,
    lineHeight: 17,
    flex: 1,
  },
});

export default ChangePasswordFirstLoginScreen;