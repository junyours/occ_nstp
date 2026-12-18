// src/components/common/Button.tsx
import React from "react";
import {
  TouchableOpacity,
  Text,
  StyleSheet,
  ActivityIndicator,
  ViewStyle,
  TextStyle,
} from "react-native";
import { colors, spacing, typography } from "../../styles";

interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "outline" | "danger";
  size?: "small" | "medium" | "large";
  disabled?: boolean;
  loading?: boolean;
  style?: ViewStyle;
  textStyle?: TextStyle;
  icon?: React.ReactNode;
}

const Button: React.FC<ButtonProps> = ({
  title,
  onPress,
  variant = "primary",
  size = "medium",
  disabled = false,
  loading = false,
  style,
  textStyle,
  icon,
}) => {
  const getVariantStyles = (): ViewStyle => {
    switch (variant) {
      case "primary":
        return {
          backgroundColor: colors.navy[600],
          borderColor: colors.navy[600],
        };
      case "secondary":
        return {
          backgroundColor: colors.gold[500],
          borderColor: colors.gold[500],
        };
      case "outline":
        return {
          backgroundColor: "transparent",
          borderColor: colors.navy[600],
          borderWidth: 1.5,
        };
      case "danger":
        return {
          backgroundColor: colors.red[500],
          borderColor: colors.red[500],
        };
      default:
        return {
          backgroundColor: colors.navy[600],
          borderColor: colors.navy[600],
        };
    }
  };

  const getSizeStyles = (): ViewStyle => {
    switch (size) {
      case "small":
        return { paddingVertical: spacing.sm, paddingHorizontal: spacing.md };
      case "large":
        return { paddingVertical: spacing.md, paddingHorizontal: spacing.xl };
      default:
        return { paddingVertical: spacing.md, paddingHorizontal: spacing.lg };
    }
  };

  const getTextColor = (): string => {
    switch (variant) {
      case "outline":
        return colors.navy[600];
      case "primary":
      case "secondary":
      case "danger":
        return "#FFFFFF";
      default:
        return "#FFFFFF";
    }
  };

  return (
    <TouchableOpacity
      style={[
        styles.button,
        getVariantStyles(),
        getSizeStyles(),
        (disabled || loading) && styles.disabled,
        style,
      ]}
      onPress={onPress}
      disabled={disabled || loading}
      activeOpacity={0.7}
    >
      {loading ? (
        <ActivityIndicator color="#FFFFFF" size="small" />
      ) : (
        <>
          {icon && icon}
          <Text
            style={[
              styles.text,
              { color: getTextColor() },
              size === "small" && styles.textSmall,
              size === "large" && styles.textLarge,
              textStyle,
            ]}
          >
            {title}
          </Text>
        </>
      )}
    </TouchableOpacity>
  );
};

// Set display name for debugging
Button.displayName = "Button";

const styles = StyleSheet.create({
  button: {
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: spacing.sm,
  },
  disabled: {
    opacity: 0.5,
  },
  text: {
    ...typography.body,
    fontWeight: "600",
  },
  textSmall: {
    fontSize: 14,
  },
  textLarge: {
    fontSize: 18,
  },
});

// Export both default and named export
export default Button;
export { Button };
