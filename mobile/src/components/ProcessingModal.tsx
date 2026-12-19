import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  Modal,
  StyleSheet,
  Animated,
  Easing,
  TouchableOpacity,
  Dimensions,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Colors } from "../theme/colors";

const { width: SCREEN_WIDTH } = Dimensions.get("window");

interface ProcessingModalProps {
  visible: boolean;
  url?: string;
  title?: string;
  subtitle?: string;
  onCancel?: () => void;
}

const STATUS_STEPS = [
  "Connecting to server...",
  "Analyzing media URL...",
  "Extracting available qualities...",
  "Waking up secure cloud engine...",
  "Optimizing stream & audio tracks...",
  "Almost ready...",
];

export const ProcessingModal: React.FC<ProcessingModalProps> = ({
  visible,
  url,
  title = "Processing Link...",
  subtitle,
  onCancel,
}) => {
  const spinAnim = useState(() => new Animated.Value(0))[0];
  const pulseAnim = useState(() => new Animated.Value(1))[0];
  const fadeAnim = useState(() => new Animated.Value(0))[0];
  const [currentStepIndex, setCurrentStepIndex] = useState(0);

  useEffect(() => {
    if (visible) {
      // A newly opened progress dialog starts at its first step.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCurrentStepIndex(0);

      // Fade in modal card
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 250,
        useNativeDriver: true,
      }).start();

      // Continuous rotation
      const spinLoop = Animated.loop(
        Animated.timing(spinAnim, {
          toValue: 1,
          duration: 1600,
          easing: Easing.linear,
          useNativeDriver: true,
        }),
      );
      spinLoop.start();

      // Pulse animation
      const pulseLoop = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.15,
            duration: 800,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 800,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
        ]),
      );
      pulseLoop.start();

      // Progress through status steps
      const interval = setInterval(() => {
        setCurrentStepIndex((prev) => (prev + 1) % STATUS_STEPS.length);
      }, 1800);

      return () => {
        spinLoop.stop();
        pulseLoop.stop();
        clearInterval(interval);
        spinAnim.setValue(0);
        pulseAnim.setValue(1);
        fadeAnim.setValue(0);
      };
    }
  }, [visible, fadeAnim, pulseAnim, spinAnim]);

  if (!visible) return null;

  const spin = spinAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });

  // Clean preview of domain/path
  const displayUrl = url ? url.replace(/^https?:\/\//i, "").trim() : "";

  return (
    <Modal
      transparent
      visible={visible}
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onCancel}
    >
      <View style={styles.overlay}>
        <Animated.View
          style={[
            styles.card,
            {
              opacity: fadeAnim,
              transform: [
                {
                  scale: fadeAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0.92, 1],
                  }),
                },
              ],
            },
          ]}
        >
          {/* Spinner Section */}
          <View style={styles.spinnerContainer}>
            {/* Outer spinning dash ring */}
            <Animated.View
              style={[styles.spinnerRing, { transform: [{ rotate: spin }] }]}
            >
              <View style={styles.spinnerOrb} />
            </Animated.View>

            {/* Inner pulsing icon */}
            <Animated.View
              style={[
                styles.innerPulsingCircle,
                { transform: [{ scale: pulseAnim }] },
              ]}
            >
              <Ionicons
                name="cloud-download"
                size={28}
                color={Colors.primary}
              />
            </Animated.View>
          </View>

          {/* Heading */}
          <Text style={styles.title}>{title}</Text>

          {/* Step Subtitle */}
          <Text style={styles.subtitle}>
            {subtitle || STATUS_STEPS[currentStepIndex]}
          </Text>

          {/* Target URL Badge */}
          {displayUrl.length > 0 && (
            <View style={styles.urlBadge}>
              <Ionicons
                name="link-outline"
                size={14}
                color={Colors.primary}
                style={{ marginRight: 6 }}
              />
              <Text style={styles.urlText} numberOfLines={1}>
                {displayUrl}
              </Text>
            </View>
          )}

          {/* Cancel button if provided */}
          {onCancel && (
            <TouchableOpacity
              style={styles.cancelButton}
              onPress={onCancel}
              activeOpacity={0.7}
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
          )}
        </Animated.View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.78)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
  },
  card: {
    width: Math.min(SCREEN_WIDTH - 48, 340),
    backgroundColor: Colors.backgroundCard,
    borderRadius: 20,
    paddingVertical: 28,
    paddingHorizontal: 24,
    alignItems: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.5,
    shadowRadius: 20,
    elevation: 20,
  },
  spinnerContainer: {
    width: 90,
    height: 90,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 22,
  },
  spinnerRing: {
    position: "absolute",
    width: 86,
    height: 86,
    borderRadius: 43,
    borderWidth: 3,
    borderColor: "rgba(255, 193, 7, 0.15)",
    borderTopColor: Colors.primary,
    borderRightColor: Colors.primaryHover,
  },
  spinnerOrb: {
    position: "absolute",
    top: 4,
    right: 12,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.primary,
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 1,
    shadowRadius: 8,
    elevation: 6,
  },
  innerPulsingCircle: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: "rgba(255, 193, 7, 0.1)",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "rgba(255, 193, 7, 0.2)",
  },
  title: {
    fontSize: 18,
    fontWeight: "700",
    color: Colors.text,
    textAlign: "center",
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 13,
    color: Colors.textSecondary,
    textAlign: "center",
    lineHeight: 18,
    minHeight: 36,
  },
  urlBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255, 255, 255, 0.05)",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    marginTop: 14,
    maxWidth: "100%",
  },
  urlText: {
    fontSize: 12,
    color: Colors.textMuted,
    flexShrink: 1,
  },
  cancelButton: {
    marginTop: 20,
    paddingVertical: 8,
    paddingHorizontal: 20,
    borderRadius: 20,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
  },
  cancelText: {
    fontSize: 13,
    fontWeight: "600",
    color: Colors.textMuted,
  },
});
