import React, { useEffect } from "react";
import { Tabs, useRouter } from "expo-router";
import { StatusBar } from "react-native";
import * as Notifications from "expo-notifications";
import { InitialPermissionModal } from "../components/InitialPermissionModal";
import { KitProvider } from "@/lib/kit";
import { Colors } from "../theme/colors";
import { ApiService } from "../services/api";
import { NotificationService } from "../services/notificationService";
import { AdService } from "../services/adService";

const kitColors = {
  dark: {
    background: Colors.background,
    foreground: Colors.text,
    card: Colors.backgroundCard,
    cardForeground: Colors.text,
    popover: Colors.backgroundElevated,
    muted: Colors.backgroundQuaternary,
    mutedForeground: "#A3A3AD",
    border: "#29292D",
    input: "#303036",
    primary: Colors.primary,
    primaryForeground: Colors.primaryText,
    secondary: Colors.backgroundElevated,
    secondaryForeground: Colors.text,
  },
};

export default function RootLayout() {
  const router = useRouter();

  useEffect(() => {
    // Proactive background keep-alive / warmup & ad initialization
    ApiService.pingBackend().catch(() => {});
    NotificationService.init().catch(() => {});
    AdService.initialize().catch(() => {});

    const subscription = Notifications.addNotificationResponseReceivedListener(
      () => {
        router.push("/?tab=1");
      },
    );

    return () => {
      subscription.remove();
    };
  }, [router]);

  return (
    <KitProvider scheme="dark" accent={Colors.primary} colors={kitColors}>
      <StatusBar barStyle="light-content" backgroundColor={Colors.tabBarBg} />
      <Tabs
        tabBar={() => null}
        screenOptions={{
          headerShown: false,
          tabBarStyle: { display: "none" },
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
    </KitProvider>
  );
}
