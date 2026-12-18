// src/screens/shared/SettingsScreen.tsx
import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Switch,
  Alert,
  Platform,
  StatusBar,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, typography } from "../../styles";

type IconName = keyof typeof Ionicons.glyphMap;

interface SettingItem {
  key: string;
  icon: IconName;
  iconColor: string;
  iconBg: string;
  label: string;
  type: "switch" | "select" | "button";
  value?: any;
  onPress?: () => void;
  onValueChange?: (v: boolean) => void;
  hint?: string;
}

const SettingsScreen: React.FC = ({ navigation }: any) => {
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [darkModeEnabled, setDarkModeEnabled] = useState(false);
  const [language, setLanguage] = useState("English");

  const handleLanguageChange = () => {
    Alert.alert("Change Language", "Select your preferred language", [
      { text: "English", onPress: () => setLanguage("English") },
      { text: "Tagalog", onPress: () => setLanguage("Tagalog") },
      { text: "Cancel", style: "cancel" },
    ]);
  };

  const handleClearCache = () => {
    Alert.alert(
      "Clear Cache",
      "Are you sure you want to clear the app cache?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Clear",
          onPress: () =>
            Alert.alert("Success", "Cache cleared successfully"),
        },
      ],
    );
  };

  const preferences: SettingItem[] = [
    {
      key: "notifications",
      icon: "notifications-outline",
      iconColor: colors.primary[700],
      iconBg: colors.primary[100],
      label: "Push notifications",
      type: "switch",
      value: notificationsEnabled,
      onValueChange: setNotificationsEnabled,
      hint: "Get alerts for announcements and activities",
    },
    {
      key: "darkmode",
      icon: "moon-outline",
      iconColor: colors.navy[600],
      iconBg: colors.navy[100],
      label: "Dark mode",
      type: "switch",
      value: darkModeEnabled,
      onValueChange: setDarkModeEnabled,
      hint: "Coming soon",
    },
    {
      key: "language",
      icon: "language-outline",
      iconColor: colors.gold[700],
      iconBg: colors.gold[50],
      label: "Language",
      type: "select",
      value: language,
      onPress: handleLanguageChange,
    },
  ];

  const support: SettingItem[] = [
    {
      key: "cache",
      icon: "trash-outline",
      iconColor: colors.red[600],
      iconBg: colors.red[100],
      label: "Clear cache",
      type: "button",
      onPress: handleClearCache,
      hint: "Free up storage space",
    },
    {
      key: "privacy",
      icon: "shield-checkmark-outline",
      iconColor: colors.green[600],
      iconBg: colors.green[100],
      label: "Privacy policy",
      type: "button",
      onPress: () => navigation?.navigate("PrivacyPolicy"),
    },
    {
      key: "help",
      icon: "help-circle-outline",
      iconColor: colors.primary[700],
      iconBg: colors.primary[100],
      label: "Help & support",
      type: "button",
      onPress: () => navigation?.navigate("HelpSupport"),
    },
    {
      key: "about",
      icon: "information-circle-outline",
      iconColor: colors.gold[700],
      iconBg: colors.gold[50],
      label: "About",
      type: "button",
      onPress: () => navigation?.navigate("About"),
    },
    {
      key: "change_password",
      icon: "key-outline",
      iconColor: colors.navy[600],
      iconBg: colors.navy[100],
      label: "Change password",
      type: "button",
      onPress: () => navigation?.navigate("ChangePassword"),
    }
  ];

  const renderItem = (item: SettingItem, isLast: boolean) => (
    <TouchableOpacity
      key={item.key}
      style={[styles.item, !isLast && styles.itemBorder]}
      onPress={item.type !== "switch" ? item.onPress : undefined}
      activeOpacity={item.type !== "switch" ? 0.75 : 1}
      disabled={item.type === "switch"}
      accessibilityRole={item.type === "switch" ? "switch" : "button"}
    >
      <View style={[styles.itemIconWrap, { backgroundColor: item.iconBg }]}>
        <Ionicons name={item.icon} size={20} color={item.iconColor} />
      </View>

      <View style={styles.itemBody}>
        <Text style={styles.itemLabel}>{item.label}</Text>
        {!!item.hint && <Text style={styles.itemHint}>{item.hint}</Text>}
      </View>

      {item.type === "switch" && (
        <Switch
          value={!!item.value}
          onValueChange={item.onValueChange}
          trackColor={{ false: colors.gray[300], true: colors.gold[500] }}
          thumbColor="#FFFFFF"
        />
      )}

      {item.type === "select" && (
        <View style={styles.selectWrap}>
          <Text style={styles.selectValue}>{item.value}</Text>
          <Ionicons name="chevron-forward" size={18} color={colors.gray[400]} />
        </View>
      )}

      {item.type === "button" && (
        <Ionicons name="chevron-forward" size={18} color={colors.gray[400]} />
      )}
    </TouchableOpacity>
  );

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <StatusBar barStyle="light-content" />
      <View style={styles.overscroll} pointerEvents="none" />

      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.title}>Settings</Text>
        <Text style={styles.subtitle}>
          Manage your app preferences
        </Text>
      </View>

      {/* Preferences */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={styles.cardHeaderIconWrap}>
            <Ionicons name="options-outline" size={16} color={colors.gold[700]} />
          </View>
          <Text style={styles.cardHeaderText}>Preferences</Text>
        </View>
        {preferences.map((item, i) =>
          renderItem(item, i === preferences.length - 1),
        )}
      </View>

      {/* Support */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={styles.cardHeaderIconWrap}>
            <Ionicons name="headset-outline" size={16} color={colors.gold[700]} />
          </View>
          <Text style={styles.cardHeaderText}>Support & information</Text>
        </View>
        {support.map((item, i) => renderItem(item, i === support.length - 1))}
      </View>

      {/* Version */}
      <View style={styles.versionContainer}>
        <View style={styles.versionIconWrap}>
          <Ionicons name="shield-checkmark" size={24} color={colors.gold[700]} />
        </View>
        <Text style={styles.versionText}>NSTP App v1.0.0</Text>
        <Text style={styles.versionSubtext}>
          © {new Date().getFullYear()} NSTP Office
        </Text>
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

  /* Header */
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

  /* Cards */
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: spacing.sm,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    borderWidth: 1,
    borderColor: colors.gray[200],
    shadowColor: colors.navy[900],
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
  },
  cardHeaderIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.gold[50],
    alignItems: "center",
    justifyContent: "center",
  },
  cardHeaderText: {
    ...typography.caption,
    color: colors.gray[500],
    fontWeight: "700",
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },

  /* Item */
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
  },
  itemBorder: {
    borderBottomWidth: 1,
    borderBottomColor: colors.gray[100],
  },
  itemIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  itemBody: { flex: 1 },
  itemLabel: {
    ...typography.body,
    color: colors.navy[900],
    fontWeight: "600",
  },
  itemHint: {
    ...typography.caption,
    color: colors.gray[500],
    fontSize: 12,
    marginTop: 2,
  },
  selectWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  selectValue: {
    ...typography.bodySmall,
    color: colors.gray[600],
    fontWeight: "600",
    fontSize: 13,
  },

  /* Version */
  versionContainer: {
    alignItems: "center",
    marginTop: spacing.xl,
    gap: 6,
  },
  versionIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.gold[50],
    borderWidth: 1,
    borderColor: colors.gold[200],
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.sm,
  },
  versionText: {
    ...typography.body,
    color: colors.navy[900],
    fontWeight: "700",
    fontSize: 14,
  },
  versionSubtext: {
    ...typography.caption,
    color: colors.gray[400],
    fontSize: 12,
  },
});

export default SettingsScreen;