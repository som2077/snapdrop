import { Platform, PermissionsAndroid } from "react-native";
import * as MediaLibrary from "expo-media-library/legacy";
import AsyncStorage from "@react-native-async-storage/async-storage";

const INITIAL_PERMISSIONS_KEY = "@snapdrop_initial_permissions_requested_v1";

export const PermissionService = {
  /**
   * Checks if initial first-time permission prompt has already been shown.
   */
  async hasRequestedInitialPermissions(): Promise<boolean> {
    try {
      const value = await AsyncStorage.getItem(INITIAL_PERMISSIONS_KEY);
      return value === "true";
    } catch {
      return false;
    }
  },

  /**
   * Marks that the initial permission request has been presented to the user.
   */
  async markInitialPermissionsRequested(): Promise<void> {
    try {
      await AsyncStorage.setItem(INITIAL_PERMISSIONS_KEY, "true");
    } catch {}
  },

  /**
   * Checks if media/gallery permissions are already fully granted.
   */
  async checkPermissionsGranted(): Promise<boolean> {
    try {
      const { status } = await MediaLibrary.getPermissionsAsync();
      return status === "granted";
    } catch {
      return false;
    }
  },

  /**
   * Requests all essential permissions at once:
   * - MediaLibrary (Gallery save / DCIM access)
   * - Granular Android 13+ permissions (Images, Video, Audio, Notifications)
   * - Legacy Android storage permissions (READ/WRITE_EXTERNAL_STORAGE)
   */
  async requestAllPermissions(): Promise<{
    mediaGranted: boolean;
    notificationsGranted: boolean;
  }> {
    let mediaGranted = false;
    let notificationsGranted = false;

    // 1. Request MediaLibrary permissions via Expo
    try {
      const { status } = await MediaLibrary.requestPermissionsAsync(true);
      mediaGranted = status === "granted";
    } catch (e) {
      console.warn("MediaLibrary permission request error:", e);
    }

    // 2. Request Android Native Permissions
    if (Platform.OS === "android") {
      try {
        const sdkVersion =
          typeof Platform.Version === "number"
            ? Platform.Version
            : parseInt(String(Platform.Version), 10);

        if (sdkVersion >= 33) {
          // Android 13+ (API 33+) granular media + notification permissions
          const results = await PermissionsAndroid.requestMultiple([
            PermissionsAndroid.PERMISSIONS.READ_MEDIA_IMAGES,
            PermissionsAndroid.PERMISSIONS.READ_MEDIA_VIDEO,
            PermissionsAndroid.PERMISSIONS.READ_MEDIA_AUDIO,
            PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
          ]);

          const img =
            results[PermissionsAndroid.PERMISSIONS.READ_MEDIA_IMAGES] ===
            PermissionsAndroid.RESULTS.GRANTED;
          const vid =
            results[PermissionsAndroid.PERMISSIONS.READ_MEDIA_VIDEO] ===
            PermissionsAndroid.RESULTS.GRANTED;
          if (img || vid) mediaGranted = true;

          notificationsGranted =
            results[PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS] ===
            PermissionsAndroid.RESULTS.GRANTED;
        } else {
          // Android 12 and below (API < 33) storage permissions
          const results = await PermissionsAndroid.requestMultiple([
            PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE,
            PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE,
          ]);

          const write =
            results[
              PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE
            ] === PermissionsAndroid.RESULTS.GRANTED;
          const read =
            results[PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE] ===
            PermissionsAndroid.RESULTS.GRANTED;
          if (write || read) mediaGranted = true;
          notificationsGranted = true;
        }
      } catch (err) {
        console.warn("Native Android permissions request error:", err);
      }
    } else {
      notificationsGranted = true;
    }

    await this.markInitialPermissionsRequested();
    return { mediaGranted, notificationsGranted };
  },
};
