// src/screens/shared/PrivacyPolicyScreen.tsx
import React from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Platform,
  StatusBar,
  Linking,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, typography } from "../../styles";

type IconName = keyof typeof Ionicons.glyphMap;

interface Section {
  icon: IconName;
  title: string;
  body: string;
  bullets?: string[];
}

const LAST_UPDATED = "January 2025";

const SECTIONS: Section[] = [
  {
    icon: "information-circle-outline",
    title: "1. Introduction",
    body:
      "The National Service Training Program (NSTP) Management System is committed to protecting your privacy. This Privacy Policy explains how we collect, use, disclose, and safeguard your information when you use our mobile application and related services.",
  },
  {
    icon: "albums-outline",
    title: "2. Information We Collect",
    body:
      "We collect information that you provide directly to us, as well as information generated through your use of the app:",
    bullets: [
      "Personal identification: name, student ID, email, contact number",
      "Academic information: course, year level, section, NSTP component",
      "Biometric data: facial embeddings for attendance verification",
      "Location data: GPS coordinates during activity check-ins",
      "Documents: certificates, waivers, and other submitted files",
      "Usage data: activity logs, attendance records, and app interactions",
    ],
  },
  {
    icon: "eye-outline",
    title: "3. How We Use Your Information",
    body:
      "Your information is used strictly for NSTP-related purposes:",
    bullets: [
      "Verifying your identity during attendance check-ins",
      "Tracking your training hours and completion progress",
      "Processing document submissions and certificate issuance",
      "Sending important announcements and notifications",
      "Generating reports for NSTP coordinators and administrators",
      "Ensuring the security and integrity of the program",
    ],
  },
  {
    icon: "finger-print-outline",
    title: "4. Biometric Data",
    body:
      "Facial embeddings are captured to verify your identity during attendance. These embeddings are:",
    bullets: [
      "Stored securely as mathematical vectors (not photos)",
      "Used only for attendance verification",
      "Never shared with third parties",
      "Deleted upon your request or program completion",
    ],
  },
  {
    icon: "location-outline",
    title: "5. Location Data",
    body:
      "Location data is collected only during NSTP activity check-ins and while an activity is active. It is used to verify that you are within the designated venue area. Location tracking stops automatically when the activity ends.",
  },
  {
    icon: "lock-closed-outline",
    title: "6. Data Security",
    body:
      "We implement industry-standard security measures to protect your information, including encrypted transmission (HTTPS), secure token-based authentication, and role-based access controls. Only authorized NSTP personnel can access your data.",
  },
  {
    icon: "people-outline",
    title: "7. Sharing Your Information",
    body:
      "We do not sell, trade, or rent your personal information. Your data may be shared with:",
    bullets: [
      "NSTP faculty and coordinators (for program administration)",
      "School administrators (for compliance and reporting)",
      "Government agencies (when required by law)",
    ],
  },
  {
    icon: "time-outline",
    title: "8. Data Retention",
    body:
      "Your data is retained for the duration of your NSTP enrollment and for a reasonable period afterward to comply with academic record-keeping requirements. You may request deletion of non-essential data by contacting the NSTP office.",
  },
  {
    icon: "shield-checkmark-outline",
    title: "9. Your Rights",
    body: "Under the Data Privacy Act of 2012 (RA 10173), you have the right to:",
    bullets: [
      "Be informed about how your data is processed",
      "Access the personal data we hold about you",
      "Request correction of inaccurate data",
      "Object to or withdraw consent for processing",
      "Request erasure or blocking of your data",
      "File a complaint with the National Privacy Commission",
    ],
  },
  {
    icon: "mail-outline",
    title: "10. Contact Us",
    body:
      "For privacy-related inquiries, please contact the NSTP Office:\n\nEmail: privacy@nstp.edu\nPhone: (02) 8123-4567\nAddress: NSTP Office, Main Campus",
  },
];

const PrivacyPolicyScreen: React.FC = () => {
  const handleEmail = () => {
    Linking.openURL("mailto:privacy@nstp.edu").catch(() => {});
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
            <Ionicons name="shield-checkmark" size={32} color={colors.navy[900]} />
          </View>
          <Text style={styles.title}>Privacy Policy</Text>
          <Text style={styles.subtitle}>
            Your privacy matters to us
          </Text>
          <View style={styles.updatedChip}>
            <Ionicons name="time-outline" size={12} color={colors.gold[200]} />
            <Text style={styles.updatedText}>Last updated: {LAST_UPDATED}</Text>
          </View>
        </View>

        {/* ---------------- Intro card ---------------- */}
        <View style={styles.introCard}>
          <Ionicons name="lock-closed" size={22} color={colors.gold[700]} />
          <Text style={styles.introText}>
            This policy describes how the NSTP Management System collects,
            uses, and protects your personal information in accordance with the
            Data Privacy Act of 2012.
          </Text>
        </View>

        {/* ---------------- Sections ---------------- */}
        {SECTIONS.map((section, index) => (
          <View key={index} style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionIconWrap}>
                <Ionicons
                  name={section.icon}
                  size={18}
                  color={colors.gold[700]}
                />
              </View>
              <Text style={styles.sectionTitle}>{section.title}</Text>
            </View>

            <Text style={styles.sectionBody}>{section.body}</Text>

            {section.bullets && (
              <View style={styles.bulletList}>
                {section.bullets.map((bullet, i) => (
                  <View key={i} style={styles.bulletItem}>
                    <View style={styles.bullet} />
                    <Text style={styles.bulletText}>{bullet}</Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        ))}

        {/* ---------------- Contact CTA ---------------- */}
        <TouchableOpacity
          style={styles.contactCard}
          onPress={handleEmail}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Email privacy office"
        >
          <View style={styles.contactIconWrap}>
            <Ionicons name="mail-outline" size={22} color={colors.navy[600]} />
          </View>
          <View style={styles.contactBody}>
            <Text style={styles.contactTitle}>Questions about privacy?</Text>
            <Text style={styles.contactSubtitle}>privacy@nstp.edu</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.gray[400]} />
        </TouchableOpacity>

        <Text style={styles.footer}>
          © {new Date().getFullYear()} NSTP Management System. All rights reserved.
        </Text>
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
  updatedChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: spacing.md,
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.1)",
  },
  updatedText: {
    ...typography.caption,
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "600",
  },

  /* Intro */
  introCard: {
    flexDirection: "row",
    gap: spacing.md,
    marginTop: -40,
    marginHorizontal: spacing.lg,
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.gold[200],
    shadowColor: colors.navy[900],
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 20,
    elevation: 8,
  },
  introText: {
    ...typography.bodySmall,
    color: colors.gray[700],
    flex: 1,
    lineHeight: 20,
  },

  /* Sections */
  sectionCard: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.gray[200],
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  sectionIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.gold[50],
    alignItems: "center",
    justifyContent: "center",
  },
  sectionTitle: {
    ...typography.body,
    color: colors.navy[900],
    fontWeight: "700",
    flex: 1,
  },
  sectionBody: {
    ...typography.bodySmall,
    color: colors.gray[600],
    lineHeight: 20,
  },
  bulletList: { marginTop: spacing.sm, gap: 6 },
  bulletItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
  },
  bullet: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.gold[500],
    marginTop: 7,
    flexShrink: 0,
  },
  bulletText: {
    ...typography.bodySmall,
    color: colors.gray[600],
    flex: 1,
    lineHeight: 19,
  },

  /* Contact */
  contactCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
    backgroundColor: colors.primary[50],
    borderWidth: 1,
    borderColor: colors.primary[100],
    borderRadius: 16,
    padding: spacing.md,
  },
  contactIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  contactBody: { flex: 1 },
  contactTitle: {
    ...typography.body,
    color: colors.navy[900],
    fontWeight: "700",
  },
  contactSubtitle: {
    ...typography.bodySmall,
    color: colors.primary[600],
    fontWeight: "600",
    marginTop: 2,
  },

  footer: {
    ...typography.caption,
    color: colors.gray[400],
    textAlign: "center",
    fontSize: 11,
    marginTop: spacing.lg,
    paddingHorizontal: spacing.lg,
  },
});

export default PrivacyPolicyScreen;