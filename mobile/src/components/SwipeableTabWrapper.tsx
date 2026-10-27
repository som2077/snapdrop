import React, { useRef } from "react";
import { View, StyleSheet, PanResponder } from "react-native";
import { useRouter } from "expo-router";

export type TabName = "index" | "history" | "settings";

interface SwipeableTabWrapperProps {
  currentTab: TabName;
  enabled?: boolean;
  children: React.ReactNode;
}

const TAB_ORDER: TabName[] = ["index", "history", "settings"];

const TAB_ROUTES: Record<TabName, "/" | "/history" | "/settings"> = {
  index: "/",
  history: "/history",
  settings: "/settings",
};

export const SwipeableTabWrapper: React.FC<SwipeableTabWrapperProps> = ({
  currentTab,
  enabled = true,
  children,
}) => {
  const router = useRouter();
  const lastSwipeTime = useRef(0);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onStartShouldSetPanResponderCapture: () => false,
      onMoveShouldSetPanResponderCapture: () => false,
      onMoveShouldSetPanResponder: (_, gestureState) => {
        if (!enabled) return false;
        const dx = Math.abs(gestureState.dx);
        const dy = Math.abs(gestureState.dy);
        // Only claim gesture if it's distinctly horizontal and has moved enough
        // This ensures vertical scrollview scrolling is never interrupted
        return dx > 24 && dx > dy * 2.2;
      },
      onPanResponderRelease: (_, gestureState) => {
        if (!enabled) return;
        const now = Date.now();
        // Prevent accidental multi-swipes in rapid succession
        if (now - lastSwipeTime.current < 450) return;

        const { dx, vx } = gestureState;
        const isSwipeLeft = dx < -45 || (dx < -20 && vx < -0.3);
        const isSwipeRight = dx > 45 || (dx > 20 && vx > 0.3);

        const currentIndex = TAB_ORDER.indexOf(currentTab);
        if (currentIndex === -1) return;

        if (isSwipeLeft && currentIndex < TAB_ORDER.length - 1) {
          lastSwipeTime.current = now;
          const nextTab = TAB_ORDER[currentIndex + 1];
          router.navigate(TAB_ROUTES[nextTab]);
        } else if (isSwipeRight && currentIndex > 0) {
          lastSwipeTime.current = now;
          const prevTab = TAB_ORDER[currentIndex - 1];
          router.navigate(TAB_ROUTES[prevTab]);
        }
      },
    }),
  ).current;

  return (
    <View style={styles.container} {...panResponder.panHandlers}>
      {children}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
