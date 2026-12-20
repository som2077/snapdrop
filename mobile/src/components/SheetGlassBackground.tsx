import { Design } from "../theme/design";
import React, { type RefObject } from "react";
import { BlurView } from "expo-blur";
import { Platform, StyleSheet, View } from "react-native";
import type { View as NativeView } from "react-native";

/** Dark sheet surface. Text and controls render above this layer. */
export function SheetGlassBackground() {
  return <View pointerEvents="none" style={styles.surface} />;
}

/** Blur the app behind a modal while keeping the sheet itself sharp. */
export function SheetBlurBackdrop({
  target,
}: {
  target?: RefObject<NativeView | null>;
}) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <BlurView
        style={StyleSheet.absoluteFill}
        tint="dark"
        intensity={Platform.OS === "ios" ? 65 : 45}
        blurTarget={target}
        blurMethod={target ? "dimezisBlurViewSdk31Plus" : "none"}
      />
      <View style={[StyleSheet.absoluteFill, styles.dim]} />
    </View>
  );
}

const styles = StyleSheet.create({
  surface: { ...StyleSheet.absoluteFill, backgroundColor: Design.color.sheet },
  dim: { backgroundColor: Design.color.modalDim },
});
