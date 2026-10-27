import React from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Platform,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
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
  activeIcon: keyof typeof Ionicons.glyphMap;
  inactiveIcon: keyof typeof Ionicons.glyphMap;
}

const TAB_CONFIGS: Record<string, TabConfig> = {
  index: {
    label: "Download",
    activeIcon: "arrow-down-circle",
    inactiveIcon: "arrow-down-circle-outline",
  },
  history: {
    label: "Library",
    activeIcon: "play-circle",
    inactiveIcon: "play-circle-outline",
  },
  settings: {
    label: "Settings",
    activeIcon: "settings",
    inactiveIcon: "settings-outline",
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
              <View style={styles.iconContainer}>
                <Ionicons
                  name={isFocused ? config.activeIcon : config.inactiveIcon}
                  size={23}
                  color={
                    isFocused ? Colors.tabActiveIcon : Colors.tabInactiveIcon
                  }
                />
              </View>

              <Text
                style={[
                  styles.tabLabel,
                  isFocused ? styles.tabLabelActive : styles.tabLabelInactive,
                ]}
              >
                {config.label}
              </Text>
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
              <View style={styles.iconContainer}>
                <Ionicons
                  name={isFocused ? config.activeIcon : config.inactiveIcon}
                  size={23}
                  color={
                    isFocused ? Colors.tabActiveIcon : Colors.tabInactiveIcon
                  }
                />
              </View>

              {/* Apple HIG Tab Label */}
              <Text
                style={[
                  styles.tabLabel,
                  isFocused ? styles.tabLabelActive : styles.tabLabelInactive,
                ]}
              >
                {config.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  tabBarContainer: {
    backgroundColor: Colors.tabBarBg,
    paddingTop: 8,
  },
  tabBarInner: {
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "center",
    paddingHorizontal: 12,
  },
  tabItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 2,
  },
  iconContainer: {
    width: 32,
    height: 28,
    justifyContent: "center",
    alignItems: "center",
  },
  tabLabel: {
    fontSize: 10.5,
    marginTop: 3,
    textAlign: "center",
    letterSpacing: 0.15,
  },
  tabLabelActive: {
    fontWeight: "600",
    color: Colors.tabActiveText,
  },
  tabLabelInactive: {
    fontWeight: "500",
    color: Colors.tabInactiveText,
  },
});
