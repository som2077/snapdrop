import React from "react";
import { StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";

/** Black glass finish compatible with existing native builds. */
export function SheetGlassBackground() {
  return (
    <View pointerEvents="none" style={styles.surface}>
      <LinearGradient
        colors={["#242426", "#141416", "#0B0B0D"]}
        locations={[0, 0.32, 1]}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  surface: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: "#101012" },
});
