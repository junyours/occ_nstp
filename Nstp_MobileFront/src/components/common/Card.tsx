// src/components/common/Card.tsx
import React from "react";
import { View, StyleSheet, ViewStyle } from "react-native";
import { colors, spacing } from "../../styles";

interface CardProps {
  children: React.ReactNode;
  style?: ViewStyle;
  variant?: "default" | "elevated" | "outlined";
}

export const Card: React.FC<CardProps> = ({
  children,
  style,
  variant = "default",
}) => {
  const getVariantStyles = (): ViewStyle => {
    switch (variant) {
      case "elevated":
        return {
          shadowColor: colors.navy[500],
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: 0.1,
          shadowRadius: 8,
          elevation: 4,
        };
      case "outlined":
        return {
          borderWidth: 1,
          borderColor: colors.gray[200],
        };
      default:
        return {};
    }
  };

  return (
    <View style={[styles.card, getVariantStyles(), style]}>{children}</View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: spacing.md,
    marginVertical: spacing.sm,
  },
});
