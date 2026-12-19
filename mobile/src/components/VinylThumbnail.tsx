import React, { useEffect, useState } from "react";
import { View, Image, StyleSheet, Animated, Easing } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Colors } from "../theme/colors";

interface VinylThumbnailProps {
  uri?: string;
  size?: number;
  isSpinning?: boolean;
}

export const VinylThumbnail: React.FC<VinylThumbnailProps> = ({
  uri,
  size = 60,
  isSpinning = false,
}) => {
  const spinValue = useState(() => new Animated.Value(0))[0];

  useEffect(() => {
    let animation: Animated.CompositeAnimation | null = null;
    if (isSpinning) {
      spinValue.setValue(0);
      animation = Animated.loop(
        Animated.timing(spinValue, {
          toValue: 1,
          duration: 4000,
          easing: Easing.linear,
          useNativeDriver: true,
        }),
      );
      animation.start();
    } else {
      spinValue.stopAnimation();
      spinValue.setValue(0);
    }
    return () => {
      if (animation) animation.stop();
    };
  }, [isSpinning, spinValue]);

  const spin = spinValue.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });

  const centerSize = Math.round(size * 0.44);
  const centerRadius = centerSize / 2;
  const spindleHoleSize = Math.max(6, Math.round(size * 0.08));

  return (
    <Animated.View
      style={[
        styles.discContainer,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          transform: [{ rotate: spin }],
        },
      ]}
    >
      {/* Vinyl Texture Background */}
      <Image
        source={require("../../assets/images/vinyl_record.jpg")}
        style={[
          styles.vinylImage,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
          },
        ]}
        resizeMode="cover"
      />

      {/* Center Label Hub (Album Art or Icon) */}
      <View
        style={[
          styles.centerHub,
          {
            width: centerSize,
            height: centerSize,
            borderRadius: centerRadius,
            borderWidth: Math.max(1, Math.round(size * 0.02)),
          },
        ]}
      >
        {uri ? (
          <Image
            source={{ uri }}
            style={{
              width: centerSize,
              height: centerSize,
              borderRadius: centerRadius,
            }}
            resizeMode="cover"
          />
        ) : (
          <View style={styles.fallbackCenter}>
            <Ionicons
              name="musical-notes"
              size={centerSize * 0.5}
              color={Colors.primary}
            />
          </View>
        )}

        {/* Center Spindle Hole */}
        <View
          style={[
            styles.spindleHole,
            {
              width: spindleHoleSize,
              height: spindleHoleSize,
              borderRadius: spindleHoleSize / 2,
            },
          ]}
        />
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  discContainer: {
    backgroundColor: "#0a0a0c",
    justifyContent: "center",
    alignItems: "center",
    position: "relative",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 5,
    elevation: 4,
    overflow: "hidden",
  },
  vinylImage: {
    position: "absolute",
    top: 0,
    left: 0,
  },
  centerHub: {
    overflow: "hidden",
    justifyContent: "center",
    alignItems: "center",
    borderColor: "rgba(255, 255, 255, 0.2)",
    backgroundColor: "#1a1a24",
    zIndex: 2,
  },
  fallbackCenter: {
    flex: 1,
    width: "100%",
    height: "100%",
    backgroundColor: "#181E2C",
    justifyContent: "center",
    alignItems: "center",
  },
  spindleHole: {
    position: "absolute",
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.3)",
    zIndex: 3,
  },
});
