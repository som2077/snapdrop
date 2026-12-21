import { Design } from "../theme/design";
import React, { useState, useEffect, useRef } from "react";
import { useRouter } from "expo-router";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ScrollView,
  StatusBar,
  Image,
  Dimensions,
  TextInput,
  ActivityIndicator,
  AppState,
  Linking,
  Platform,
} from "react-native";
import * as Notifications from "expo-notifications";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons, FontAwesome6 } from "@expo/vector-icons";
import { Switch } from "../components/ui/switch";
import {
  StorageService,
  AppSettings,
  defaultSettings,
} from "../services/storage";
import { Colors } from "../theme/colors";
import { AppBottomSheet } from "../components/AppBottomSheet";
import { NavbarBlurTarget, NavbarGlass } from "../components/NavbarGlass";
import { SearchBar } from "../components/ui/search-bar";
import { AdService } from "../services/adService";
import { NotificationService } from "../services/notificationService";

const { height: SCREEN_HEIGHT } = Dimensions.get("window");

interface SupportedPlatform {
  name: string;
  tag: string;
  icon: keyof typeof FontAwesome6.glyphMap;
  color: string;
  features: string;
}

const PLATFORMS: SupportedPlatform[] = [
  {
    name: "YouTube",
    tag: "Videos, Shorts, Music",
    icon: "youtube",
    color: "#FF0000",
    features: "Public videos where access and formats are available",
  },
  {
    name: "Instagram",
    tag: "Reels, Posts, Carousels",
    icon: "instagram",
    color: "#E1306C",
    features: "Full album carousel and high-res photos",
  },
  {
    name: "TikTok",
    tag: "HD Videos & Sounds",
    icon: "tiktok",
    color: "#000000",
    features: "Public media where downloads are permitted",
  },
  {
    name: "Facebook",
    tag: "Watch Videos & Reels",
    icon: "facebook",
    color: "#1877F2",
    features: "Public posts where media is available",
  },
  {
    name: "Twitter / X",
    tag: "Clips & GIF Videos",
    icon: "x-twitter",
    color: "#000000",
    features: "High-framerate MP4 direct streams",
  },
  {
    name: "WhatsApp",
    tag: "Status Saver",
    icon: "whatsapp",
    color: "#25D366",
    features: "Instant save for video and photo statuses",
  },
  {
    name: "Pinterest",
    tag: "Pins & Photo Albums",
    icon: "pinterest",
    color: "#BD081C",
    features: "Original resolution image & video pins",
  },
];

type ActiveSheet = "none" | "platforms" | "policy" | "server";

export function SettingsContent() {
  const insets = useSafeAreaInsets();
  const headerBlurTarget = useRef<View>(null);
  const [headerHeight, setHeaderHeight] = useState(150);
  const [settings, setSettings] = useState<AppSettings>(defaultSettings);
  const [backendUrl, setBackendUrl] = useState(defaultSettings.backendUrl);
  const [activeSheet, setActiveSheet] = useState<ActiveSheet>("none");
  const [devModeEnabled, setDevModeEnabled] = useState(false);
  const [testingServer, setTestingServer] = useState(false);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [settingsSearch, setSettingsSearch] = useState("");
  const [notificationPermissionGranted, setNotificationPermissionGranted] =
    useState(false);

  // Hidden Easter Egg developer tap counter (5 taps on version)
  const devTapCountRef = useRef(0);
  const devTapTimerRef = useRef<any>(null);

  useEffect(() => {
    let active = true;
    StorageService.getSettings().then((s) => {
      if (!active) return;
      setSettings(s);
      setBackendUrl(s.backendUrl || defaultSettings.backendUrl);
    });
    return () => {
      active = false;
      if (devTapTimerRef.current) clearTimeout(devTapTimerRef.current);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const refreshNotificationPermission = async () => {
      try {
        await NotificationService.init();
        const allowed =
          await NotificationService.areSystemNotificationsAllowed();
        if (active) setNotificationPermissionGranted(allowed);
      } catch {
        if (active) setNotificationPermissionGranted(false);
      }
    };

    void refreshNotificationPermission();
    const appStateSubscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void refreshNotificationPermission();
    });

    return () => {
      active = false;
      appStateSubscription.remove();
    };
  }, []);

  const toggleClipboard = async (val: boolean) => {
    setSettings((prev) => ({ ...prev, autoDetectClipboard: val }));
    await StorageService.saveSettings({ autoDetectClipboard: val });
  };

  const toggleGallery = async (val: boolean) => {
    setSettings((prev) => ({ ...prev, saveToGallery: val }));
    await StorageService.saveSettings({ saveToGallery: val });
  };

  const toggleNotifications = async (enabled: boolean) => {
    setSettings((prev) => ({ ...prev, notificationsEnabled: enabled }));
    await StorageService.saveSettings({ notificationsEnabled: enabled });
    if (!enabled) return;

    try {
      let permission = await Notifications.getPermissionsAsync();
      const hasPermission = () =>
        permission.granted ||
        (Platform.OS === "ios" &&
          permission.ios?.status ===
            Notifications.IosAuthorizationStatus.PROVISIONAL);

      if (!hasPermission() && permission.canAskAgain) {
        permission = await Notifications.requestPermissionsAsync();
      }

      const allowed =
        hasPermission() &&
        (await NotificationService.areSystemNotificationsAllowed());
      setNotificationPermissionGranted(allowed);
      if (!allowed) {
        Alert.alert(
          "Notifications are off",
          "Allow SnapDrop notifications in system settings to receive download updates.",
          [
            { text: "Not now", style: "cancel" },
            {
              text: "Open settings",
              onPress: () => {
                Linking.openSettings().catch(() => {
                  Alert.alert("Open system settings", "Open your device settings and allow notifications for SnapDrop.");
                });
              },
            },
          ],
        );
      }
    } catch {
      setNotificationPermissionGranted(false);
      Alert.alert(
        "Notifications unavailable",
        "SnapDrop could not check notification permission on this device.",
      );
    }
  };

  const handleResetSettings = () => {
    Alert.alert(
      "Reset to Defaults",
      "Restore all settings and preferences to default values?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Reset",
          style: "destructive",
          onPress: async () => {
            await StorageService.saveSettings(defaultSettings);
            setSettings(defaultSettings);
            setBackendUrl(defaultSettings.backendUrl);
            Alert.alert(
              "Reset Complete",
              "Settings have been restored to defaults.",
            );
          },
        },
      ],
    );
  };

  const handleVersionTap = () => {
    devTapCountRef.current += 1;
    if (devTapTimerRef.current) clearTimeout(devTapTimerRef.current);

    if (devTapCountRef.current >= 5) {
      devTapCountRef.current = 0;
      setDevModeEnabled((prev) => {
        const next = !prev;
        Alert.alert(
          next ? "Developer Mode Active ⚡" : "Developer Mode Off",
          next
            ? "Advanced backend server host settings are now unlocked at the bottom of settings."
            : "Developer server settings have been hidden.",
        );
        return next;
      });
    } else {
      devTapTimerRef.current = setTimeout(() => {
        devTapCountRef.current = 0;
      }, 2000);
    }
  };

  const testServerConnection = async () => {
    setTestingServer(true);
    const start = Date.now();
    try {
      const cleanUrl = backendUrl.replace(/\/+$/, "");
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 6000);
      const res = await fetch(`${cleanUrl}/api/health`, {
        method: "GET",
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      const elapsed = Date.now() - start;
      if (res.ok) {
        setLatencyMs(elapsed);
        Alert.alert(
          "Server Connected! ✅",
          `Latency: ${elapsed}ms\nHost: ${cleanUrl}`,
        );
      } else {
        Alert.alert("Server Responded", `HTTP Status: ${res.status}`);
      }
    } catch {
      Alert.alert("Connection Failed", `Could not reach ${backendUrl}.`);
    } finally {
      setTestingServer(false);
    }
  };

  const handleSaveBackendUrl = async (newUrl: string) => {
    const clean = newUrl.trim().replace(/\/+$/, "");
    setBackendUrl(clean);
    setSettings((prev) => ({ ...prev, backendUrl: clean }));
    await StorageService.saveSettings({ backendUrl: clean });
    setActiveSheet("none");
    setTimeout(() => {
      testServerConnection();
    }, 250);
  };

  const matchesSettingsSearch = (value: string) =>
    value.toLowerCase().includes(settingsSearch.trim().toLowerCase());

  return (
    <View style={styles.container}>
      <StatusBar
        barStyle="light-content"
        translucent
        backgroundColor="transparent"
      />

      <NavbarBlurTarget ref={headerBlurTarget} style={styles.scroll}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={{
            paddingTop: headerHeight,
            paddingBottom: Math.max(insets.bottom, 24) + 60,
          }}
          showsVerticalScrollIndicator={false}
        >
          {/* ======================================================== */}
          {/* SECTION 1: General */}
          {/* ======================================================== */}
          {(!settingsSearch ||
            [
              "General",
              "Save to Gallery",
              "Auto-detect copied links",
              "Download notifications",
            ].some(
              matchesSettingsSearch,
            )) && <Text style={styles.sectionHeader}>General</Text>}

          {/* Save to Gallery */}
          {matchesSettingsSearch("Save to Gallery") && (
            <View style={styles.flatRow}>
              <View style={styles.flatRowLeft}>
                <Ionicons
                  name="images-outline"
                  size={20}
                  color="#FFFFFF"
                  style={styles.rowIcon}
                />
                <Text style={styles.rowTitle}>Save to Gallery</Text>
              </View>
              <Switch
                value={settings.saveToGallery}
                onValueChange={toggleGallery}
                variant="material"
                showGlyph={false}
                thumbColor="#000000"
                size="md"
                accent="#FFFFFF"
                accessibilityLabel="Save to Gallery"
              />
            </View>
          )}

          {/* Auto-detect copied links */}
          {matchesSettingsSearch("Auto-detect copied links") && (
            <View style={styles.flatRow}>
              <View style={styles.flatRowLeft}>
                <Ionicons
                  name="link-outline"
                  size={20}
                  color="#FFFFFF"
                  style={styles.rowIcon}
                />
                <Text style={styles.rowTitle}>Auto-detect copied links</Text>
              </View>
              <Switch
                value={settings.autoDetectClipboard}
                onValueChange={toggleClipboard}
                variant="material"
                showGlyph={false}
                thumbColor="#000000"
                size="md"
                accent="#FFFFFF"
                accessibilityLabel="Auto-detect copied links"
              />
            </View>
          )}

          {/* Download completion notifications */}
          {matchesSettingsSearch("Download notifications") && (
            <View style={styles.flatRow}>
              <View style={styles.flatRowLeft}>
                <Ionicons
                  name="notifications-outline"
                  size={20}
                  color="#FFFFFF"
                  style={styles.rowIcon}
                />
                <Text style={styles.rowTitle}>Download notifications</Text>
              </View>
              <Switch
                value={
                  settings.notificationsEnabled &&
                  notificationPermissionGranted
                }
                onValueChange={toggleNotifications}
                variant="material"
                showGlyph={false}
                thumbColor="#000000"
                size="md"
                accent="#FFFFFF"
                accessibilityLabel="Download notifications"
              />
            </View>
          )}

          {/* ======================================================== */}
          {/* SECTION 2: About */}
          {/* ======================================================== */}
          {(!settingsSearch ||
            [
              "About",
              "Supported platforms",
              "Fair-Use & Privacy",
              "Ad privacy choices",
              "Reset to defaults",
            ].some(matchesSettingsSearch)) && (
            <Text style={styles.sectionHeader}>About</Text>
          )}

          {/* 1. Supported platforms */}
          {matchesSettingsSearch("Supported platforms") && (
            <TouchableOpacity
              style={styles.flatRow}
              activeOpacity={0.7}
              onPress={() => setActiveSheet("platforms")}
            >
              <View style={styles.flatRowLeft}>
                <Ionicons
                  name="globe-outline"
                  size={20}
                  color="#FFFFFF"
                  style={styles.rowIcon}
                />
                <Text style={styles.rowTitle}>Supported platforms</Text>
              </View>
              <View style={styles.flatRowRight}>
                <Text style={styles.rightSubtext}>7 sites</Text>
                <Ionicons
                  name="chevron-forward"
                  size={14}
                  color="#636366"
                  style={styles.chevron}
                />
              </View>
            </TouchableOpacity>
          )}

          {/* 2. Fair-Use & Privacy guidelines */}
          {matchesSettingsSearch("Fair-Use & Privacy") && (
            <TouchableOpacity
              style={styles.flatRow}
              activeOpacity={0.7}
              onPress={() => setActiveSheet("policy")}
            >
              <View style={styles.flatRowLeft}>
                <Ionicons
                  name="shield-checkmark-outline"
                  size={20}
                  color="#FFFFFF"
                  style={styles.rowIcon}
                />
                <Text style={styles.rowTitle}>Fair-Use & Privacy</Text>
              </View>
              <View style={styles.flatRowRight}>
                <Ionicons
                  name="chevron-forward"
                  size={14}
                  color="#636366"
                  style={styles.chevron}
                />
              </View>
            </TouchableOpacity>
          )}

          {/* Ad privacy choices */}
          {matchesSettingsSearch("Ad privacy choices") && (
            <TouchableOpacity
              style={styles.flatRow}
              activeOpacity={0.7}
              onPress={async () => {
                const shown = await AdService.showPrivacyOptionsForm();
                if (!shown) {
                  Alert.alert(
                    "Ad privacy choices",
                    "Additional ad privacy controls are not required on this device.",
                  );
                }
              }}
            >
              <View style={styles.flatRowLeft}>
                <Ionicons
                  name="options-outline"
                  size={20}
                  color="#FFFFFF"
                  style={styles.rowIcon}
                />
                <Text style={styles.rowTitle}>Ad privacy choices</Text>
              </View>
              <View style={styles.flatRowRight}>
                <Ionicons
                  name="chevron-forward"
                  size={14}
                  color="#636366"
                  style={styles.chevron}
                />
              </View>
            </TouchableOpacity>
          )}

          {/* 4. Reset to defaults */}
          {matchesSettingsSearch("Reset to defaults") && (
            <TouchableOpacity
              style={styles.flatRow}
              activeOpacity={0.7}
              onPress={handleResetSettings}
            >
              <View style={styles.flatRowLeft}>
                <Ionicons
                  name="refresh-outline"
                  size={20}
                  color="#FFFFFF"
                  style={styles.rowIcon}
                />
                <Text style={styles.rowTitle}>Reset to defaults</Text>
              </View>
              <View style={styles.flatRowRight}>
                <Ionicons
                  name="chevron-forward"
                  size={14}
                  color="#636366"
                  style={styles.chevron}
                />
              </View>
            </TouchableOpacity>
          )}

          {/* ======================================================== */}
          {/* SECTION 3: DEVELOPER (Secret Easter Egg - Unlocked via 5 Taps) */}
          {/* ======================================================== */}
          {devModeEnabled && (
            <>
              <Text style={[styles.sectionHeader, { color: Colors.primary }]}>
                Developer Engine ⚡
              </Text>

              <TouchableOpacity
                style={styles.flatRow}
                activeOpacity={0.7}
                onPress={() => setActiveSheet("server")}
              >
                <View style={styles.flatRowLeft}>
                  <Ionicons
                    name="server-outline"
                    size={20}
                    color="#FFFFFF"
                    style={styles.rowIcon}
                  />
                  <Text style={styles.rowTitle}>Backend server host</Text>
                </View>
                <View style={styles.flatRowRight}>
                  <Text
                    style={[styles.rightSubtext, { maxWidth: 120 }]}
                    numberOfLines={1}
                  >
                    {backendUrl
                      ? backendUrl.replace(/^https?:\/\//, "")
                      : "Default"}
                  </Text>
                  <Ionicons
                    name="chevron-forward"
                    size={14}
                    color="#636366"
                    style={styles.chevron}
                  />
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.flatRow}
                activeOpacity={0.7}
                onPress={testServerConnection}
                disabled={testingServer}
              >
                <View style={styles.flatRowLeft}>
                  <Ionicons
                    name="pulse-outline"
                    size={20}
                    color="#FFFFFF"
                    style={styles.rowIcon}
                  />
                  <Text style={styles.rowTitle}>Test connection</Text>
                </View>
                <View style={styles.flatRowRight}>
                  {testingServer ? (
                    <ActivityIndicator size="small" color={Colors.primary} />
                  ) : (
                    <View style={styles.pingPill}>
                      <Text style={styles.pingPillText}>
                        {latencyMs ? `${latencyMs}ms` : "Ping"}
                      </Text>
                    </View>
                  )}
                  <Ionicons
                    name="chevron-forward"
                    size={14}
                    color="#636366"
                    style={styles.chevron}
                  />
                </View>
              </TouchableOpacity>
            </>
          )}

          {/* Clean Minimalist App Footer with 5-tap Easter Egg */}
          <View style={styles.footerContainer}>
            <Image
              source={require("../../assets/Glossy Orange Download Button.png")}
              style={styles.appIcon}
              resizeMode="contain"
            />
            <Text style={styles.appName}>SnapDrop</Text>
            <TouchableOpacity activeOpacity={0.65} onPress={handleVersionTap}>
              <Text style={styles.versionLabel}>Version 1.0.0</Text>
            </TouchableOpacity>
            <Text style={styles.copyrightLabel}>
              Download Anything. From Anywhere.
            </Text>
          </View>
        </ScrollView>
      </NavbarBlurTarget>
      <View
        onLayout={(event) => setHeaderHeight(event.nativeEvent.layout.height)}
        style={[
          styles.headerContainer,
          { paddingTop: Math.max(insets.top, 16) + 10 },
        ]}
      >
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <NavbarGlass target={headerBlurTarget} />
        </View>
        <View style={styles.headerRow}>
          <Text style={styles.headerTitle}>Settings and activity</Text>
        </View>
        <SearchBar
          value={settingsSearch}
          onChangeText={setSettingsSearch}
          onClear={() => setSettingsSearch("")}
          placeholder="Search settings"
          variant="filled"
          size="md"
          showCancel={false}
          style={{ marginBottom: 10 }}
        />
      </View>

      {/* ======================================================== */}
      {/* INDUSTRY-STANDARD DRAG-TO-DISMISS BOTTOM SHEETS           */}
      {/* ======================================================== */}

      {/* SUPPORTED PLATFORMS SHEET */}
      <AppBottomSheet
        visible={activeSheet === "platforms"}
        onClose={() => setActiveSheet("none")}
        title="Supported Platforms"
        subtitle="SnapDrop seamlessly parses video and audio media across all major networks:"
        scrollable
        maxHeight={SCREEN_HEIGHT * 0.8}
        rightAction={
          <TouchableOpacity
            onPress={() => setActiveSheet("none")}
            style={styles.sheetDoneBtn}
          >
            <Text style={styles.sheetDoneText}>Done</Text>
          </TouchableOpacity>
        }
      >
        {PLATFORMS.map((p, idx) => (
          <View key={idx} style={styles.platformRow}>
            <View
              style={[styles.platformIconCircle, { backgroundColor: p.color }]}
            >
              <FontAwesome6 name={p.icon} brand size={20} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.platformName}>{p.name}</Text>
              <Text style={styles.platformTag}>{p.tag}</Text>
              <Text style={styles.platformFeatures}>{p.features}</Text>
            </View>
            <View style={styles.supportedCheck}>
              <Ionicons
                name="checkmark-circle"
                size={18}
                color={Colors.systemGreen}
              />
            </View>
          </View>
        ))}
      </AppBottomSheet>

      {/* PRIVACY & FAIR-USE POLICY SHEET */}
      <AppBottomSheet
        visible={activeSheet === "policy"}
        onClose={() => setActiveSheet("none")}
        title="Privacy & Fair-Use"
        scrollable
        maxHeight={SCREEN_HEIGHT * 0.8}
        rightAction={
          <TouchableOpacity
            onPress={() => setActiveSheet("none")}
            style={styles.sheetDoneBtn}
          >
            <Text style={styles.sheetDoneText}>Done</Text>
          </TouchableOpacity>
        }
      >
        <View style={styles.policyContent}>
          <Text style={styles.policyHeading}>Privacy policy</Text>
          <Text style={styles.policyText}>
            SnapDrop saves downloaded files and download history on your device.
            When you submit a link, the link may be sent to the configured
            extraction server and to the source website. Some downloads pass
            through that server. The server may process the link and media
            transiently and keep operational logs.
          </Text>
          <Text style={styles.policyHeading}>Advertising</Text>
          <Text style={styles.policyText}>
            The app includes Google Mobile Ads. The ad provider may process
            device identifiers, ad interactions and diagnostic data under its
            own privacy terms. Review the final ad configuration and Play Data
            safety declaration before release.
          </Text>
          <Text style={styles.policyHeading}>Permissions</Text>
          <Text style={styles.policyText}>
            Internet accesses the extraction server, media sources and ads.
            Notification permission, if granted, shows download status. Android
            saves new downloads to the media library without broad permission to
            read your existing photos, videos or audio. Clipboard checks for a
            media link only when you enable auto-detect.
          </Text>
          <Text style={styles.policyHeading}>Your controls</Text>
          <Text style={styles.policyText}>
            You can turn off clipboard detection and gallery saving in Settings,
            deny notifications in Android Settings, delete items from Library,
            and remove local app data by uninstalling the app. Server logs and
            ad-provider data may follow their separate retention policies.
          </Text>
          <Text style={styles.policyHeading}>Content and rights</Text>
          <Text style={styles.policyText}>
            Download only content you own or have permission to save. Respect
            each source&apos;s terms and applicable copyright law. SnapDrop is
            independent of the listed social platforms.
          </Text>
        </View>
      </AppBottomSheet>

      {/* DEVELOPER SERVER SHEET */}
      <AppBottomSheet
        visible={activeSheet === "server"}
        onClose={() => setActiveSheet("none")}
        title="Backend Engine Host"
        subtitle="Configure custom yt-dlp & FFmpeg backend server for developer testing:"
        avoidKeyboard
        rightAction={
          <TouchableOpacity
            onPress={() => setActiveSheet("none")}
            style={styles.sheetDoneBtn}
          >
            <Text style={styles.sheetDoneText}>Done</Text>
          </TouchableOpacity>
        }
      >
        <View style={styles.serverInputRow}>
          <TextInput
            style={styles.serverInput}
            value={backendUrl}
            onChangeText={setBackendUrl}
            placeholder="https://your-service.up.railway.app"
            placeholderTextColor={Colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <TouchableOpacity
            style={styles.saveBtn}
            onPress={() => handleSaveBackendUrl(backendUrl)}
          >
            <Text style={styles.saveBtnText}>Save</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.presetRow}>
          <TouchableOpacity
            style={styles.presetChip}
            onPress={() => handleSaveBackendUrl(defaultSettings.backendUrl)}
          >
            <Text style={styles.presetChipText}>Render Cloud (Default)</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.presetChip}
            onPress={() => handleSaveBackendUrl("http://127.0.0.1:8000")}
          >
            <Text style={styles.presetChipText}>Localhost (Port 8000)</Text>
          </TouchableOpacity>
        </View>
      </AppBottomSheet>
    </View>
  );
}

export default function SettingsScreen() {
  const router = useRouter();

  useEffect(() => {
    router.replace({ pathname: "/", params: { tab: "2" } });
  }, [router]);

  return <SettingsContent />;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background, // Deep Dark #171717 matching refence/1.jpeg
  },
  headerContainer: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
    paddingHorizontal: Design.space.base,
    backgroundColor: "transparent",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(255,255,255,0.10)",
  },
  headerRow: {
    minHeight: 52,
    justifyContent: "center",
  },
  headerTitle: {
    fontSize: Design.type.screen,
    fontWeight: "700",
    color: "#FFFFFF",
    letterSpacing: -0.1,
  },
  scroll: {
    flex: 1,
  },

  // Flat Minimalist Section Header from refence/1.jpeg
  sectionHeader: {
    fontSize: 12.5,
    fontWeight: "500",
    color: "#8E8E93",
    paddingHorizontal: Design.space.base,
    marginTop: 20,
    marginBottom: 6,
  },

  // Flat Row without Card Container or Boxes matching refence/1.jpeg
  flatRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: Design.space.base,
    paddingVertical: 13,
    minHeight: Design.size.touch,
  },
  flatRowLeft: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    paddingRight: 12,
  },
  rowIcon: {
    width: 22,
    textAlign: "center",
    marginRight: 16,
  },
  rowTitle: {
    fontSize: 14.5,
    color: "#FFFFFF",
    fontWeight: "400",
    letterSpacing: -0.1,
  },
  flatRowRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  rightSubtext: {
    fontSize: 13,
    color: "#8E8E93",
  },
  chevron: {
    marginLeft: 2,
  },

  // Developer Ping Pill
  pingPill: {
    backgroundColor: "rgba(48, 209, 88, 0.15)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  pingPillText: {
    color: Colors.systemGreen,
    fontSize: 12,
    fontWeight: "600",
  },

  // App Footer
  footerContainer: {
    alignItems: "center",
    marginTop: 32,
    marginBottom: 20,
  },
  appIcon: {
    width: 92,
    height: 92,
    borderRadius: 12,
    marginBottom: -19,
    opacity: 0.9,
  },
  appName: {
    fontSize: 23,
    fontWeight: "700",
    color: "#FFFFFF",
    letterSpacing: -0.1,
  },
  versionLabel: {
    fontSize: 12,
    color: "#7E7E82",
    marginTop: 3,
  },
  copyrightLabel: {
    fontSize: 11,
    color: "#555558",
    marginTop: 4,
  },

  // Sheet Controls
  sheetDoneBtn: {
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  sheetDoneText: {
    color: Colors.primary,
    fontSize: 15,
    fontWeight: "600",
  },

  // Supported Platforms List
  platformRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(255, 255, 255, 0.07)",
    gap: 12,
  },
  platformIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  platformName: {
    fontSize: 15,
    fontWeight: "600",
    color: "#FFFFFF",
  },
  platformTag: {
    fontSize: 11.5,
    color: Colors.textSecondary,
    marginTop: 1,
  },
  platformFeatures: {
    fontSize: 11,
    color: Colors.textMuted,
    marginTop: 2,
  },
  supportedCheck: {
    paddingRight: 4,
  },

  // Policy Sheet Content
  policyContent: {
    gap: 12,
    paddingVertical: 6,
  },
  policyBullet: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    backgroundColor: Design.color.raised,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.06)",
  },
  policyHeading: {
    fontSize: 14.5,
    fontWeight: "700",
    color: "#FFFFFF",
    marginBottom: 4,
  },
  policyText: {
    fontSize: 12.5,
    color: Colors.textSecondary,
    lineHeight: 18,
  },

  // Server Host Config
  serverInputRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 8,
    marginBottom: 14,
  },
  serverInput: {
    flex: 1,
    backgroundColor: Design.color.raised,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.1)",
    paddingHorizontal: 12,
    height: 46,
    color: "#FFFFFF",
    fontSize: 13.5,
  },
  saveBtn: {
    backgroundColor: Colors.primary,
    borderRadius: 12,
    paddingHorizontal: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  saveBtnText: {
    color: "#000000",
    fontWeight: "700",
    fontSize: 14,
  },
  presetRow: {
    flexDirection: "row",
    gap: 10,
  },
  presetChip: {
    flex: 1,
    backgroundColor: Design.color.raised,
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.06)",
  },
  presetChipText: {
    fontSize: 11.5,
    color: Colors.textSecondary,
    fontWeight: "500",
  },
});
