// src/components/common/Badge.tsx
import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { colors, typography } from "../../styles";

interface BadgeProps {
  text: string;
  variant?: "success" | "warning" | "error" | "info" | "default";
  size?: "small" | "medium";
}

export const Badge: React.FC<BadgeProps> = ({
  text,
  variant = "default",
  size = "medium",
}) => {
  const getVariantStyles = () => {
    switch (variant) {
      case "success":
        return { backgroundColor: colors.green[100], color: colors.green[700] };
      case "warning":
        return {
          backgroundColor: colors.yellow[100],
          color: colors.yellow[700],
        };
      case "error":
        return { backgroundColor: colors.red[100], color: colors.red[700] };
      case "info":
        return {
          backgroundColor: colors.primary[100],
          color: colors.primary[700],
        };
      default:
        return { backgroundColor: colors.gray[200], color: colors.gray[700] };
    }
  };

  const getSizeStyles = () => {
    switch (size) {
      case "small":
        return { paddingHorizontal: 8, paddingVertical: 2, fontSize: 10 };
      default:
        return { paddingHorizontal: 12, paddingVertical: 4, fontSize: 12 };
    }
  };

  const variantStyles = getVariantStyles();
  const sizeStyles = getSizeStyles();

  return (
    <View
      style={[
        styles.badge,
        { backgroundColor: variantStyles.backgroundColor },
        { paddingHorizontal: sizeStyles.paddingHorizontal },
        { paddingVertical: sizeStyles.paddingVertical },
      ]}
    >
      <Text
        style={[
          styles.text,
          { color: variantStyles.color },
          { fontSize: sizeStyles.fontSize },
        ]}
      >
        {text}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    borderRadius: 20,
    alignSelf: "flex-start",
  },
  text: {
    fontWeight: "600",
  },
});
