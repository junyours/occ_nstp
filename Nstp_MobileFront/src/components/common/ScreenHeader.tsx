// src/components/common/ScreenHeader.tsx
import React from "react";
import { View, Text, StyleSheet, ViewStyle } from "react-native";
import StaleIndicator from "./StaleIndicator";
import { colors, spacing, typography } from "../../styles";

interface Props {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  style?: ViewStyle;
}

const ScreenHeader: React.FC<Props> = ({ title, subtitle, right, style }) => (
  <View style={[styles.container, style]}>
    <View style={styles.left}>
      <Text style={styles.title}>{title}</Text>
      {subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
      <StaleIndicator />
    </View>
    {right && <View style={styles.right}>{right}</View>}
  </View>
);

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: colors.gray[200],
    gap: spacing.sm,
  },
  left: { flex: 1, gap: 4 },
  right: { alignItems: "flex-end" },
  title: {
    ...typography.h2,
    color: colors.navy[900],
  },
  subtitle: {
    ...typography.caption,
    color: colors.gray[500],
  },
});

export default ScreenHeader;