// src/screens/auth/ForgotPasswordScreen.tsx

import React, { useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { authApi } from "../../api/client";
import { colors, spacing, typography } from "../../styles";

const ForgotPasswordScreen = ({ navigation }: any) => {
  const submissionLock=useRef(false);
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [step, setStep] = useState<"email" | "otp" | "reset">("email");
  const [resetToken, setResetToken] = useState("");
  const [loading, setLoading] = useState(false);
  const [timer, setTimer] = useState(0);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;
    if (timer > 0) {
      interval = setInterval(() => {
        setTimer((prev) => prev - 1);
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [timer]);

  const handleSendOtp = async () => {
    if (!email) {
      Alert.alert("Error", "Please enter your email address");
      return;
    }
    if(submissionLock.current)return;submissionLock.current=true;
    setLoading(true);
    try {
      const sent=await authApi.sendOtp(email.trim().toLowerCase());
      Alert.alert("Email recovery", sent.message||"If the email matches your account, an OTP will be sent.");
      setEmail(email.trim().toLowerCase());setOtp("");setResetToken("");
      setStep("otp");
      setTimer(60);
    } catch (err: any) {
      Alert.alert("Error", Object.values(err?.response?.data?.errors??{}).flat().join(" ")||err?.response?.data?.message||err.message||"Failed to send OTP");
    } finally {
      submissionLock.current=false;setLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (otp.length < 6) {
      Alert.alert("Error", "Please enter a valid 6-digit OTP");
      return;
    }
    if(submissionLock.current)return;submissionLock.current=true;
    setLoading(true);
    try {
      const response = await authApi.verifyOtp(email, otp);
      setResetToken(response.data.reset_token);
      Alert.alert("Success", "OTP verified! Set your new password.");
      setStep("reset");
    } catch (err: any) {
      Alert.alert("Error", err?.response?.data?.message||err.message||"Invalid OTP");
    } finally {
      submissionLock.current=false;setLoading(false);
    }
  };

  const handleResetPassword = async () => {
    if (newPassword.length < 8) {
      Alert.alert("Error", "Password must be at least 8 characters");
      return;
    }
    if (newPassword !== confirmPassword) {
      Alert.alert("Error", "Passwords do not match");
      return;
    }
    if(submissionLock.current)return;submissionLock.current=true;
    setLoading(true);
    try {
      await authApi.resetPassword(email, resetToken, newPassword, confirmPassword);
      Alert.alert(
        "Success",
        "Password reset successfully! Please login with your new password.",
        [{ text: "OK", onPress: () => navigation.navigate("Login") }]
      );
    } catch (err: any) {
      Alert.alert("Error", err.message || "Failed to reset password");
    } finally {
      submissionLock.current=false;setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (timer > 0) return;
    if(submissionLock.current)return;submissionLock.current=true;
    setLoading(true);
    try {
      await authApi.resendOtp(email);
      Alert.alert("Success", "New OTP sent!");
      setTimer(60);
    } catch (err: any) {
      Alert.alert("Error", err.message || "Failed to resend OTP");
    } finally {
      submissionLock.current=false;setLoading(false);
    }
  };

  const renderStep = () => {
    switch (step) {
      case "email":
        return (
          <View style={styles.stepContainer}>
            <Text style={{color:colors.gray[600],marginBottom:12}}>Wrong email or no access to Gmail? Ask Super Admin to verify your identity and reset your account password.</Text>
            <View style={styles.inputContainer}>
              <Text style={styles.label}>
                Email Address <Text style={styles.required}>*</Text>
              </Text>
              <View style={styles.inputWrapper}>
                <Ionicons
                  name="mail-outline"
                  size={18}
                  color={colors.gray[400]}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={styles.input}
                  value={email}
                  onChangeText={setEmail}
                  placeholder="Enter your email"
                  placeholderTextColor={colors.gray[400]}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  editable={!loading}
                />
              </View>
            </View>

            <TouchableOpacity
              style={[styles.primaryButton, loading && styles.buttonDisabled]}
              onPress={handleSendOtp}
              disabled={loading}
              activeOpacity={0.85}
            >
              {loading ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <Text style={styles.primaryButtonText}>Send OTP</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => navigation.goBack()}
              style={styles.backButton}
              activeOpacity={0.7}
            >
              <Ionicons name="arrow-back" size={16} color={colors.gray[500]} />
              <Text style={styles.backButtonText}>Back to Login</Text>
            </TouchableOpacity>
          </View>
        );

      case "otp":
        return (
          <View style={styles.stepContainer}>
            <View style={styles.infoCard}>
              <Ionicons name="mail" size={20} color={colors.primary[600]} />
              <Text style={styles.infoText}>
                Enter the 6-digit code sent to{" "}
                <Text style={styles.infoHighlight}>{email}</Text>
              </Text>
            </View>

            <View style={styles.inputContainer}>
              <Text style={styles.label}>Verification Code</Text>
              <TextInput
                style={[styles.inputWrapper, styles.otpInput]}
                value={otp}
                onChangeText={(text) => setOtp(text.replace(/\D/g, "").slice(0, 6))}
                placeholder="000000"
                placeholderTextColor={colors.gray[400]}
                keyboardType="numeric"
                maxLength={6}
                editable={!loading}
              />
            </View>

            <TouchableOpacity
              style={[
                styles.primaryButton,
                (loading || otp.length < 6) && styles.buttonDisabled,
              ]}
              onPress={handleVerifyOtp}
              disabled={loading || otp.length < 6}
              activeOpacity={0.85}
            >
              {loading ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <Text style={styles.primaryButtonText}>Verify OTP</Text>
              )}
            </TouchableOpacity>

            <View style={styles.rowButtons}>
              <TouchableOpacity
                onPress={() => setStep("email")}
                style={styles.textButton}
                activeOpacity={0.7}
              >
                <Ionicons name="arrow-back" size={14} color={colors.primary[600]} />
                <Text style={styles.textButtonText}>Change Email</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleResendOtp}
                disabled={timer > 0 || loading}
                style={styles.textButton}
                activeOpacity={0.7}
              >
                <Text
                  style={[
                    styles.textButtonText,
                    timer > 0 && styles.textButtonDisabled,
                  ]}
                >
                  {timer > 0 ? `Resend in ${timer}s` : "Resend OTP"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        );

      case "reset":
        return (
          <View style={styles.stepContainer}>
            <View style={styles.inputContainer}>
              <Text style={styles.label}>
                New Password <Text style={styles.required}>*</Text>
              </Text>
              <View style={styles.inputWrapper}>
                <Ionicons
                  name="lock-closed-outline"
                  size={18}
                  color={colors.gray[400]}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={[styles.input, styles.passwordInput]}
                  value={newPassword}
                  onChangeText={setNewPassword}
                  placeholder="Enter new password"
                  placeholderTextColor={colors.gray[400]}
                  secureTextEntry={!showPassword}
                  editable={!loading}
                />
                <TouchableOpacity
                  onPress={() => setShowPassword(!showPassword)}
                  style={styles.eyeButton}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Ionicons
                    name={showPassword ? "eye-off-outline" : "eye-outline"}
                    size={20}
                    color={colors.gray[400]}
                  />
                </TouchableOpacity>
              </View>
              <Text style={styles.hintText}>Minimum 6 characters</Text>
            </View>

            <View style={styles.inputContainer}>
              <Text style={styles.label}>
                Confirm Password <Text style={styles.required}>*</Text>
              </Text>
              <View style={styles.inputWrapper}>
                <Ionicons
                  name="lock-closed-outline"
                  size={18}
                  color={colors.gray[400]}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={styles.input}
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  placeholder="Confirm new password"
                  placeholderTextColor={colors.gray[400]}
                  secureTextEntry={!showPassword}
                  editable={!loading}
                />
              </View>
            </View>

            <TouchableOpacity
              style={[
                styles.primaryButton,
                (loading || newPassword.length < 8 || newPassword !== confirmPassword) &&
                  styles.buttonDisabled,
              ]}
              onPress={handleResetPassword}
              disabled={
                loading || newPassword.length < 8 || newPassword !== confirmPassword
              }
              activeOpacity={0.85}
            >
              {loading ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <Text style={styles.primaryButtonText}>Reset Password</Text>
              )}
            </TouchableOpacity>
          </View>
        );
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Header */}
          <View style={styles.header}>
            <TouchableOpacity
              style={styles.backHeaderButton}
              onPress={() => navigation.goBack()}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="arrow-back" size={24} color={colors.navy[900]} />
            </TouchableOpacity>

            <View style={styles.iconContainer}>
              <Ionicons name="lock-closed" size={32} color={colors.gold[700]} />
            </View>
            <Text style={styles.title}>Reset Password</Text>
            <Text style={styles.subtitle}>
              {step === "email" && "Enter your email to receive an OTP"}
              {step === "otp" && "Enter the OTP sent to your email"}
              {step === "reset" && "Set your new password"}
            </Text>
          </View>

          {renderStep()}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.gray[50],
  },
  container: {
    flex: 1,
    backgroundColor: colors.gray[50],
  },
  scrollContent: {
    flexGrow: 1,
    padding: spacing.lg,
    paddingTop: spacing.md,
  },
  header: {
    alignItems: "center",
    marginBottom: spacing.lg,
    paddingTop: spacing.md,
  },
  backHeaderButton: {
    position: "absolute",
    top: 0,
    left: 0,
    padding: 8,
  },
  iconContainer: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: colors.gold[50],
    borderWidth: 2,
    borderColor: colors.gold[200],
    justifyContent: "center",
    alignItems: "center",
    marginBottom: spacing.md,
  },
  title: {
    ...typography.h2,
    color: colors.navy[900],
    marginBottom: 4,
  },
  subtitle: {
    ...typography.bodySmall,
    color: colors.gray[500],
    textAlign: "center",
  },
  stepContainer: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.gray[200],
    shadowColor: colors.navy[900],
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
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
  inputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1.5,
    borderColor: colors.gray[200],
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: spacing.md,
    minHeight: 50,
  },
  inputIcon: {
    marginRight: spacing.sm,
  },
  input: {
    flex: 1,
    ...typography.body,
    color: colors.navy[900],
    fontSize: 15,
    paddingVertical: spacing.sm,
  },
  passwordInput: {
    paddingRight: spacing.xl,
  },
  eyeButton: {
    position: "absolute",
    right: spacing.md,
  },
  otpInput: {
    fontSize: 28,
    textAlign: "center",
    letterSpacing: 8,
    fontWeight: "bold",
    paddingVertical: spacing.md,
    paddingHorizontal: 0,
  },
  hintText: {
    ...typography.caption,
    color: colors.gray[400],
    marginTop: 4,
  },
  infoCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.primary[50],
    borderRadius: 12,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.primary[100],
  },
  infoText: {
    ...typography.bodySmall,
    color: colors.primary[700],
    flex: 1,
  },
  infoHighlight: {
    fontWeight: "700",
  },
  primaryButton: {
    backgroundColor: colors.navy[600],
    paddingVertical: spacing.md,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 52,
    marginTop: spacing.sm,
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  primaryButtonText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
  },
  backButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: spacing.md,
    paddingVertical: spacing.sm,
  },
  backButtonText: {
    ...typography.bodySmall,
    color: colors.gray[500],
    fontWeight: "500",
  },
  rowButtons: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: spacing.md,
  },
  textButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: spacing.sm,
  },
  textButtonText: {
    ...typography.bodySmall,
    color: colors.primary[600],
    fontWeight: "600",
  },
  textButtonDisabled: {
    color: colors.gray[400],
  },
});

export default ForgotPasswordScreen;
