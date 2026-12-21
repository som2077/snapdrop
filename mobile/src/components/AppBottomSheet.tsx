import { Design } from "../theme/design";
import {
  SheetBlurBackdrop,
  SheetGlassBackground,
} from "./SheetGlassBackground";
import React, { useEffect, useRef, useMemo, useState, type RefObject } from "react";
import {
  View,
  Text,
  Modal,
  Animated,
  Easing,
  PanResponder,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
  Platform,
  KeyboardAvoidingView,
  ScrollView,
  StyleProp,
  ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Colors } from "../theme/colors";

const { height: SCREEN_HEIGHT } = Dimensions.get("window");

export interface AppBottomSheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  rightAction?: React.ReactNode;
  showHandle?: boolean;
  maxHeight?: number;
  scrollable?: boolean;
  avoidKeyboard?: boolean;
  enablePanDownToClose?: boolean;
  contentContainerStyle?: StyleProp<ViewStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  glassBackground?: boolean;
  blurTarget?: RefObject<View | null>;
  children: React.ReactNode;
}

export const AppBottomSheet: React.FC<AppBottomSheetProps> = ({
  visible,
  onClose,
  title,
  subtitle,
  rightAction,
  showHandle = true,
  maxHeight = SCREEN_HEIGHT * 0.88,
  scrollable = false,
  avoidKeyboard = true,
  enablePanDownToClose = true,
  contentContainerStyle,
  containerStyle,
  glassBackground = false,
  blurTarget,
  children,
}) => {
  const insets = useSafeAreaInsets();
  const panY = useState(() => new Animated.Value(SCREEN_HEIGHT))[0];
  const isClosingRef = useRef(false);

  useEffect(() => {
    if (visible) {
      isClosingRef.current = false;
      panY.setValue(SCREEN_HEIGHT);
      Animated.spring(panY, {
        toValue: 0,
        tension: 65,
        friction: 9,
        useNativeDriver: true,
      }).start();
    } else {
      panY.setValue(SCREEN_HEIGHT);
    }
  }, [visible, panY]);

  const dismiss = React.useCallback(
    (callback?: () => void) => {
      if (isClosingRef.current) return;
      isClosingRef.current = true;
      Animated.timing(panY, {
        toValue: SCREEN_HEIGHT,
        duration: 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start(() => {
        onClose();
        if (callback) callback();
      });
    },
    [onClose, panY],
  );

  const panResponder = useMemo(() => {
    if (!enablePanDownToClose) {
      return PanResponder.create({});
    }

    // Gesture callbacks read the closing ref after a touch, never during render.
    // eslint-disable-next-line react-hooks/refs
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gestureState) => {
        return Math.abs(gestureState.dy) > 4;
      },
      onPanResponderMove: (_, gestureState) => {
        if (gestureState.dy > 0) {
          panY.setValue(gestureState.dy);
        } else {
          // Subtle rubber banding when pulling upwards
          panY.setValue(gestureState.dy * 0.15);
        }
      },
      onPanResponderRelease: (_, gestureState) => {
        if (gestureState.dy > 80 || gestureState.vy > 0.5) {
          dismiss();
        } else {
          Animated.spring(panY, {
            toValue: 0,
            tension: 65,
            friction: 9,
            useNativeDriver: true,
          }).start();
        }
      },
    });
  }, [enablePanDownToClose, panY, dismiss]);

  if (!visible) return null;

  const content = scrollable ? (
    <ScrollView
      style={styles.scrollView}
      contentContainerStyle={[
        styles.scrollContent,
        contentContainerStyle,
        { paddingBottom: Math.max(insets.bottom, 20) + 12 },
      ]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  ) : (
    <View
      style={[
        styles.staticContent,
        contentContainerStyle,
        { paddingBottom: Math.max(insets.bottom, 20) + 12 },
      ]}
    >
      {children}
    </View>
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={() => dismiss()}
    >
      <View style={styles.modalRoot}>
        {/* Animated backdrop with synchronous dimming */}
        <Animated.View
          style={[
            styles.backdrop,
            {
              opacity: panY.interpolate({
                inputRange: [0, SCREEN_HEIGHT * 0.45],
                outputRange: [1, 0],
                extrapolate: "clamp",
              }),
            },
          ]}
        >
          <SheetBlurBackdrop target={blurTarget} />
          <TouchableOpacity
            style={styles.backdropDismiss}
            activeOpacity={1}
            onPress={() => dismiss()}
          />
        </Animated.View>

        {/* Sheet card with keyboard elevation */}
        <KeyboardAvoidingView
          behavior={
            avoidKeyboard && Platform.OS === "ios" ? "padding" : undefined
          }
          style={styles.keyboardContainer}
          pointerEvents="box-none"
        >
          <Animated.View
            style={[
              styles.sheetCard,
              { maxHeight },
              containerStyle,
              { transform: [{ translateY: panY }] },
            ]}
          >
            <SheetGlassBackground glass={glassBackground} target={blurTarget} />
            {/* Grab Handle Header with PanResponder for drag-to-dismiss */}
            <View {...panResponder.panHandlers} style={styles.dragHeaderArea}>
              {showHandle && (
                <View style={styles.handleContainer}>
                  <View style={styles.handleBar} />
                </View>
              )}

              {/* Title & Action Row */}
              {(title || rightAction) && (
                <View style={styles.titleRow}>
                  <View style={styles.titleCol}>
                    {title && <Text style={styles.titleText}>{title}</Text>}
                    {subtitle && (
                      <Text style={styles.subtitleText}>{subtitle}</Text>
                    )}
                  </View>
                  {rightAction && (
                    <View style={styles.rightActionContainer}>
                      {rightAction}
                    </View>
                  )}
                </View>
              )}
            </View>

            {/* Sheet Body Content */}
            {content}
          </Animated.View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
    justifyContent: "flex-end",
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "transparent",
  },
  backdropDismiss: {
    flex: 1,
  },
  keyboardContainer: {
    justifyContent: "flex-end",
  },
  sheetCard: {
    backgroundColor: "transparent",
    borderTopLeftRadius: Design.radius.sheet,
    borderTopRightRadius: Design.radius.sheet,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 24,
    overflow: "hidden",
  },
  dragHeaderArea: {
    paddingHorizontal: Design.space.lg,
    paddingTop: 10,
    paddingBottom: 6,
  },
  handleContainer: {
    alignItems: "center",
    paddingBottom: 10,
  },
  handleBar: {
    width: 38,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: "rgba(255, 255, 255, 0.28)",
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  titleCol: {
    flex: 1,
    marginRight: 12,
  },
  titleText: {
    fontSize: 18,
    fontWeight: "700",
    color: "#FFFFFF",
    letterSpacing: -0.3,
  },
  subtitleText: {
    fontSize: 12.5,
    color: Colors.textSecondary,
    marginTop: 2,
    lineHeight: 16,
  },
  rightActionContainer: {
    flexDirection: "row",
    alignItems: "center",
  },
  scrollView: {
    flexGrow: 0,
  },
  scrollContent: {
    paddingHorizontal: Design.space.lg,
    paddingTop: 4,
  },
  staticContent: {
    paddingHorizontal: Design.space.lg,
    paddingTop: 4,
  },
});
