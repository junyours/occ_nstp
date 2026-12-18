import {validLoginEmail} from "../../utils/loginFeedback";
// src/screens/auth/LoginScreen.tsx
import React, { useState, useRef, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Keyboard,
  TextInput,
  ActivityIndicator,
  Image,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
  LayoutChangeEvent,
} from "react-native";
import { useAuth } from "../../contexts/AuthContext";
import { colors, spacing, typography } from "../../styles";
import { Ionicons } from "@expo/vector-icons";

type Role = "student" | "faculty";

const LoginScreen: React.FC = ({ navigation }: any) => {
  const { login, isSigningIn } = useAuth();

  const [role, setRole] = useState<Role>("student");
  const [credential, setCredential] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ credential?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const passwordRef = useRef<TextInput>(null);
  const submitting = useRef(false);

  /* Sliding role indicator */
  const [toggleWidth, setToggleWidth] = useState(0);
  const slide = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(slide, {
      toValue: role === "student" ? 0 : 1,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [role, slide]);

  /* Entrance reveal for the card — runs once on mount */
  const reveal = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(reveal, {
      toValue: 1,
      duration: 450,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [reveal]);

  const isStudent = role === "student";

  const validate = () => {
    const next: { credential?: string; password?: string } = {};
    if (!credential.trim()) {
      next.credential = isStudent
        ? "Enter your Student ID"
        : "Enter your faculty email";
    }
    if (!isStudent && credential.trim() && !validLoginEmail(credential)) next.credential = "Enter a valid email address.";
    if (!password) next.password = "Enter your password";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleLogin = async () => {
    if (submitting.current || isSigningIn) return;
    setFormError(null);
    if (!validate()) return;
    Keyboard.dismiss();
    submitting.current = true;
    try {
      await login(credential, password, role);
    } catch (error: any) {
      setFormError(
        error?.message ||
          "We couldn't sign you in. Check your details and try again.",
      );
    } finally { submitting.current = false; }
  };

  const switchRole = (newRole: Role) => {
    if (submitting.current || isSigningIn || newRole === role) return;
    setRole(newRole);
    setCredential("");
    setPassword("");
    setErrors({});
    setFormError(null);
  };

  const onToggleLayout = (e: LayoutChangeEvent) =>
    setToggleWidth(e.nativeEvent.layout.width);

  const segmentWidth = Math.max((toggleWidth - 8) / 2, 0);

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <StatusBar barStyle="light-content" backgroundColor={colors.navy[900]} />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
        removeClippedSubviews={false}
      >
        {/* ---------------- Header ---------------- */}
        <View style={styles.header}>
          <View style={styles.logoRing}>
            <Image
              source={require("../../../assets/nstpLogo.png")}
              style={styles.logoImage}
              resizeMode="contain"
              accessibilityLabel="NSTP logo"
            />
          </View>
          <Text style={styles.title}>Welcome back</Text>
          <Text style={styles.subtitle}>
            Sign in to continue to your {isStudent ? "student" : "faculty"}{" "}
            account
          </Text>
        </View>

        {/* ---------------- Form card ---------------- */}
        <Animated.View
          style={[
            styles.card,
            {
              opacity: reveal,
              transform: [
                {
                  translateY: reveal.interpolate({
                    inputRange: [0, 1],
                    outputRange: [16, 0],
                  }),
                },
              ],
            },
          ]}
        >
          {/* Role switch */}
          <View
            style={styles.toggle}
            onLayout={onToggleLayout}
            accessibilityRole="tablist"
          >
            {toggleWidth > 0 && (
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.toggleIndicator,
                  {
                    width: segmentWidth,
                    transform: [
                      {
                        translateX: slide.interpolate({
                          inputRange: [0, 1],
                          outputRange: [0, segmentWidth],
                        }),
                      },
                    ],
                  },
                ]}
              />
            )}
            {(["student", "faculty"] as Role[]).map((r) => {
              const active = role === r;
              return (
                <TouchableOpacity
                  key={r}
                  style={styles.toggleOption}
                  onPress={() => switchRole(r)}
                  disabled={isSigningIn}
                  activeOpacity={0.8}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                >
                  <Ionicons
                    name={
                      r === "student"
                        ? active
                          ? "school"
                          : "school-outline"
                        : active
                        ? "briefcase"
                        : "briefcase-outline"
                    }
                    size={17}
                    color={active ? "#FFFFFF" : colors.gray[500]}
                  />
                  <Text
                    style={[styles.toggleText, active && styles.toggleTextActive]}
                  >
                    {r === "student" ? "Student" : "Faculty"}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Failed sign-in banner */}
          {!!formError && (
            <View style={styles.banner} accessibilityRole="alert" accessibilityLiveRegion="polite">
              <Ionicons name="warning" size={18} color={colors.red[500]} />
              <Text style={styles.bannerText}>{formError}</Text>
            </View>
          )}

          {/* ---------- Credential field ---------- */}
          <Text style={styles.fieldLabel}>
            {isStudent ? "Student ID" : "Email address"}
          </Text>
          <View
            style={[
              styles.inputRow,
              !!errors.credential && styles.inputRowError,
            ]}
          >
            <Ionicons
              name={isStudent ? "id-card-outline" : "mail-outline"}
              size={19}
              color={colors.gray[400]}
            />
            <TextInput
              editable={!isSigningIn}
              style={styles.input}
              placeholder={isStudent ? "e.g. STU-0006" : "name@nstp.edu"}
              placeholderTextColor={colors.gray[400]}
              selectionColor={colors.navy[600]}
              value={credential}
              onChangeText={(t) => {
                setCredential(t);
                if (errors.credential)
                  setErrors((p) => ({ ...p, credential: undefined }));
                if (formError) setFormError(null);
              }}
              keyboardType={isStudent ? "default" : "email-address"}
              autoCapitalize={isStudent ? "characters" : "none"}
              autoCorrect={false}
              autoComplete="off"
              textContentType="none"
              returnKeyType="next"
              onSubmitEditing={() => passwordRef.current?.focus()}
              blurOnSubmit={false}
            />
          </View>
          {!!errors.credential && (
            <View style={styles.errorRow}>
              <Ionicons
                name="alert-circle"
                size={13}
                color={colors.red[500]}
              />
              <Text style={styles.errorText}>{errors.credential}</Text>
            </View>
          )}

          {/* ---------- Password field ---------- */}
          <Text style={[styles.fieldLabel, styles.fieldLabelSpaced]}>
            Password
          </Text>
          <View
            style={[styles.inputRow, !!errors.password && styles.inputRowError]}
          >
            <Ionicons
              name="lock-closed-outline"
              size={19}
              color={colors.gray[400]}
            />
            <TextInput
              editable={!isSigningIn}
              ref={passwordRef}
              style={styles.input}
              placeholder="Enter your password"
              placeholderTextColor={colors.gray[400]}
              selectionColor={colors.navy[600]}
              value={password}
              onChangeText={(t) => {
                setPassword(t);
                if (errors.password)
                  setErrors((p) => ({ ...p, password: undefined }));
                if (formError) setFormError(null);
              }}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="off"
              textContentType="none"
              returnKeyType="go"
              onSubmitEditing={handleLogin}
            />
            <TouchableOpacity
              onPress={() => setShowPassword((s) => !s)}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              accessibilityRole="button"
              accessibilityLabel={
                showPassword ? "Hide password" : "Show password"
              }
            >
              <Ionicons
                name={showPassword ? "eye-off-outline" : "eye-outline"}
                size={20}
                color={colors.gray[400]}
              />
            </TouchableOpacity>
          </View>
          {!!errors.password && (
            <View style={styles.errorRow}>
              <Ionicons
                name="alert-circle"
                size={13}
                color={colors.red[500]}
              />
              <Text style={styles.errorText}>{errors.password}</Text>
            </View>
          )}

          {/* Forgot password */}
          {isStudent && (
            <TouchableOpacity
              style={styles.forgot}
              disabled={isSigningIn}
              onPress={() => navigation.navigate("ForgotPassword")}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="link"
            >
              <Text style={styles.forgotText}>Forgot password?</Text>
            </TouchableOpacity>
          )}

          {/* Primary action */}
          <TouchableOpacity
            style={[styles.button, isSigningIn && styles.buttonDisabled]}
            onPress={handleLogin}
            disabled={isSigningIn}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityState={{ disabled: isSigningIn, busy: isSigningIn }}
          >
            {isSigningIn ? (
              <>
                <ActivityIndicator color="#FFFFFF" size="small" />
                <Text style={styles.buttonText}>Signing in…</Text>
              </>
            ) : (
              <>
                <Text style={styles.buttonText}>
                  Sign in as {isStudent ? "student" : "faculty"}
                </Text>
                <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
              </>
            )}
          </TouchableOpacity>
        </Animated.View>

        {/* ---------------- Footer ---------------- */}
        <View style={styles.footer}>
          <Text style={styles.footerText}>
            By signing in, you agree to our Terms of Service.
          </Text>
          <Text style={styles.versionText}>NSTP App v1.0.0</Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.gray[100] },
  scrollContent: { flexGrow: 1, paddingBottom: spacing.xl },

  /* Header */
  header: {
    backgroundColor: colors.navy[900],
    alignItems: "center",
    paddingTop: Platform.OS === "ios" ? 72 : 56,
    paddingBottom: 80,
    paddingHorizontal: spacing.lg,
    borderBottomLeftRadius: 36,
    borderBottomRightRadius: 36,
  },
  logoRing: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: "#FFFFFF",
    borderWidth: 3,
    borderColor: colors.gold[200],
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    marginBottom: spacing.md,
  },
  logoImage: { width: 84, height: 84 },
  title: {
    ...typography.h2,
    color: "#FFFFFF",
    fontSize: 26,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
  subtitle: {
    ...typography.body,
    color: colors.gold[200],
    fontSize: 14,
    marginTop: 6,
    textAlign: "center",
  },

  /* Card */
  card: {
    marginTop: -48,
    marginHorizontal: spacing.lg,
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    padding: spacing.lg,
  },

  /* Role toggle */
  toggle: {
    flexDirection: "row",
    backgroundColor: colors.gray[100],
    borderRadius: 14,
    padding: 4,
    marginBottom: spacing.lg,
  },
  toggleIndicator: {
    position: "absolute",
    top: 4,
    left: 4,
    bottom: 4,
    borderRadius: 10,
    backgroundColor: colors.navy[600],
  },
  toggleOption: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 11,
  },
  toggleText: {
    ...typography.bodySmall,
    color: colors.gray[500],
    fontWeight: "600",
    fontSize: 14,
  },
  toggleTextActive: { color: "#FFFFFF" },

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

  /* Fields */
  fieldLabel: {
    ...typography.bodySmall,
    color: colors.navy[700],
    fontWeight: "600",
    fontSize: 13,
    marginBottom: 6,
  },
  fieldLabelSpaced: { marginTop: spacing.md },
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
  inputRowError: { borderColor: colors.red[500] },
  input: {
    ...typography.body,
    color: colors.navy[900],
    fontSize: 15,
    flex: 1,
    height: "100%",
  },
  errorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 6,
  },
  errorText: {
    ...typography.caption,
    color: colors.red[500],
    fontSize: 12,
  },

  /* Forgot */
  forgot: {
    alignSelf: "flex-end",
    marginTop: spacing.sm,
    marginBottom: spacing.md,
  },
  forgotText: {
    ...typography.bodySmall,
    color: colors.primary[500],
    fontWeight: "600",
    fontSize: 13,
  },

  /* Button */
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    height: 54,
    borderRadius: 14,
    backgroundColor: colors.navy[600],
    marginTop: spacing.xs,
  },
  buttonDisabled: { opacity: 0.6 },
  buttonText: {
    ...typography.body,
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 16,
  },

  /* Footer */
  footer: {
    alignItems: "center",
    marginTop: spacing.lg,
    paddingHorizontal: spacing.lg,
  },
  footerText: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
    textAlign: "center",
  },
  versionText: {
    ...typography.caption,
    color: colors.gray[400],
    fontSize: 11,
    marginTop: 4,
  },
});

export default LoginScreen;