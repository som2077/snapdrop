import React from "react";
import {
  View,
  TouchableOpacity,
  StyleSheet,
  Platform,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import LottieView, { type AnimationObject } from "lottie-react-native";
import IconSmartHome from "@tabler/icons-react-native/dist/esm/icons/IconSmartHome";
import IconSmartHomeFilled from "@tabler/icons-react-native/dist/esm/icons/IconSmartHomeFilled";
import IconPlayerPlay from "@tabler/icons-react-native/dist/esm/icons/IconPlayerPlay";
import IconPlayerPlayFilled from "@tabler/icons-react-native/dist/esm/icons/IconPlayerPlayFilled";
import IconSettingsOutline from "@tabler/icons-react-native/dist/esm/icons/IconSettings";
import IconSettingsFilled from "@tabler/icons-react-native/dist/esm/icons/IconSettingsFilled";
import { Colors } from "../theme/colors";

export interface CustomTabBarProps {
  state: {
    index: number;
    routes: Array<{
      key: string;
      name: string;
      params?: any;
    }>;
  };
  descriptors: Record<string, any>;
  navigation: {
    emit: (event: any) => any;
    navigate: (name: string, params?: any) => void;
  };
}

interface TabConfig {
  label: string;
  activeIcon?: React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;
  inactiveIcon?: React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;
  animation?: AnimationObject;
}

const HOME_ICON = require("../../assets/lookai-nav/home.json") as AnimationObject;
const EXPLORE_ICON = require("../../assets/lookai-nav/explore.json") as AnimationObject;

const TAB_CONFIGS: Record<string, TabConfig> = {
  index: {
    label: "Download",
    animation: HOME_ICON,
  },
  history: {
    label: "Library",
    animation: EXPLORE_ICON,
  },
  settings: {
    label: "Settings",
    activeIcon: IconSettingsFilled,
    inactiveIcon: IconSettingsOutline,
  },
};

export interface StandaloneTabBarProps {
  activeIndex: number;
  onTabPress: (index: number) => void;
}

export const StandaloneTabBar: React.FC<StandaloneTabBarProps> = ({
  activeIndex,
  onTabPress,
}) => {
  const insets = useSafeAreaInsets();
  const tabs: Array<{ key: string; config: TabConfig }> = [
    { key: "index", config: TAB_CONFIGS.index },
    { key: "history", config: TAB_CONFIGS.history },
    { key: "settings", config: TAB_CONFIGS.settings },
  ];

  const bottomInset = Math.max(insets.bottom, Platform.OS === "ios" ? 14 : 10);

  return (
    <View style={[styles.tabBarContainer, { paddingBottom: bottomInset }]}>
      <View style={styles.tabBarInner}>
        {tabs.map((tab, idx) => {
          const isFocused = activeIndex === idx;
          const config = tab.config;

          return (
            <TouchableOpacity
              key={tab.key}
              accessibilityRole="button"
              accessibilityState={isFocused ? { selected: true } : {}}
              accessibilityLabel={config.label}
              onPress={() => onTabPress(idx)}
              style={styles.tabItem}
              activeOpacity={0.75}
            >
              <View style={[styles.iconContainer, isFocused && styles.iconContainerActive]}>
                {config.animation ? (
                  <LottieView
                    source={config.animation}
                    progress={isFocused ? 1 : 0}
                    autoPlay={false}
                    loop={false}
                    style={styles.lottieIcon}
                  />
                ) : config.activeIcon ? React.createElement(isFocused ? config.activeIcon : config.inactiveIcon!, {
                  size: 25,
                  color: isFocused ? Colors.tabActiveIcon : Colors.tabInactiveIcon,
                  strokeWidth: 2,
                }) : null}
              </View>

            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};

export const CustomTabBar: React.FC<CustomTabBarProps> = ({
  state,
  descriptors,
  navigation,
}) => {
  const insets = useSafeAreaInsets();
  const currentRoute = state.routes[state.index];
  const currentOptions = currentRoute
    ? descriptors[currentRoute.key]?.options
    : undefined;

  // Hide tab bar if current active screen requests it (e.g. WhatsApp status screen or modals)
  if (currentOptions?.tabBarStyle?.display === "none") {
    return null;
  }

  // Strictly filter routes: only allow configured tabs (Download, Library, Settings)
  const visibleRoutes = state.routes.filter((route) => {
    if (!TAB_CONFIGS[route.name]) {
      return false;
    }

    const { options } = descriptors[route.key] || {};
    if ((options as any)?.href === null) {
      return false;
    }
    if (options?.tabBarItemStyle?.display === "none") {
      return false;
    }

    return true;
  });

  const bottomInset = Math.max(insets.bottom, Platform.OS === "ios" ? 14 : 10);

  return (
    <View style={[styles.tabBarContainer, { paddingBottom: bottomInset }]}>
      <View style={styles.tabBarInner}>
        {visibleRoutes.map((route) => {
          const { options } = descriptors[route.key] || {};
          const isFocused = state.routes[state.index]?.key === route.key;
          const config = TAB_CONFIGS[route.name];

          const onPress = () => {
            const event = navigation.emit({
              type: "tabPress",
              target: route.key,
              canPreventDefault: true,
            });

            if (!isFocused && !event.defaultPrevented) {
              navigation.navigate(route.name);
            }
          };

          const onLongPress = () => {
            navigation.emit({
              type: "tabLongPress",
              target: route.key,
            });
          };

          return (
            <TouchableOpacity
              key={route.key}
              accessibilityRole="button"
              accessibilityState={isFocused ? { selected: true } : {}}
              accessibilityLabel={
                options?.tabBarAccessibilityLabel || config.label
              }
              onPress={onPress}
              onLongPress={onLongPress}
              style={styles.tabItem}
              activeOpacity={0.75}
            >
              {/* Apple HIG Tab Icon */}
              <View style={[styles.iconContainer, isFocused && styles.iconContainerActive]}>
                {config.animation ? (
                  <LottieView source={config.animation} progress={isFocused ? 1 : 0} autoPlay={false} loop={false} style={styles.lottieIcon} />
                ) : config.activeIcon ? React.createElement(isFocused ? config.activeIcon : config.inactiveIcon!, {
                  size: 25,
                  color: isFocused ? Colors.tabActiveIcon : Colors.tabInactiveIcon,
                  strokeWidth: 2,
                }) : null}
              </View>

            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  tabBarContainer: {
    backgroundColor: "rgba(0, 0, 0, 0.94)",
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(255, 255, 255, 0.14)",
    overflow: "hidden",
  },
  tabBarInner: {
    flexDirection: "row",
    alignItems: "center",
    height: 46,
    paddingHorizontal: 12,
  },
  tabItem: {
    flex: 1,
    height: 46,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 0,
  },
  iconContainer: {
    width: 60,
    height: 36,
    justifyContent: "center",
    alignItems: "center",
    borderRadius: 999,
    overflow: "hidden",
  },
  iconContainerActive: {
    backgroundColor: "rgba(255, 255, 255, 0.14)",
  },
  lottieIcon: {
    width: 25,
    height: 25,
  },
});
