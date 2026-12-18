// src/components/common/StaleIndicator.tsx
import React from "react";
import { View, Text, StyleSheet, ActivityIndicator } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFreshness } from "../../hooks/useFreshness";
import { colors, spacing, typography } from "../../styles";

interface Props {
  /** Override to hide even when stale (e.g. on a purely-cached screen). */
  hidden?: boolean;
}

/**
 * Small inline chip that appears whenever the data on screen might be stale.
 * Renders nothing when data is fresh.
 */
const StaleIndicator: React.FC<Props> = ({ hidden }) => {
  const { isStale, online, pendingCount } = useFreshness();

  if (hidden || !isStale) return null;

  const text = !online
    ? pendingCount > 0
      ? `Offline • ${pendingCount} pending`
      : "Offline — showing cached data"
    : `Syncing ${pendingCount}…`;

  return (
    <View style={styles.chip}>
      {!online ? (
        <Ionicons
          name="cloud-offline-outline"
          size={12}
          color={colors.yellow[700]}
        />
      ) : (
        <ActivityIndicator size="small" color={colors.primary[600]} />
      )}
      <Text style={styles.text}>{text}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    backgroundColor: colors.yellow[50],
    borderWidth: 1,
    borderColor: colors.yellow[200],
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  text: {
    ...typography.caption,
    color: colors.yellow[800],
    fontSize: 11,
    fontWeight: "600",
  },
});

export default StaleIndicator;