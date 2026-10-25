import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

// Configure how notifications appear when app is in foreground
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

let isChannelInitialized = false;

export const NotificationService = {
  /**
   * Initialize notification channels on Android.
   */
  async init(): Promise<void> {
    if (isChannelInitialized) return;
    try {
      if (Platform.OS === "android") {
        await Notifications.setNotificationChannelAsync("snapdrop_downloads", {
          name: "SnapDrop Downloads",
          importance: Notifications.AndroidImportance.HIGH,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: "#FFC000",
        });
      }
      isChannelInitialized = true;
    } catch (e) {
      console.warn("Could not create notification channel:", e);
    }
  },

  /**
   * Shows a download finished notification in notification tray.
   */
  async notifyDownloadComplete(title: string, fileUri?: string): Promise<void> {
    try {
      await this.init();
      const safeTitle = (title || "Media file").trim();
      const displayTitle =
        safeTitle.length > 40 ? `${safeTitle.substring(0, 37)}...` : safeTitle;

      await Notifications.scheduleNotificationAsync({
        content: {
          title: "Download Complete! 🎉",
          body: `"${displayTitle}" saved to Gallery.`,
          data: { fileUri },
          sound: true,
          ...(Platform.OS === "android"
            ? { channelId: "snapdrop_downloads" }
            : {}),
        },
        trigger: null, // immediate delivery
      });
    } catch (err) {
      // Non-blocking fallback if notification permission was revoked
      console.warn("Notification delivery skipped or denied:", err);
    }
  },

  /**
   * Shows a download failed notification in notification tray.
   */
  async notifyDownloadFailed(title: string, reason?: string): Promise<void> {
    try {
      await this.init();
      const safeTitle = (title || "Media file").trim();
      const displayTitle =
        safeTitle.length > 40 ? `${safeTitle.substring(0, 37)}...` : safeTitle;

      await Notifications.scheduleNotificationAsync({
        content: {
          title: "Download Failed",
          body: reason
            ? `"${displayTitle}": ${reason}`
            : `Could not complete download for "${displayTitle}".`,
          sound: false,
          ...(Platform.OS === "android"
            ? { channelId: "snapdrop_downloads" }
            : {}),
        },
        trigger: null,
      });
    } catch (err) {
      console.warn("Notification delivery skipped or denied:", err);
    }
  },
};
