// src/screens/shared/AboutScreen.tsx
import React from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Platform,
  StatusBar,
  Image,
  Linking,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, typography } from "../../styles";

type IconName = keyof typeof Ionicons.glyphMap;

const APP_VERSION = "1.0.0";
const BUILD_NUMBER = "2025.01";

interface Feature {
  icon: IconName;
  title: string;
  description: string;
}

const FEATURES: Feature[] = [
  {
    icon: "scan-outline",
    title: "Face Recognition Attendance",
    description:
      "Secure, contactless check-ins using on-device AI face verification.",
  },
  {
    icon: "location-outline",
    title: "Geofenced Tracking",
    description:
      "GPS-verified attendance that ensures students are at the right venue.",
  },
  {
    icon: "document-text-outline",
    title: "Smart Document Management",
    description:
      "Upload, track, and get feedback on your NSTP requirements.",
  },
  {
    icon: "ribbon-outline",
    title: "Digital Certificates",
    description:
      "Earn verifiable certificates with QR codes you can share anywhere.",
  },
  {
    icon: "book-outline",
    title: "Class & Material Hub",
    description:
      "Access learning materials, activities, and announcements in one place.",
  },
  {
    icon: "cloud-offline-outline",
    title: "Offline-First Design",
    description:
      "Keep working even without internet — changes sync automatically.",
  },
];

interface TeamMember {
  name: string;
  role: string;
  icon: IconName;
}

const TEAM: TeamMember[] = [
  { name: "NSTP Office", role: "Program administration", icon: "business-outline" },
  { name: "Faculty Coordinators", role: "Component management", icon: "people-outline" },
  { name: "IT Department", role: "Technical support", icon: "code-slash-outline" },
  { name: "Student Volunteers", role: "Feedback and testing", icon: "heart-outline" },
];

const AboutScreen: React.FC = () => {
  const openLink = (url: string) => {
    Linking.openURL(url).catch(() => {});
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.overscroll} pointerEvents="none" />

        {/* ---------------- Hero ---------------- */}
        <View style={styles.header}>
          <View style={styles.logoRing}>
            <Image
              source={require("../../../assets/nstpLogo.png")}
              style={styles.logoImage}
              resizeMode="contain"
              accessibilityLabel="NSTP logo"
            />
          </View>
          <Text style={styles.appName}>NSTP Management System</Text>
          <Text style={styles.appTagline}>
            National Service Training Program
          </Text>
          <View style={styles.versionChip}>
            <Ionicons name="pricetag-outline" size={12} color={colors.gold[200]} />
            <Text style={styles.versionText}>
              v{APP_VERSION} · Build {BUILD_NUMBER}
            </Text>
          </View>
        </View>

        {/* ---------------- Mission ---------------- */}
        <View style={styles.missionCard}>
          <View style={styles.missionIconWrap}>
            <Ionicons name="flag" size={22} color={colors.navy[600]} />
          </View>
          <Text style={styles.missionTitle}>Our mission</Text>
          <Text style={styles.missionText}>
            To empower NSTP students and coordinators with a modern, secure,
            and reliable platform that streamlines attendance, progress
            tracking, and certification — enabling everyone to focus on what
            truly matters: service to the community and nation.
          </Text>
        </View>

        {/* ---------------- Features ---------------- */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionIconWrap}>
              <Ionicons name="sparkles-outline" size={16} color={colors.gold[700]} />
            </View>
            <Text style={styles.sectionTitle}>What's inside</Text>
          </View>

          {FEATURES.map((feature, index) => (
            <View
              key={feature.title}
              style={[
                styles.featureCard,
                index === FEATURES.length - 1 && styles.featureCardLast,
              ]}
            >
              <View style={styles.featureIconWrap}>
                <Ionicons
                  name={feature.icon}
                  size={20}
                  color={colors.navy[600]}
                />
              </View>
              <View style={styles.featureBody}>
                <Text style={styles.featureTitle}>{feature.title}</Text>
                <Text style={styles.featureDescription}>
                  {feature.description}
                </Text>
              </View>
            </View>
          ))}
        </View>

        {/* ---------------- Team ---------------- */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionIconWrap}>
              <Ionicons name="people-outline" size={16} color={colors.gold[700]} />
            </View>
            <Text style={styles.sectionTitle}>Behind the app</Text>
          </View>

          <View style={styles.teamGrid}>
            {TEAM.map((member) => (
              <View key={member.name} style={styles.teamCard}>
                <View style={styles.teamIconWrap}>
                  <Ionicons
                    name={member.icon}
                    size={20}
                    color={colors.gold[700]}
                  />
                </View>
                <Text style={styles.teamName}>{member.name}</Text>
                <Text style={styles.teamRole}>{member.role}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* ---------------- Links ---------------- */}
        <View style={styles.linksCard}>
          <TouchableOpacity
            style={styles.linkRow}
            onPress={() => openLink("https://nstp.edu")}
            activeOpacity={0.75}
            accessibilityRole="button"
          >
            <Ionicons name="globe-outline" size={20} color={colors.navy[600]} />
            <Text style={styles.linkLabel}>Visit our website</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.gray[400]} />
          </TouchableOpacity>
          <View style={styles.linkDivider} />
          <TouchableOpacity
            style={styles.linkRow}
            onPress={() => openLink("mailto:info@nstp.edu")}
            activeOpacity={0.75}
            accessibilityRole="button"
          >
            <Ionicons name="mail-outline" size={20} color={colors.navy[600]} />
            <Text style={styles.linkLabel}>info@nstp.edu</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.gray[400]} />
          </TouchableOpacity>
        </View>

        {/* ---------------- Footer ---------------- */}
        <View style={styles.footer}>
          <Text style={styles.footerMain}>
            Made with ❤️ for the NSTP community
          </Text>
          <Text style={styles.footerSub}>
            © {new Date().getFullYear()} NSTP Management System
          </Text>
          <Text style={styles.footerSub}>All rights reserved.</Text>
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

  /* Hero */
  header: {
    backgroundColor: colors.navy[900],
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    paddingTop: Platform.OS === "ios" ? 64 : 48,
    paddingBottom: 72,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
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
  appName: {
    ...typography.h2,
    color: "#FFFFFF",
    fontSize: 24,
    fontWeight: "800",
    textAlign: "center",
  },
  appTagline: {
    ...typography.body,
    color: colors.gold[200],
    fontSize: 14,
    marginTop: 4,
    textAlign: "center",
  },
  versionChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: spacing.md,
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.1)",
  },
  versionText: {
    ...typography.caption,
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "600",
  },

  /* Mission */
  missionCard: {
    marginTop: -40,
    marginHorizontal: spacing.lg,
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.gray[200],
    shadowColor: colors.navy[900],
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 20,
    elevation: 8,
  },
  missionIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.gold[50],
    borderWidth: 1,
    borderColor: colors.gold[200],
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.sm,
  },
  missionTitle: {
    ...typography.h3,
    color: colors.navy[900],
    fontWeight: "700",
    fontSize: 16,
  },
  missionText: {
    ...typography.bodySmall,
    color: colors.gray[600],
    lineHeight: 21,
    marginTop: spacing.sm,
  },

  /* Sections */
  section: { marginTop: spacing.lg, paddingHorizontal: spacing.lg },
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
    ...typography.h3,
    color: colors.navy[900],
    fontWeight: "700",
    fontSize: 16,
  },

  /* Features */
  featureCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.gray[200],
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  featureCardLast: { marginBottom: 0 },
  featureIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.gold[50],
    borderWidth: 1,
    borderColor: colors.gold[200],
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  featureBody: { flex: 1 },
  featureTitle: {
    ...typography.body,
    color: colors.navy[900],
    fontWeight: "700",
  },
  featureDescription: {
    ...typography.caption,
    color: colors.gray[600],
    lineHeight: 18,
    marginTop: 3,
    fontSize: 12,
  },

  /* Team */
  teamGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  teamCard: {
    width: "48%",
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.gray[200],
    padding: spacing.md,
    alignItems: "center",
    minHeight: 120,
  },
  teamIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.gold[50],
    borderWidth: 1,
    borderColor: colors.gold[200],
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.sm,
  },
  teamName: {
    ...typography.bodySmall,
    color: colors.navy[900],
    fontWeight: "700",
    textAlign: "center",
  },
  teamRole: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 11,
    textAlign: "center",
    marginTop: 2,
  },

  /* Links */
  linksCard: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.gray[200],
    overflow: "hidden",
  },
  linkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
  },
  linkLabel: {
    ...typography.body,
    color: colors.navy[900],
    fontWeight: "600",
    flex: 1,
  },
  linkDivider: {
    height: 1,
    backgroundColor: colors.gray[100],
    marginHorizontal: spacing.md,
  },

  /* Footer */
  footer: {
    alignItems: "center",
    marginTop: spacing.xl,
    paddingHorizontal: spacing.lg,
    gap: 3,
  },
  footerMain: {
    ...typography.bodySmall,
    color: colors.navy[700],
    fontWeight: "600",
    fontSize: 13,
  },
  footerSub: {
    ...typography.caption,
    color: colors.gray[400],
    fontSize: 11,
    textAlign: "center",
  },
});

export default AboutScreen;