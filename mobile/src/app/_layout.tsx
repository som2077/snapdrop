import React, { useEffect } from "react";
import { Tabs, useRouter } from "expo-router";
import { StatusBar } from "react-native";
import * as Notifications from "expo-notifications";
import { CustomTabBar } from "../components/CustomTabBar";
import { InitialPermissionModal } from "../components/InitialPermissionModal";
import { Colors } from "../theme/colors";
import { ApiService } from "../services/api";
import { NotificationService } from "../services/notificationService";
import { AdService } from "../services/adService";

export default function RootLayout() {
  const router = useRouter();

  useEffect(() => {
    // Proactive background keep-alive / warmup & ad initialization
    ApiService.pingBackend().catch(() => {});
    NotificationService.init().catch(() => {});
    AdService.initialize().catch(() => {});

    const subscription = Notifications.addNotificationResponseReceivedListener(
      () => {
        router.push("/history");
      },
    );

    return () => {
      subscription.remove();
    };
  }, [router]);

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
            title: "Library",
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
            tabBarStyle: { display: "none" },
            tabBarItemStyle: { display: "none" },
          }}
        />
        <Tabs.Screen
          name="share"
          options={{
            href: null,
            tabBarStyle: { display: "none" },
            tabBarItemStyle: { display: "none" },
          }}
        />
      </Tabs>

      {/* First-time app open permission dialog */}
      <InitialPermissionModal />
    </>
  );
}
