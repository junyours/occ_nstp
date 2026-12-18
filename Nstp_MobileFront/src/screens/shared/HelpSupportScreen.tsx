// src/screens/shared/HelpSupportScreen.tsx
import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Platform,
  StatusBar,
  Linking,
  LayoutAnimation,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, typography } from "../../styles";

type IconName = keyof typeof Ionicons.glyphMap;

interface FAQ {
  id: string;
  question: string;
  answer: string;
}

const FAQS: FAQ[] = [
  {
    id: "face-reg",
    question: "How do I register my face for attendance?",
    answer:
      "Go to your Profile → Quick Navigation → Face Registration. You'll need to capture 3 poses: front, left, and right. Make sure you're in a well-lit area and remove glasses or masks. The entire process takes less than a minute.",
  },
  {
    id: "attendance",
    question: "Why can't I check in to my attendance?",
    answer:
      "Common reasons: (1) No active session — wait for your instructor to start one; (2) You're outside the venue's geofence radius; (3) Your face hasn't been registered yet; (4) Location permissions are disabled. Check the attendance card on your Class Detail screen for the specific reason.",
  },
  {
    id: "hours",
    question: "How are training hours counted?",
    answer:
      "Training hours are credited when you successfully check in to attendance sessions and registered activities. Each session/activity awards the hours specified by your instructor. You can track your progress on the Dashboard or Status screen.",
  },
  {
    id: "documents",
    question: "My document was rejected — what now?",
    answer:
      "Open the Documents screen, find the rejected document, and tap 'Upload again'. The rejection reason will be shown so you can fix it. Accepted formats: PDF, JPG, PNG (max 5 MB).",
  },
  {
    id: "offline",
    question: "The app says I'm offline — what happens to my data?",
    answer:
      "No worries! Any uploads, registrations, or profile changes you make while offline are queued and synced automatically when your connection returns. You'll see a banner at the top showing pending items.",
  },
  {
    id: "certificate",
    question: "When will I receive my certificate?",
    answer:
      "Certificates are issued by your NSTP coordinator once you've completed all requirements (90 training hours, approved documents, and eligibility confirmation). You'll get a notification when one is available, and it will appear in My Certificates.",
  },
  {
    id: "component",
    question: "Can I change my NSTP component?",
    answer:
      "Yes, via the Component Change screen. Submit a request with a valid reason — your coordinator will review it. Note: requests take 3–5 business days and are only allowed once per semester.",
  },
  {
    id: "password",
    question: "I forgot my password. How do I reset it?",
    answer:
      "On the login screen, tap 'Forgot password?' and enter your registered email. We'll send a 6-digit OTP. Enter it, then set a new password. The code expires after 10 minutes.",
  },
];

const CONTACT_CHANNELS: {
  icon: IconName;
  label: string;
  value: string;
  color: string;
  bg: string;
  action: () => void;
}[] = [
  {
    icon: "mail-outline",
    label: "Email support",
    value: "support@nstp.edu",
    color: colors.primary[700],
    bg: colors.primary[100],
    action: () => Linking.openURL("mailto:support@nstp.edu").catch(() => {}),
  },
  {
    icon: "call-outline",
    label: "Call the office",
    value: "(02) 8123-4567",
    color: colors.green[700],
    bg: colors.green[100],
    action: () => Linking.openURL("tel:+6328123456").catch(() => {}),
  },
];

const HelpSupportScreen: React.FC = () => {
  const [expanded, setExpanded] = useState<string | null>(null);

  const toggle = (id: string) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpanded((prev) => (prev === id ? null : id));
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.overscroll} pointerEvents="none" />

        {/* ---------------- Header ---------------- */}
        <View style={styles.header}>
          <View style={styles.headerIconWrap}>
            <Ionicons name="help-circle" size={32} color={colors.navy[900]} />
          </View>
          <Text style={styles.title}>Help & Support</Text>
          <Text style={styles.subtitle}>
            Answers to common questions and ways to reach us
          </Text>
        </View>

        {/* ---------------- Contact channels ---------------- */}
        <View style={styles.contactCard}>
          <Text style={styles.blockTitle}>Get in touch</Text>
          {CONTACT_CHANNELS.map((channel, index) => (
            <TouchableOpacity
              key={channel.label}
              style={[
                styles.contactRow,
                index === CONTACT_CHANNELS.length - 1 && styles.contactRowLast,
              ]}
              onPress={channel.action}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel={`${channel.label}: ${channel.value}`}
            >
              <View
                style={[styles.contactIconWrap, { backgroundColor: channel.bg }]}
              >
                <Ionicons name={channel.icon} size={20} color={channel.color} />
              </View>
              <View style={styles.contactBody}>
                <Text style={styles.contactLabel}>{channel.label}</Text>
                <Text style={styles.contactValue}>{channel.value}</Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={colors.gray[400]}
              />
            </TouchableOpacity>
          ))}
        </View>

        {/* ---------------- FAQ ---------------- */}
        <View style={styles.faqSection}>
          <View style={styles.faqHeader}>
            <View style={styles.faqHeaderIconWrap}>
              <Ionicons
                name="chatbubbles-outline"
                size={16}
                color={colors.gold[700]}
              />
            </View>
            <Text style={styles.faqHeaderText}>Frequently asked questions</Text>
          </View>

          {FAQS.map((faq, index) => {
            const isOpen = expanded === faq.id;
            return (
              <View
                key={faq.id}
                style={[
                  styles.faqCard,
                  isOpen && styles.faqCardOpen,
                  index === 0 && styles.faqCardFirst,
                ]}
              >
                <TouchableOpacity
                  style={styles.faqQuestion}
                  onPress={() => toggle(faq.id)}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: isOpen }}
                >
                  <Text style={styles.faqQuestionText}>{faq.question}</Text>
                  <Ionicons
                    name={isOpen ? "remove-circle-outline" : "add-circle-outline"}
                    size={22}
                    color={isOpen ? colors.primary[600] : colors.gray[400]}
                  />
                </TouchableOpacity>

                {isOpen && (
                  <View style={styles.faqAnswerWrap}>
                    <Text style={styles.faqAnswer}>{faq.answer}</Text>
                  </View>
                )}
              </View>
            );
          })}
        </View>

        {/* ---------------- Still need help ---------------- */}
        <View style={styles.stillNeedHelp}>
          <View style={styles.stillNeedIconWrap}>
            <Ionicons
              name="headset-outline"
              size={26}
              color={colors.navy[600]}
            />
          </View>
          <Text style={styles.stillNeedTitle}>Still need help?</Text>
          <Text style={styles.stillNeedText}>
            Our support team is happy to assist. Reach out to us at{" "}
            <Text style={styles.stillNeedHighlight}>support@nstp.edu</Text> and
            we'll get back to you within 1–2 business days.
          </Text>
        </View>
      </ScrollView>
    </View>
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

  /* Header */
  header: {
    backgroundColor: colors.navy[900],
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    paddingTop: Platform.OS === "ios" ? 64 : 48,
    paddingBottom: 72,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
  headerIconWrap: {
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
    marginTop: 6,
    textAlign: "center",
  },

  /* Contact card */
  contactCard: {
    marginTop: -40,
    marginHorizontal: spacing.lg,
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.gray[200],
    shadowColor: colors.navy[900],
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 20,
    elevation: 8,
  },
  blockTitle: {
    ...typography.caption,
    color: colors.gray[500],
    fontWeight: "700",
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 0.6,
    marginBottom: spacing.sm,
  },
  contactRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.sm + 2,
    borderBottomWidth: 1,
    borderBottomColor: colors.gray[100],
  },
  contactRowLast: { borderBottomWidth: 0 },
  contactIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
  },
  contactBody: { flex: 1 },
  contactLabel: {
    ...typography.body,
    color: colors.navy[900],
    fontWeight: "700",
  },
  contactValue: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
    marginTop: 2,
  },

  /* FAQ */
  faqSection: { marginTop: spacing.lg, paddingHorizontal: spacing.lg },
  faqHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  faqHeaderIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.gold[50],
    alignItems: "center",
    justifyContent: "center",
  },
  faqHeaderText: {
    ...typography.h3,
    color: colors.navy[900],
    fontWeight: "700",
    fontSize: 16,
  },

  faqCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.gray[200],
    marginTop: spacing.sm,
    overflow: "hidden",
  },
  faqCardFirst: { marginTop: 0 },
  faqCardOpen: {
    borderColor: colors.primary[200],
    backgroundColor: colors.primary[50],
  },
  faqQuestion: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    padding: spacing.md,
  },
  faqQuestionText: {
    ...typography.body,
    color: colors.navy[900],
    fontWeight: "700",
    flex: 1,
    lineHeight: 21,
  },
  faqAnswerWrap: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
    paddingTop: 0,
  },
  faqAnswer: {
    ...typography.bodySmall,
    color: colors.gray[700],
    lineHeight: 20,
  },

  /* Still need help */
  stillNeedHelp: {
    alignItems: "center",
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
    backgroundColor: colors.gold[50],
    borderWidth: 1,
    borderColor: colors.gold[200],
    borderRadius: 20,
    padding: spacing.lg,
  },
  stillNeedIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.sm,
  },
  stillNeedTitle: {
    ...typography.h3,
    color: colors.navy[900],
    fontWeight: "700",
    fontSize: 16,
  },
  stillNeedText: {
    ...typography.bodySmall,
    color: colors.gray[600],
    textAlign: "center",
    lineHeight: 20,
    marginTop: spacing.xs,
  },
  stillNeedHighlight: {
    color: colors.primary[600],
    fontWeight: "700",
  },
});

export default HelpSupportScreen;