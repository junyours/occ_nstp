// src/components/common/AppLogo.tsx
import React from "react";
import { View, Image, StyleSheet, ViewStyle } from "react-native";

interface AppLogoProps {
  size?: number;
  containerStyle?: ViewStyle;
  bordered?: boolean;
}

/**
 * Centralised app logo. Points at /assets/nstpLogo.png so we only ever
 * change the asset in one place.
 */
const AppLogo: React.FC<AppLogoProps> = ({
  size = 96,
  containerStyle,
  bordered = true,
}) => {
  return (
    <View
      style={[
        styles.container,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
        },
        bordered && styles.bordered,
        containerStyle,
      ]}
    >
      <Image
        source={require("../../../assets/nstpLogo.png")}
        style={{ width: size * 0.9, height: size * 0.9 }}
        resizeMode="contain"
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
    overflow: "hidden",
  },
  bordered: {
    borderWidth: 2,
    borderColor: "#F8D6A8", // colors.gold[200]
  },
});

export default AppLogo;