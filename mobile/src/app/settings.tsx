import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  Switch,
  StyleSheet,
  Alert,
  ScrollView,
  Platform,
  StatusBar,
  Image,
  Modal,
  Animated,
  Easing,
  Dimensions,
  TextInput,
  ActivityIndicator,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import {
  StorageService,
  AppSettings,
  defaultSettings,
} from "../services/storage";
import { Colors } from "../theme/colors";

const { height: SCREEN_HEIGHT } = Dimensions.get("window");

interface QualityOption {
  id: string;
  label: string;
  badge: string;
  badgeColor: string;
  desc: string;
}

const QUALITY_OPTIONS: QualityOption[] = [
  {
    id: "ask",
    label: "Ask Every Time",
    badge: "Ask",
    badgeColor: "#8E8E93",
    desc: "Choose resolution and format each time you download",
  },
  {
    id: "1080p",
    label: "Best (1080p FHD)",
    badge: "1080p FHD",
    badgeColor: "#0A84FF",
    desc: "Full HD clarity with crisp video fidelity",
  },
  {
    id: "720p",
    label: "Standard (720p HD)",
    badge: "720p HD",
    badgeColor: "#30D158",
    desc: "Balanced file size and fast download speed",
  },
  {
    id: "audio",
    label: "Audio Only (MP3)",
    badge: "MP3 320K",
    badgeColor: "#BF5AF2",
    desc: "Extract clean audio track without video stream",
  },
];

interface SupportedPlatform {
  name: string;
  tag: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  features: string;
}

const PLATFORMS: SupportedPlatform[] = [
  {
    name: "YouTube",
    tag: "Videos, Shorts, Music",
    icon: "logo-youtube",
    color: "#FF0000",
    features: "Up to 4K 60fps & 320kbps MP3 audio",
  },
  {
    name: "Instagram",
    tag: "Reels, Posts, Carousels",
    icon: "logo-instagram",
    color: "#E1306C",
    features: "Full album carousel and high-res photos",
  },
  {
    name: "TikTok",
    tag: "HD Videos & Sounds",
    icon: "logo-tiktok",
    color: "#000000",
    features: "Clean watermark-free video downloads",
  },
  {
    name: "Facebook",
    tag: "Watch Videos & Reels",
    icon: "logo-facebook",
    color: "#1877F2",
    features: "HD public posts and group clips",
  },
  {
    name: "Twitter / X",
    tag: "Clips & GIF Videos",
    icon: "logo-twitter",
    color: "#1DA1F2",
    features: "High-framerate MP4 direct streams",
  },
  {
    name: "WhatsApp",
    tag: "Status Saver",
    icon: "logo-whatsapp",
    color: "#25D366",
    features: "Instant save for video and photo statuses",
  },
  {
    name: "Pinterest",
    tag: "Pins & Photo Albums",
    icon: "pin",
    color: "#BD081C",
    features: "Original resolution image & video pins",
  },
];

type ActiveSheet = "none" | "quality" | "platforms" | "policy" | "server";

export default function SettingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [settings, setSettings] = useState<AppSettings>(defaultSettings);
  const [historyCount, setHistoryCount] = useState<number>(0);
  const [backendUrl, setBackendUrl] = useState(defaultSettings.backendUrl);
  const [activeSheet, setActiveSheet] = useState<ActiveSheet>("none");
  const [devModeEnabled, setDevModeEnabled] = useState(false);
  const [testingServer, setTestingServer] = useState(false);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);

  // Hidden Easter Egg developer tap counter (5 taps on version)
  const devTapCountRef = useRef(0);
  const devTapTimerRef = useRef<any>(null);

  // Sheet presentation animation
  const sheetPanY = useRef(new Animated.Value(SCREEN_HEIGHT)).current;

  useEffect(() => {
    loadSettings();
  }, []);

  useEffect(() => {
    if (activeSheet !== "none") {
      sheetPanY.setValue(SCREEN_HEIGHT);
      Animated.spring(sheetPanY, {
        toValue: 0,
        friction: 8,
        tension: 65,
        useNativeDriver: true,
      }).start();
    }
  }, [activeSheet]);

  const closeSheet = (callback?: () => void) => {
    Animated.timing(sheetPanY, {
      toValue: SCREEN_HEIGHT,
      duration: 200,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(() => {
      setActiveSheet("none");
      if (callback) callback();
    });
  };

  const loadSettings = async () => {
    const s = await StorageService.getSettings();
    setSettings(s);
    setBackendUrl(s.backendUrl || defaultSettings.backendUrl);
    const history = await StorageService.getHistory();
    const cleanHistory = history.filter((x) => !x.id.startsWith("sample_"));
    setHistoryCount(cleanHistory.length);
  };

  const handleSelectQuality = async (qualityId: string) => {
    setSettings((prev) => ({ ...prev, preferredQuality: qualityId }));
    await StorageService.saveSettings({ preferredQuality: qualityId });
    closeSheet();
  };

  const toggleClipboard = async (val: boolean) => {
    setSettings((prev) => ({ ...prev, autoDetectClipboard: val }));
    await StorageService.saveSettings({ autoDetectClipboard: val });
  };

  const toggleGallery = async (val: boolean) => {
    setSettings((prev) => ({ ...prev, saveToGallery: val }));
    await StorageService.saveSettings({ saveToGallery: val });
  };

  const handleClearHistory = () => {
    if (historyCount === 0) {
      Alert.alert("Clean", "No previous download records to clear.");
      return;
    }

    Alert.alert(
      "Clean Download Records",
      `Are you sure you want to clean ${historyCount} download records? Downloaded media files saved to your phone Photos & Gallery will remain safe.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Clean Now",
          style: "destructive",
          onPress: async () => {
            await StorageService.clearHistory();
            setHistoryCount(0);
            Alert.alert("Cleaned", "Download records have been reset.");
          },
        },
      ],
    );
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
            Alert.alert("Reset Complete", "Settings have been restored to defaults.");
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
        Alert.alert("Server Connected! ✅", `Latency: ${elapsed}ms\nHost: ${cleanUrl}`);
      } else {
        Alert.alert("Server Responded", `HTTP Status: ${res.status}`);
      }
    } catch (err: any) {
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
    closeSheet(() => {
      testServerConnection();
    });
  };

  const currentQualityObj = useMemo(() => {
    return (
      QUALITY_OPTIONS.find((o) => o.id === (settings.preferredQuality || "ask")) ||
      QUALITY_OPTIONS[0]
    );
  }, [settings.preferredQuality]);

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" translucent backgroundColor="transparent" />

      {/* Top Header: Simple Left-Aligned Title matching refence/1.jpeg */}
      <View style={[styles.headerContainer, { paddingTop: Math.max(insets.top, 20) + 12 }]}>
        <Text style={styles.headerTitle}>Settings</Text>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 24) + 60 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* ======================================================== */}
        {/* SECTION 1: General */}
        {/* ======================================================== */}
        <Text style={styles.sectionHeader}>General</Text>

        {/* 1. Download settings */}
        <TouchableOpacity
          style={styles.flatRow}
          activeOpacity={0.7}
          onPress={() => setActiveSheet("quality")}
        >
          <View style={styles.flatRowLeft}>
            <Ionicons name="arrow-down-outline" size={22} color="#FFFFFF" style={styles.rowIcon} />
            <Text style={styles.rowTitle}>Download settings</Text>
          </View>
          <View style={styles.flatRowRight}>
            <Text style={styles.rightSubtext}>{currentQualityObj.badge}</Text>
            <Ionicons name="chevron-forward" size={16} color="#636366" style={styles.chevron} />
          </View>
        </TouchableOpacity>

        {/* 2. Save to Gallery */}
        <View style={styles.flatRow}>
          <View style={styles.flatRowLeft}>
            <Ionicons name="images-outline" size={22} color="#FFFFFF" style={styles.rowIcon} />
            <Text style={styles.rowTitle}>Save to Gallery</Text>
          </View>
          <Switch
            value={settings.saveToGallery}
            onValueChange={toggleGallery}
            thumbColor={Platform.OS === "android" ? (settings.saveToGallery ? "#000000" : "#8E8E93") : "#FFFFFF"}
            trackColor={{
              false: "#3A3A3C",
              true: Colors.primary,
            }}
            ios_backgroundColor="#3A3A3C"
          />
        </View>

        {/* 3. Auto-detect copied links */}
        <View style={styles.flatRow}>
          <View style={styles.flatRowLeft}>
            <Ionicons name="link-outline" size={22} color="#FFFFFF" style={styles.rowIcon} />
            <Text style={styles.rowTitle}>Auto-detect copied links</Text>
          </View>
          <Switch
            value={settings.autoDetectClipboard}
            onValueChange={toggleClipboard}
            thumbColor={Platform.OS === "android" ? (settings.autoDetectClipboard ? "#000000" : "#8E8E93") : "#FFFFFF"}
            trackColor={{
              false: "#3A3A3C",
              true: Colors.primary,
            }}
            ios_backgroundColor="#3A3A3C"
          />
        </View>

        {/* ======================================================== */}
        {/* SECTION 2: Download tools */}
        {/* ======================================================== */}
        <Text style={styles.sectionHeader}>Download tools</Text>

        {/* 1. WhatsApp status saver */}
        <TouchableOpacity
          style={styles.flatRow}
          activeOpacity={0.7}
          onPress={() => router.push("/whatsapp")}
        >
          <View style={styles.flatRowLeft}>
            <Ionicons name="logo-whatsapp" size={22} color="#FFFFFF" style={styles.rowIcon} />
            <Text style={styles.rowTitle}>WhatsApp status saver</Text>
          </View>
          <View style={styles.flatRowRight}>
            <Ionicons name="chevron-forward" size={16} color="#636366" style={styles.chevron} />
          </View>
        </TouchableOpacity>

        {/* 2. Offline library */}
        <TouchableOpacity
          style={styles.flatRow}
          activeOpacity={0.7}
          onPress={() => router.push("/history")}
        >
          <View style={styles.flatRowLeft}>
            <Ionicons name="folder-open-outline" size={22} color="#FFFFFF" style={styles.rowIcon} />
            <Text style={styles.rowTitle}>Offline library</Text>
          </View>
          <View style={styles.flatRowRight}>
            <Text style={styles.rightSubtext}>{historyCount} files</Text>
            <Ionicons name="chevron-forward" size={16} color="#636366" style={styles.chevron} />
          </View>
        </TouchableOpacity>

        {/* ======================================================== */}
        {/* SECTION 3: Phone clean (Storage & Cleanup) */}
        {/* Matches Yellow Pill Badge in refence/1.jpeg */}
        {/* ======================================================== */}
        <Text style={styles.sectionHeader}>Phone clean</Text>

        {/* 1. Junk clean (Clear Download History) */}
        <TouchableOpacity
          style={styles.flatRow}
          activeOpacity={0.7}
          onPress={handleClearHistory}
        >
          <View style={styles.flatRowLeft}>
            <Ionicons name="trash-outline" size={22} color="#FFFFFF" style={styles.rowIcon} />
            <Text style={styles.rowTitle}>Junk clean</Text>
          </View>
          <View style={styles.yellowPillBadge}>
            <Ionicons name="trash" size={13} color="#000000" />
            <Text style={styles.yellowPillText}>
              {historyCount > 0 ? `${historyCount} items` : "Clean"}
            </Text>
          </View>
        </TouchableOpacity>

        {/* 2. Storage location */}
        <TouchableOpacity
          style={styles.flatRow}
          activeOpacity={0.7}
          onPress={() => {
            Alert.alert(
              "Storage Location",
              "Downloaded videos and audio tracks are saved directly to your phone's DCIM & Photos gallery.",
            );
          }}
        >
          <View style={styles.flatRowLeft}>
            <Ionicons name="phone-portrait-outline" size={22} color="#FFFFFF" style={styles.rowIcon} />
            <Text style={styles.rowTitle}>Storage location</Text>
          </View>
          <View style={styles.flatRowRight}>
            <Text style={styles.rightSubtext}>DCIM / Photos</Text>
            <Ionicons name="chevron-forward" size={16} color="#636366" style={styles.chevron} />
          </View>
        </TouchableOpacity>

        {/* ======================================================== */}
        {/* SECTION 4: About */}
        {/* ======================================================== */}
        <Text style={styles.sectionHeader}>About</Text>

        {/* 1. Supported platforms */}
        <TouchableOpacity
          style={styles.flatRow}
          activeOpacity={0.7}
          onPress={() => setActiveSheet("platforms")}
        >
          <View style={styles.flatRowLeft}>
            <Ionicons name="globe-outline" size={22} color="#FFFFFF" style={styles.rowIcon} />
            <Text style={styles.rowTitle}>Supported platforms</Text>
          </View>
          <View style={styles.flatRowRight}>
            <Text style={styles.rightSubtext}>7 sites</Text>
            <Ionicons name="chevron-forward" size={16} color="#636366" style={styles.chevron} />
          </View>
        </TouchableOpacity>

        {/* 2. Fair-Use & Privacy guidelines */}
        <TouchableOpacity
          style={styles.flatRow}
          activeOpacity={0.7}
          onPress={() => setActiveSheet("policy")}
        >
          <View style={styles.flatRowLeft}>
            <Ionicons name="shield-checkmark-outline" size={22} color="#FFFFFF" style={styles.rowIcon} />
            <Text style={styles.rowTitle}>Fair-Use & Privacy</Text>
          </View>
          <View style={styles.flatRowRight}>
            <Ionicons name="chevron-forward" size={16} color="#636366" style={styles.chevron} />
          </View>
        </TouchableOpacity>

        {/* 3. Reset to defaults */}
        <TouchableOpacity
          style={styles.flatRow}
          activeOpacity={0.7}
          onPress={handleResetSettings}
        >
          <View style={styles.flatRowLeft}>
            <Ionicons name="refresh-outline" size={22} color="#FFFFFF" style={styles.rowIcon} />
            <Text style={styles.rowTitle}>Reset to defaults</Text>
          </View>
          <View style={styles.flatRowRight}>
            <Ionicons name="chevron-forward" size={16} color="#636366" style={styles.chevron} />
          </View>
        </TouchableOpacity>

        {/* ======================================================== */}
        {/* SECTION 5: DEVELOPER (Secret Easter Egg - Unlocked via 5 Taps) */}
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
                <Ionicons name="server-outline" size={22} color="#FFFFFF" style={styles.rowIcon} />
                <Text style={styles.rowTitle}>Backend server host</Text>
              </View>
              <View style={styles.flatRowRight}>
                <Text style={[styles.rightSubtext, { maxWidth: 120 }]} numberOfLines={1}>
                  {backendUrl ? backendUrl.replace(/^https?:\/\//, "") : "Default"}
                </Text>
                <Ionicons name="chevron-forward" size={16} color="#636366" style={styles.chevron} />
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.flatRow}
              activeOpacity={0.7}
              onPress={testServerConnection}
              disabled={testingServer}
            >
              <View style={styles.flatRowLeft}>
                <Ionicons name="pulse-outline" size={22} color="#FFFFFF" style={styles.rowIcon} />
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
                <Ionicons name="chevron-forward" size={16} color="#636366" style={styles.chevron} />
              </View>
            </TouchableOpacity>
          </>
        )}

        {/* Clean Minimalist App Footer with 5-tap Easter Egg */}
        <View style={styles.footerContainer}>
          <Image
            source={require("../../assets/images/icon.png")}
            style={styles.appIcon}
            resizeMode="contain"
          />
          <Text style={styles.appName}>SnapDrop</Text>
          <TouchableOpacity activeOpacity={0.65} onPress={handleVersionTap}>
            <Text style={styles.versionLabel}>Version 1.0.0 (Build 42)</Text>
          </TouchableOpacity>
          <Text style={styles.copyrightLabel}>Download Anything. From Anywhere.</Text>
        </View>
      </ScrollView>

      {/* ======================================================== */}
      {/* INTERACTIVE NATIVE BOTTOM SHEETS */}
      {/* ======================================================== */}
      <Modal
        visible={activeSheet !== "none"}
        transparent
        animationType="none"
        statusBarTranslucent
        onRequestClose={() => closeSheet()}
      >
        <View style={styles.modalRoot}>
          {/* Animated Backdrop */}
          <Animated.View
            style={[
              styles.backdrop,
              {
                opacity: sheetPanY.interpolate({
                  inputRange: [0, SCREEN_HEIGHT * 0.4],
                  outputRange: [1, 0],
                  extrapolate: "clamp",
                }),
              },
            ]}
          >
            <TouchableOpacity
              style={styles.backdropDismiss}
              activeOpacity={1}
              onPress={() => closeSheet()}
            />
          </Animated.View>

          {/* Sheet Container */}
          <Animated.View
            style={[
              styles.sheetCard,
              {
                transform: [{ translateY: sheetPanY }],
                paddingBottom: Math.max(insets.bottom, 20) + 16,
              },
            ]}
          >
            {/* Grab Handle */}
            <View style={styles.sheetHandleContainer}>
              <View style={styles.sheetHandle} />
            </View>

            {/* 1. QUALITY SELECTION SHEET */}
            {activeSheet === "quality" && (
              <View>
                <View style={styles.sheetHeader}>
                  <Text style={styles.sheetHeaderTitle}>Download Settings</Text>
                  <TouchableOpacity onPress={() => closeSheet()} style={styles.sheetDoneBtn}>
                    <Text style={styles.sheetDoneText}>Done</Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.sheetDescription}>
                  Select your default resolution preference. Higher resolutions like 4K and 2K remain selectable in download options.
                </Text>

                <View style={styles.qualityList}>
                  {QUALITY_OPTIONS.map((opt) => {
                    const isSelected = (settings.preferredQuality || "ask") === opt.id;
                    return (
                      <TouchableOpacity
                        key={opt.id}
                        style={[
                          styles.qualityRow,
                          isSelected && styles.qualityRowSelected,
                        ]}
                        onPress={() => handleSelectQuality(opt.id)}
                        activeOpacity={0.7}
                      >
                        <View style={styles.qualityRowLeft}>
                          <View style={styles.qualityTitleRow}>
                            <Text style={styles.qualityRowTitle}>{opt.label}</Text>
                            <View
                              style={[
                                styles.qualityBadge,
                                { backgroundColor: opt.badgeColor },
                              ]}
                            >
                              <Text style={styles.qualityBadgeText}>{opt.badge}</Text>
                            </View>
                          </View>
                          <Text style={styles.qualityRowDesc}>{opt.desc}</Text>
                        </View>
                        <View
                          style={[
                            styles.radioCircle,
                            isSelected && styles.radioCircleSelected,
                          ]}
                        >
                          {isSelected && (
                            <Ionicons name="checkmark" size={13} color="#000000" />
                          )}
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}

            {/* 2. SUPPORTED PLATFORMS SHEET */}
            {activeSheet === "platforms" && (
              <View>
                <View style={styles.sheetHeader}>
                  <Text style={styles.sheetHeaderTitle}>Supported Platforms</Text>
                  <TouchableOpacity onPress={() => closeSheet()} style={styles.sheetDoneBtn}>
                    <Text style={styles.sheetDoneText}>Done</Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.sheetDescription}>
                  SnapDrop seamlessly parses video and audio media across all major networks:
                </Text>

                <ScrollView style={{ maxHeight: 360 }} showsVerticalScrollIndicator={false}>
                  {PLATFORMS.map((p, idx) => (
                    <View key={idx} style={styles.platformRow}>
                      <View style={[styles.platformIconCircle, { backgroundColor: p.color }]}>
                        <Ionicons name={p.icon as any} size={18} color="#FFFFFF" />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.platformName}>{p.name}</Text>
                        <Text style={styles.platformTag}>{p.tag}</Text>
                        <Text style={styles.platformFeatures}>{p.features}</Text>
                      </View>
                      <View style={styles.supportedCheck}>
                        <Ionicons name="checkmark-circle" size={18} color={Colors.systemGreen} />
                      </View>
                    </View>
                  ))}
                </ScrollView>
              </View>
            )}

            {/* 3. PRIVACY & FAIR-USE POLICY SHEET */}
            {activeSheet === "policy" && (
              <View>
                <View style={styles.sheetHeader}>
                  <Text style={styles.sheetHeaderTitle}>Privacy & Fair-Use</Text>
                  <TouchableOpacity onPress={() => closeSheet()} style={styles.sheetDoneBtn}>
                    <Text style={styles.sheetDoneText}>Done</Text>
                  </TouchableOpacity>
                </View>

                <ScrollView style={{ maxHeight: 360 }} showsVerticalScrollIndicator={false}>
                  <View style={styles.policyContent}>
                    <View style={styles.policyBullet}>
                      <Ionicons name="lock-closed-outline" size={18} color={Colors.primary} style={{ marginTop: 2 }} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.policyHeading}>100% Private & No Accounts</Text>
                        <Text style={styles.policyText}>
                          SnapDrop does not require accounts, sign-ins, or telemetry. Media downloads occur directly between your device and verified content CDNs.
                        </Text>
                      </View>
                    </View>

                    <View style={styles.policyBullet}>
                      <Ionicons name="folder-outline" size={18} color={Colors.systemGreen} style={{ marginTop: 2 }} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.policyHeading}>Local Storage Only</Text>
                        <Text style={styles.policyText}>
                          Downloaded media files are stored locally on your device storage (DCIM / Photos folder). Nothing is retained or indexed on external servers.
                        </Text>
                      </View>
                    </View>

                    <View style={styles.policyBullet}>
                      <Ionicons name="scale-outline" size={18} color={Colors.systemOrange} style={{ marginTop: 2 }} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.policyHeading}>Fair-Use Guidelines</Text>
                        <Text style={styles.policyText}>
                          This utility is intended for personal backups, archiving, and educational offline playback of publicly accessible media that you have permission to view.
                        </Text>
                      </View>
                    </View>
                  </View>
                </ScrollView>
              </View>
            )}

            {/* 4. DEVELOPER SERVER SHEET */}
            {activeSheet === "server" && (
              <View>
                <View style={styles.sheetHeader}>
                  <Text style={styles.sheetHeaderTitle}>Backend Engine Host</Text>
                  <TouchableOpacity onPress={() => closeSheet()} style={styles.sheetDoneBtn}>
                    <Text style={styles.sheetDoneText}>Done</Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.sheetDescription}>
                  Configure custom yt-dlp & FFmpeg backend server for developer testing:
                </Text>

                <View style={styles.serverInputRow}>
                  <TextInput
                    style={styles.serverInput}
                    value={backendUrl}
                    onChangeText={setBackendUrl}
                    placeholder="https://your-service.onrender.com"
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
              </View>
            )}
          </Animated.View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background, // Deep Dark #171717 matching refence/1.jpeg
  },
  headerContainer: {
    paddingHorizontal: 20,
    paddingBottom: 14,
    backgroundColor: Colors.background,
  },
  headerTitle: {
    fontSize: 26,
    fontWeight: "700",
    color: "#FFFFFF",
    letterSpacing: -0.4,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingTop: 4,
  },

  // Flat Minimalist Section Header from refence/1.jpeg
  sectionHeader: {
    fontSize: 13.5,
    fontWeight: "500",
    color: "#7E7E82",
    paddingHorizontal: 20,
    marginTop: 22,
    marginBottom: 6,
  },

  // Flat Row without Card Container or Boxes matching refence/1.jpeg
  flatRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 15,
    minHeight: 52,
  },
  flatRowLeft: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    paddingRight: 12,
  },
  rowIcon: {
    width: 24,
    textAlign: "center",
    marginRight: 18,
  },
  rowTitle: {
    fontSize: 16,
    color: "#FFFFFF",
    fontWeight: "400",
    letterSpacing: -0.2,
  },
  flatRowRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  rightSubtext: {
    fontSize: 14,
    color: "#7E7E82",
  },
  chevron: {
    marginLeft: 2,
  },

  // Yellow Badge Pill matching "932.4 MB" in refence/1.jpeg
  yellowPillBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFC107",
    paddingHorizontal: 12,
    paddingVertical: 4.5,
    borderRadius: 16,
    gap: 5,
  },
  yellowPillText: {
    color: "#000000",
    fontSize: 12.5,
    fontWeight: "700",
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
    marginTop: 36,
    marginBottom: 20,
  },
  appIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    marginBottom: 8,
    opacity: 0.9,
  },
  appName: {
    fontSize: 15,
    fontWeight: "700",
    color: "#FFFFFF",
    letterSpacing: -0.2,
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

  // Interactive Bottom Sheets
  modalRoot: {
    flex: 1,
    justifyContent: "flex-end",
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0, 0, 0, 0.70)",
  },
  backdropDismiss: {
    flex: 1,
  },
  sheetCard: {
    backgroundColor: "#1C1C1E",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    borderTopWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.12)",
    maxHeight: SCREEN_HEIGHT * 0.85,
  },
  sheetHandleContainer: {
    alignItems: "center",
    paddingVertical: 12,
  },
  sheetHandle: {
    width: 38,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: "rgba(255, 255, 255, 0.25)",
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  sheetHeaderTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#FFFFFF",
    letterSpacing: -0.3,
  },
  sheetDoneBtn: {
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  sheetDoneText: {
    color: Colors.primary,
    fontSize: 15,
    fontWeight: "600",
  },
  sheetDescription: {
    fontSize: 13,
    color: Colors.textSecondary,
    marginBottom: 16,
    lineHeight: 18,
  },

  // Quality Selection Rows
  qualityList: {
    gap: 8,
  },
  qualityRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#252528",
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.06)",
  },
  qualityRowSelected: {
    borderColor: Colors.primary,
    backgroundColor: "rgba(255, 193, 7, 0.08)",
  },
  qualityRowLeft: {
    flex: 1,
    marginRight: 12,
  },
  qualityTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  qualityRowTitle: {
    fontSize: 15,
    fontWeight: "600",
    color: "#FFFFFF",
  },
  qualityBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 4,
  },
  qualityBadgeText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  qualityRowDesc: {
    fontSize: 12,
    color: Colors.textSecondary,
    marginTop: 3,
  },
  radioCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: "rgba(255, 255, 255, 0.3)",
    alignItems: "center",
    justifyContent: "center",
  },
  radioCircleSelected: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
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
    gap: 14,
    paddingVertical: 6,
  },
  policyBullet: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    backgroundColor: "#252528",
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
    marginBottom: 14,
  },
  serverInput: {
    flex: 1,
    backgroundColor: "#252528",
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
    backgroundColor: "#252528",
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
