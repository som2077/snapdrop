import React, { useEffect } from "react";
import { Tabs } from "expo-router";
import { StatusBar } from "react-native";
import { CustomTabBar } from "../components/CustomTabBar";
import { InitialPermissionModal } from "../components/InitialPermissionModal";
import { Colors } from "../theme/colors";
import { ApiService } from "../services/api";
import { NotificationService } from "../services/notificationService";

export default function RootLayout() {
  useEffect(() => {
    // Proactive background keep-alive / warmup
    ApiService.pingBackend().catch(() => {});
    NotificationService.init().catch(() => {});
  }, []);

  return (
    <>
      <StatusBar barStyle="light-content" backgroundColor={Colors.tabBarBg} />
      <Tabs
        tabBar={(props) => <CustomTabBar {...props} />}
        screenOptions={{
          headerShown: false,
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: "Download",
          }}
        />
        <Tabs.Screen
          name="history"
          options={{
            title: "Play",
          }}
        />
        <Tabs.Screen
          name="settings"
          options={{
            title: "Settings",
          }}
        />
        <Tabs.Screen
          name="whatsapp"
          options={{
            href: null,
          }}
        />
        <Tabs.Screen
          name="share"
          options={{
            href: null,
          }}
        />
      </Tabs>

      {/* First-time app open permission dialog */}
      <InitialPermissionModal />
    </>
  );
}
