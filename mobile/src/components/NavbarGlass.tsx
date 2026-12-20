import { Design } from "../theme/design";
import React, { forwardRef, type RefObject } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { requireOptionalNativeModule } from "expo-modules-core";

type BlurExports = typeof import("expo-blur");
const blur: BlurExports | null = (() => {
  if (Platform.OS === "web") return null;
  try {
    // Load only when the installed native build includes ExpoBlur.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return requireOptionalNativeModule("ExpoBlur") ? require("expo-blur") as BlurExports : null;
  } catch {
    return null;
  }
})();

export const NavbarBlurTarget = forwardRef<View, React.ComponentProps<typeof View>>(
  function NavbarBlurTarget(props, ref) {
    if (blur && Platform.OS === "android") {
      return <blur.BlurTargetView {...props} ref={ref as RefObject<View | null>} />;
    }
    return <View {...props} ref={ref} />;
  }
);

export function NavbarGlass({ target }: { target?: RefObject<View | null> }) {
  const BlurView = blur?.BlurView;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {BlurView && (Platform.OS !== "android" || target) && (
        <BlurView
          style={StyleSheet.absoluteFill}
          blurTarget={target}
          blurMethod="dimezisBlurViewSdk31Plus"
          tint={Platform.OS === "ios" ? "systemUltraThinMaterialDark" : "dark"}
          intensity={Platform.OS === "ios" ? 80 : 20}
          blurReductionFactor={Platform.OS === "android" ? 2 : 1}
        />
      )}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: blur ? Design.color.glassTint : "rgba(0,0,0,0.92)" }]} />

    </View>
  );
}
