import React from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Platform,
} from "react-native";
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
    label: "Play",
    activeIcon: "play-circle",
    inactiveIcon: "play-circle-outline",
  },
  settings: {
    label: "Settings",
    activeIcon: "settings",
    inactiveIcon: "settings-outline",
  },
};

export const CustomTabBar: React.FC<CustomTabBarProps> = ({
  state,
  descriptors,
  navigation,
}) => {
  const currentRoute = state.routes[state.index];
  const currentOptions = currentRoute
    ? descriptors[currentRoute.key]?.options
    : undefined;

  // Hide tab bar if current active screen requests it (e.g. WhatsApp status screen or modals)
  if (currentOptions?.tabBarStyle?.display === "none") {
    return null;
  }

  // Strictly filter routes: only allow configured tabs (Download, Play, Settings)
  const visibleRoutes = state.routes.filter((route) => {
    // Only allow tabs defined in TAB_CONFIGS
    if (!TAB_CONFIGS[route.name]) {
      return false;
    }

    const { options } = descriptors[route.key] || {};

    // Skip hidden routes
    if ((options as any)?.href === null) {
      return false;
    }

    if (options?.tabBarItemStyle?.display === "none") {
      return false;
    }

    return true;
  });

  return (
    <View style={styles.tabBarContainer}>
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
              activeOpacity={0.7}
            >
              {/* Capsule Pill Indicator matching 234.jpeg & 2342.jpeg */}
              <View
                style={[styles.pillContainer, isFocused && styles.activePill]}
              >
                <Ionicons
                  name={isFocused ? config.activeIcon : config.inactiveIcon}
                  size={23}
                  color={
                    isFocused ? Colors.tabActiveIcon : Colors.tabInactiveIcon
                  }
                />
              </View>

              {/* Tab Label */}
              <Text style={styles.tabLabel}>{config.label}</Text>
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
    paddingBottom: Platform.OS === "ios" ? 34 : 34,
  },
  tabBarInner: {
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "center",
    paddingHorizontal: 8,
  },
  tabItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  pillContainer: {
    width: 62,
    height: 32,
    borderRadius: 16,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "transparent",
  },
  activePill: {
    backgroundColor: Colors.tabActivePill, // Deep slate blue pill #1F3A60
    borderRadius: 50,
  },
  tabLabel: {
    fontSize: 12,
    marginTop: 4,
    textAlign: "center",
    letterSpacing: 0.2,
    fontWeight: "500",
    color: Colors.tabInactiveText,
  },
});
