import React from "react";
import { Tabs } from "expo-router";
import { StatusBar } from "react-native";
import { CustomTabBar } from "../components/CustomTabBar";
import { Colors } from "../theme/colors";

export default function RootLayout() {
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
      </Tabs>
    </>
  );
}
