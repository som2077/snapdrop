import { Platform, PermissionsAndroid } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

const INITIAL_PERMISSIONS_KEY = "@snapdrop_initial_permissions_requested_v1";

export const PermissionService = {
  async hasRequestedInitialPermissions(): Promise<boolean> {
    try { return (await AsyncStorage.getItem(INITIAL_PERMISSIONS_KEY)) === "true"; }
    catch { return false; }
  },
  async markInitialPermissionsRequested(): Promise<void> {
    try { await AsyncStorage.setItem(INITIAL_PERMISSIONS_KEY, "true"); } catch {}
  },
  // Downloads are saved through the system media library without broad read access.
  async checkPermissionsGranted(): Promise<boolean> { return true; },
  async requestAllPermissions(): Promise<{ mediaGranted: boolean; notificationsGranted: boolean }> {
    let notificationsGranted = true;
    if (Platform.OS === "android" && Number(Platform.Version) >= 33) {
      try {
        notificationsGranted = (await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
        )) === PermissionsAndroid.RESULTS.GRANTED;
      } catch { notificationsGranted = false; }
    }
    await this.markInitialPermissionsRequested();
    return { mediaGranted: true, notificationsGranted };
  },
};
