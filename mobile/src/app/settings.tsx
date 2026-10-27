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
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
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
    badge: "DEFAULT",
    badgeColor: "#8E8E93",
    desc: "Choose resolution and format each time you download",
  },
  {
    id: "1080p",
    label: "Best (1080p FHD)",
    badge: "1080p",
    badgeColor: "#0A84FF",
    desc: "Full HD clarity with crisp video fidelity",
  },
  {
    id: "720p",
    label: "Standard (720p HD)",
    badge: "720p",
    badgeColor: "#30D158",
    desc: "Balanced file size and fast download speed",
  },
  {
    id: "audio",
    label: "Audio Only (MP3)",
    badge: "320K",
    badgeColor: "#BF5AF2",
    desc: "Extract clean audio track without video stream",
  },
];

interface SupportedPlatform {
  name: string;
  tag: string;
  icon: string;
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
  const insets = useSafeAreaInsets();
  const [settings, setSettings] = useState<AppSettings>(defaultSettings);
  const [historyCount, setHistoryCount] = useState<number>(0);
  const [backendUrl, setBackendUrl] = useState(defaultSettings.backendUrl);
  const [activeSheet, setActiveSheet] = useState<ActiveSheet>("none");
  const [devModeEnabled, setDevModeEnabled] = useState(false);
  const [testingServer, setTestingServer] = useState(false);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);

  // Hidden Easter Egg developer tap counter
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
      Alert.alert("Library Empty", "There are no previous download records to clear.");
      return;
    }

    Alert.alert(
      "Clear Download Records",
      `Are you sure you want to clear ${historyCount} download records? Media files already saved to your phone Photos / Gallery will remain safe.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Clear Records",
          style: "destructive",
          onPress: async () => {
            await StorageService.clearHistory();
            setHistoryCount(0);
            Alert.alert("Cleared", "Download records have been reset.");
          },
        },
      ],
    );
  };

  const handleResetSettings = () => {
    Alert.alert(
      "Reset All Settings",
      "Restore all preferences to default values?",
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

      {/* iOS Large Title Header */}
      <View style={[styles.headerContainer, { paddingTop: Math.max(insets.top, 20) + 10 }]}>
        <View style={styles.headerTopRow}>
          <Text style={styles.largeTitle}>Settings</Text>
          <TouchableOpacity
            style={styles.headerActionBtn}
            onPress={() => setActiveSheet("platforms")}
            activeOpacity={0.7}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <View style={styles.platformsPill}>
              <Ionicons name="sparkles" size={13} color={Colors.primary} />
              <Text style={styles.platformsPillText}>7 Platforms</Text>
            </View>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 24) + 60 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Apple ID Style Premium Hero Identity Card */}
        <LinearGradient
          colors={["#262629", "#1B1B1D"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.heroCard}
        >
          <View style={styles.heroTopRow}>
            <Image
              source={require("../../assets/images/icon.png")}
              style={styles.heroAppIcon}
              resizeMode="contain"
            />
            <View style={styles.heroTextCol}>
              <View style={styles.heroTitleRow}>
                <Text style={styles.heroTitle}>SnapDrop</Text>
                <View style={styles.proPill}>
                  <Text style={styles.proPillText}>PRO</Text>
                </View>
              </View>
              <Text style={styles.heroSubtitle}>Universal Media Saver & Downloader</Text>
              <View style={styles.statusRow}>
                <View style={styles.statusDot} />
                <Text style={styles.statusText}>Ad-Protected & Ready</Text>
              </View>
            </View>
          </View>

          {/* Quick Metrics Bar */}
          <View style={styles.heroStatsDivider} />
          <View style={styles.heroStatsRow}>
            <View style={styles.statItem}>
              <Text style={styles.statValue}>{historyCount}</Text>
              <Text style={styles.statLabel}>Saved Files</Text>
            </View>
            <View style={styles.statSeparator} />
            <View style={styles.statItem}>
              <Text style={styles.statValue}>4K Ultra</Text>
              <Text style={styles.statLabel}>Max Quality</Text>
            </View>
            <View style={styles.statSeparator} />
            <View style={styles.statItem}>
              <Text style={styles.statValue}>100%</Text>
              <Text style={styles.statLabel}>Private</Text>
            </View>
          </View>
        </LinearGradient>

        {/* Section 1: DOWNLOAD PREFERENCES */}
        <Text style={styles.sectionHeader}>DOWNLOAD PREFERENCES</Text>
        <View style={styles.groupedCard}>
          {/* Preferred Quality Row */}
          <TouchableOpacity
            style={styles.tableRow}
            onPress={() => setActiveSheet("quality")}
            activeOpacity={0.7}
          >
            <View style={[styles.iconSquircle, { backgroundColor: Colors.systemOrange }]}>
              <Ionicons name="film" size={17} color="#FFFFFF" />
            </View>
            <View style={styles.rowContent}>
              <Text style={styles.rowTitle}>Default Quality</Text>
              <Text style={styles.rowSub}>Auto-select resolution on link fetch</Text>
            </View>
            <View style={styles.detailPill}>
              <Text style={styles.detailPillText}>{currentQualityObj.badge}</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} style={styles.chevron} />
          </TouchableOpacity>

          <View style={styles.rowDivider} />

          {/* Save to Photos Gallery */}
          <View style={styles.tableRow}>
            <View style={[styles.iconSquircle, { backgroundColor: Colors.systemGreen }]}>
              <Ionicons name="images" size={17} color="#FFFFFF" />
            </View>
            <View style={styles.rowContent}>
              <Text style={styles.rowTitle}>Save to Photos</Text>
              <Text style={styles.rowSub}>Auto-export files to device Gallery (DCIM)</Text>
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

          <View style={styles.rowDivider} />

          {/* Clipboard Auto-detect */}
          <View style={styles.tableRow}>
            <View style={[styles.iconSquircle, { backgroundColor: Colors.systemIndigo }]}>
              <Ionicons name="clipboard" size={17} color="#FFFFFF" />
            </View>
            <View style={styles.rowContent}>
              <Text style={styles.rowTitle}>Clipboard Detection</Text>
              <Text style={styles.rowSub}>Prompt to download copied video links</Text>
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
        </View>

        {/* Section 2: DATA & STORAGE */}
        <Text style={styles.sectionHeader}>DATA & STORAGE</Text>
        <View style={styles.groupedCard}>
          <TouchableOpacity
            style={styles.tableRow}
            onPress={handleClearHistory}
            activeOpacity={0.7}
          >
            <View style={[styles.iconSquircle, { backgroundColor: Colors.systemRed }]}>
              <Ionicons name="trash" size={17} color="#FFFFFF" />
            </View>
            <View style={styles.rowContent}>
              <Text style={[styles.rowTitle, { color: Colors.danger }]}>Clear Download Records</Text>
              <Text style={styles.rowSub}>
                {historyCount > 0 ? `${historyCount} items in library • Photos safe` : "No download history"}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} style={styles.chevron} />
          </TouchableOpacity>
        </View>

        {/* Section 3: ABOUT & SUPPORT */}
        <Text style={styles.sectionHeader}>ABOUT & SUPPORT</Text>
        <View style={styles.groupedCard}>
          {/* Supported Sites */}
          <TouchableOpacity
            style={styles.tableRow}
            onPress={() => setActiveSheet("platforms")}
            activeOpacity={0.7}
          >
            <View style={[styles.iconSquircle, { backgroundColor: Colors.systemPink }]}>
              <Ionicons name="globe" size={17} color="#FFFFFF" />
            </View>
            <View style={styles.rowContent}>
              <Text style={styles.rowTitle}>Supported Sites</Text>
              <Text style={styles.rowSub}>YouTube, Instagram, TikTok, Facebook, X, & more</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} style={styles.chevron} />
          </TouchableOpacity>

          <View style={styles.rowDivider} />

          {/* Privacy & Fair-Use */}
          <TouchableOpacity
            style={styles.tableRow}
            onPress={() => setActiveSheet("policy")}
            activeOpacity={0.7}
          >
            <View style={[styles.iconSquircle, { backgroundColor: Colors.systemBlue }]}>
              <Ionicons name="shield-checkmark" size={17} color="#FFFFFF" />
            </View>
            <View style={styles.rowContent}>
              <Text style={styles.rowTitle}>Privacy & Fair-Use</Text>
              <Text style={styles.rowSub}>Terms for personal backups & offline storage</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} style={styles.chevron} />
          </TouchableOpacity>

          <View style={styles.rowDivider} />

          {/* Reset Settings */}
          <TouchableOpacity
            style={styles.tableRow}
            onPress={handleResetSettings}
            activeOpacity={0.7}
          >
            <View style={[styles.iconSquircle, { backgroundColor: "#3A3A3C" }]}>
              <Ionicons name="refresh" size={17} color={Colors.primary} />
            </View>
            <View style={styles.rowContent}>
              <Text style={styles.rowTitle}>Reset to Defaults</Text>
              <Text style={styles.rowSub}>Restore factory configurations</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} style={styles.chevron} />
          </TouchableOpacity>
        </View>

        {/* Section 4: DEVELOPER (Secret Easter Egg - Unlocked via 5 Taps) */}
        {devModeEnabled && (
          <>
            <Text style={[styles.sectionHeader, { color: Colors.primary }]}>
              DEVELOPER: SERVER & ENGINE ⚡
            </Text>
            <View style={[styles.groupedCard, { borderColor: "rgba(255, 193, 7, 0.3)" }]}>
              <TouchableOpacity
                style={styles.tableRow}
                onPress={() => setActiveSheet("server")}
                activeOpacity={0.7}
              >
                <View style={[styles.iconSquircle, { backgroundColor: Colors.systemTeal }]}>
                  <Ionicons name="server" size={17} color="#FFFFFF" />
                </View>
                <View style={styles.rowContent}>
                  <Text style={styles.rowTitle}>Backend Server Host</Text>
                  <Text style={styles.rowSub} numberOfLines={1}>
                    {backendUrl}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} style={styles.chevron} />
              </TouchableOpacity>

              <View style={styles.rowDivider} />

              <TouchableOpacity
                style={styles.tableRow}
                onPress={testServerConnection}
                disabled={testingServer}
                activeOpacity={0.7}
              >
                <View style={[styles.iconSquircle, { backgroundColor: Colors.systemGreen }]}>
                  <Ionicons name="pulse" size={17} color="#FFFFFF" />
                </View>
                <View style={styles.rowContent}>
                  <Text style={styles.rowTitle}>Test Connection</Text>
                  <Text style={styles.rowSub}>Ping engine health check endpoint</Text>
                </View>
                {testingServer ? (
                  <ActivityIndicator size="small" color={Colors.primary} />
                ) : (
                  <View style={styles.pingBadge}>
                    <Text style={styles.pingBadgeText}>
                      {latencyMs ? `${latencyMs}ms` : "Ping"}
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
            </View>
          </>
        )}

        {/* Branding Footer with 5-tap Developer Trigger */}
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
                  <Text style={styles.sheetHeaderTitle}>Default Quality</Text>
                  <TouchableOpacity onPress={() => closeSheet()} style={styles.sheetDoneBtn}>
                    <Text style={styles.sheetDoneText}>Done</Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.sheetDescription}>
                  Select your default resolution preference. 4K and highest available formats will always remain selectable in the format picker.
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
                  SnapDrop automatically resolves video and image links from all major platforms:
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
                          SnapDrop does not require user accounts, passwords, or tracking. Downloads happen directly between your device and verified content CDNs.
                        </Text>
                      </View>
                    </View>

                    <View style={styles.policyBullet}>
                      <Ionicons name="folder-outline" size={18} color={Colors.systemGreen} style={{ marginTop: 2 }} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.policyHeading}>Local Storage Only</Text>
                        <Text style={styles.policyText}>
                          Your downloaded media files are stored locally on your device storage (DCIM / Photos folder). Nothing is retained or indexed on our servers.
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
    backgroundColor: Colors.background,
  },
  headerContainer: {
    paddingHorizontal: 20,
    paddingBottom: 12,
    backgroundColor: Colors.background,
  },
  headerTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  largeTitle: {
    fontSize: 34,
    fontWeight: "700",
    color: Colors.text,
    letterSpacing: -0.6,
  },
  headerActionBtn: {
    padding: 2,
  },
  platformsPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "rgba(255, 193, 7, 0.12)",
    borderColor: "rgba(255, 193, 7, 0.28)",
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
  },
  platformsPillText: {
    color: Colors.primary,
    fontSize: 12,
    fontWeight: "600",
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 4,
  },

  // Premium Hero Profile Card
  heroCard: {
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
    marginBottom: 20,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 4,
  },
  heroTopRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  heroAppIcon: {
    width: 52,
    height: 52,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.12)",
    marginRight: 14,
  },
  heroTextCol: {
    flex: 1,
  },
  heroTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  heroTitle: {
    fontSize: 19,
    fontWeight: "700",
    color: "#FFFFFF",
    letterSpacing: -0.3,
  },
  proPill: {
    backgroundColor: Colors.primary,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  proPillText: {
    color: "#000000",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.6,
  },
  heroSubtitle: {
    fontSize: 12.5,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 4,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: Colors.systemGreen,
  },
  statusText: {
    fontSize: 11.5,
    fontWeight: "500",
    color: Colors.systemGreen,
  },
  heroStatsDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    marginVertical: 12,
  },
  heroStatsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
  },
  statItem: {
    alignItems: "center",
    flex: 1,
  },
  statValue: {
    fontSize: 14,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  statLabel: {
    fontSize: 11,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  statSeparator: {
    width: 1,
    height: 20,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
  },

  // Grouped iOS Cards
  sectionHeader: {
    fontSize: 12,
    fontWeight: "600",
    color: Colors.textSecondary,
    letterSpacing: 0.8,
    textTransform: "uppercase",
    marginBottom: 8,
    marginLeft: 6,
  },
  groupedCard: {
    backgroundColor: Colors.backgroundCard,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.06)",
    overflow: "hidden",
    marginBottom: 22,
  },
  tableRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 13,
    paddingHorizontal: 16,
    minHeight: 56,
  },
  iconSquircle: {
    width: 32,
    height: 32,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 14,
  },
  rowContent: {
    flex: 1,
    marginRight: 10,
  },
  rowTitle: {
    fontSize: 15.5,
    fontWeight: "500",
    color: "#FFFFFF",
    letterSpacing: -0.2,
  },
  rowSub: {
    fontSize: 12,
    color: Colors.textSecondary,
    marginTop: 2,
    lineHeight: 16,
  },
  detailPill: {
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginRight: 6,
  },
  detailPillText: {
    fontSize: 12,
    fontWeight: "600",
    color: Colors.textSecondary,
  },
  chevron: {
    marginLeft: 2,
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    marginLeft: 62,
  },
  pingBadge: {
    backgroundColor: "rgba(48, 209, 88, 0.15)",
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 10,
  },
  pingBadgeText: {
    color: Colors.systemGreen,
    fontSize: 12,
    fontWeight: "700",
  },

  // App Footer
  footerContainer: {
    alignItems: "center",
    marginTop: 18,
    marginBottom: 20,
  },
  appIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
  },
  appName: {
    fontSize: 16,
    fontWeight: "700",
    color: Colors.text,
    letterSpacing: -0.2,
  },
  versionLabel: {
    fontSize: 12.5,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  copyrightLabel: {
    fontSize: 11,
    color: Colors.textMuted,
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
