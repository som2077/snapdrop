import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Switch,
  StyleSheet,
  Alert,
  ScrollView,
  ActivityIndicator,
  Platform,
  StatusBar,
  Image,
  Modal,
  Animated,
  PanResponder,
  Easing,
  Dimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import {
  StorageService,
  AppSettings,
  defaultSettings,
  DownloadItem,
} from "../services/storage";
import { ApiService } from "../services/api";
import { Colors } from "../theme/colors";

const { height: SCREEN_HEIGHT } = Dimensions.get("window");

const QUALITY_OPTIONS = [
  { id: "ask", label: "Ask Every Time", desc: "Select quality per download" },
  { id: "1080p", label: "Best Available (1080p HD)", desc: "Highest visual fidelity" },
  { id: "720p", label: "Standard (720p HD)", desc: "Balanced file size & speed" },
  { id: "audio", label: "Audio Only (320Kbps)", desc: "Extract MP3/M4A sound track" },
];

const SUPPORTED_PLATFORMS = [
  { name: "YouTube", tag: "Videos, Shorts, Audio", icon: "logo-youtube", color: "#FF0000" },
  { name: "Instagram", tag: "Reels, Posts, Carousels, Audio", icon: "logo-instagram", color: "#E1306C" },
  { name: "Facebook", tag: "Watch Videos, Reels", icon: "logo-facebook", color: "#1877F2" },
  { name: "TikTok", tag: "HD Videos without watermark", icon: "logo-tiktok", color: "#000000" },
  { name: "Twitter / X", tag: "Posts, Clips, Threads", icon: "logo-twitter", color: "#1DA1F2" },
  { name: "WhatsApp", tag: "Status Video & Photo Saver", icon: "logo-whatsapp", color: "#25D366" },
  { name: "Pinterest", tag: "Pins, Videos, High-Res Photos", icon: "pin", color: "#BD081C" },
];

type ActiveSheet = "none" | "server" | "quality" | "platforms" | "policy";

export default function SettingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [settings, setSettings] = useState<AppSettings>(defaultSettings);
  const [backendUrl, setBackendUrl] = useState(defaultSettings.backendUrl);
  const [historyCount, setHistoryCount] = useState<number>(0);
  const [testing, setTesting] = useState(false);
  const [serverStatus, setServerStatus] = useState<"checking" | "online" | "offline">("checking");
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeSheet, setActiveSheet] = useState<ActiveSheet>("none");

  // Sheet Animation
  const sheetPanY = useRef(new Animated.Value(SCREEN_HEIGHT)).current;

  useEffect(() => {
    loadSettings();
    testServerConnection(false);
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
    setBackendUrl(s.backendUrl);
    const history = await StorageService.getHistory();
    const cleanHistory = history.filter((x) => !x.id.startsWith("sample_"));
    setHistoryCount(cleanHistory.length);
  };

  const testServerConnection = async (showAlert = false) => {
    setTesting(true);
    setServerStatus("checking");
    const startTime = Date.now();
    try {
      const cleanUrl = backendUrl.replace(/\/+$/, "");
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);
      const resp = await fetch(`${cleanUrl}/api/health`, {
        method: "GET",
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      const elapsed = Date.now() - startTime;
      const data = await resp.json().catch(() => ({}));

      if (resp.ok && (data.status === "ok" || data.status === "healthy" || resp.status === 200)) {
        setServerStatus("online");
        setLatencyMs(elapsed);
        if (showAlert) {
          Alert.alert(
            "Connection Successful",
            `Connected to yt-dlp extraction engine.\nLatency: ${elapsed} ms\nHost: ${cleanUrl}`,
          );
        }
      } else {
        setServerStatus("offline");
        setLatencyMs(null);
        if (showAlert) {
          Alert.alert("Server Error", "Server responded with an unexpected status code.");
        }
      }
    } catch {
      setServerStatus("offline");
      setLatencyMs(null);
      if (showAlert) {
        Alert.alert(
          "Connection Failed",
          `Could not reach ${backendUrl}.\nEnsure the server is running and accessible.`,
        );
      }
    } finally {
      setTesting(false);
    }
  };

  const handleSaveUrl = async (newUrl = backendUrl) => {
    const clean = newUrl.trim().replace(/\/+$/, "");
    setBackendUrl(clean);
    setSettings((prev) => ({ ...prev, backendUrl: clean }));
    await StorageService.saveSettings({ backendUrl: clean });
    closeSheet(() => {
      testServerConnection(true);
    });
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
    Alert.alert(
      "Clear Download History",
      "Are you sure you want to remove all download records? Media files already saved to your device Photos / Gallery will not be deleted.",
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
      "Restore all settings to original factory defaults?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Reset",
          style: "destructive",
          onPress: async () => {
            await StorageService.saveSettings(defaultSettings);
            setSettings(defaultSettings);
            setBackendUrl(defaultSettings.backendUrl);
            Alert.alert("Reset", "Settings have been restored to defaults.");
          },
        },
      ],
    );
  };

  // Filter items if search is active
  const q = searchQuery.toLowerCase().trim();
  const showServer = !q || q.includes("server") || q.includes("backend") || q.includes("network") || q.includes("host") || q.includes("url");
  const showDownloads = !q || q.includes("download") || q.includes("photo") || q.includes("gallery") || q.includes("clipboard") || q.includes("quality") || q.includes("auto");
  const showStorage = !q || q.includes("storage") || q.includes("data") || q.includes("history") || q.includes("clear") || q.includes("cache") || q.includes("library");
  const showAbout = !q || q.includes("about") || q.includes("platform") || q.includes("policy") || q.includes("copyright") || q.includes("fair") || q.includes("reset");

  const currentQualityLabel = useMemo(() => {
    const found = QUALITY_OPTIONS.find((o) => o.id === (settings.preferredQuality || "ask"));
    return found ? found.label.split(" ")[0] : "Ask";
  }, [settings.preferredQuality]);

  const shortBackendUrl = useMemo(() => {
    try {
      const u = new URL(backendUrl);
      return u.hostname;
    } catch {
      return backendUrl.replace(/^https?:\/\//, "").split("/")[0] || "Custom Server";
    }
  }, [backendUrl]);

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" translucent backgroundColor="transparent" />

      {/* iOS Large Title Navigation Header */}
      <View style={[styles.headerContainer, { paddingTop: Math.max(insets.top, 20) + 12 }]}>
        <View style={styles.headerTopRow}>
          <Text style={styles.largeTitle}>Settings</Text>
          <TouchableOpacity
            style={styles.headerIconButton}
            onPress={() => setActiveSheet("platforms")}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="sparkles" size={22} color={Colors.primary} />
          </TouchableOpacity>
        </View>

        {/* iOS Search Bar inside Settings */}
        <View style={styles.searchBarBox}>
          <Ionicons name="search" size={16} color={Colors.textSecondary} style={{ marginRight: 8 }} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search Settings"
            placeholderTextColor={Colors.textMuted}
            value={searchQuery}
            onChangeText={setSearchQuery}
            autoCapitalize="none"
            autoCorrect={false}
            clearButtonMode="while-editing"
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery("")} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="close-circle" size={16} color={Colors.textMuted} />
            </TouchableOpacity>
          )}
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
        {/* Apple ID Style Identity Card */}
        {!searchQuery && (
          <TouchableOpacity
            style={styles.heroCard}
            onPress={() => setActiveSheet("server")}
            activeOpacity={0.8}
          >
            <Image
              source={require("../../assets/images/icon.png")}
              style={styles.heroAppIcon}
              resizeMode="contain"
            />
            <View style={styles.heroTextCol}>
              <View style={styles.heroTitleRow}>
                <Text style={styles.heroTitle}>SnapDrop Pro</Text>
                <View style={styles.proPill}>
                  <Text style={styles.proPillText}>ENGINE</Text>
                </View>
              </View>
              <Text style={styles.heroSubtitle}>Universal Social Media Downloader</Text>
              <View style={styles.heroStatusRow}>
                <View
                  style={[
                    styles.statusDot,
                    serverStatus === "online" && styles.statusDotOnline,
                    serverStatus === "checking" && styles.statusDotChecking,
                    serverStatus === "offline" && styles.statusDotOffline,
                  ]}
                />
                <Text style={styles.heroStatusText}>
                  {serverStatus === "online"
                    ? `Server Online • ${latencyMs ?? 150} ms`
                    : serverStatus === "checking"
                      ? "Verifying Engine..."
                      : "Server Disconnected"}
                </Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
          </TouchableOpacity>
        )}

        {/* Section 1: Server & Network Engine */}
        {showServer && (
          <>
            <Text style={styles.sectionHeader}>SERVER & ENGINE</Text>
            <View style={styles.groupedCard}>
              <TouchableOpacity
                style={styles.tableRow}
                onPress={() => setActiveSheet("server")}
                activeOpacity={0.7}
              >
                <View style={[styles.iconSquircle, { backgroundColor: Colors.systemBlue }]}>
                  <Ionicons name="server" size={17} color="#FFFFFF" />
                </View>
                <View style={styles.rowContent}>
                  <Text style={styles.rowTitle}>Backend Server</Text>
                  <Text style={styles.rowSub}>yt-dlp extraction host</Text>
                </View>
                <Text style={styles.detailText} numberOfLines={1}>
                  {shortBackendUrl}
                </Text>
                <Ionicons name="chevron-forward" size={17} color={Colors.textMuted} style={styles.chevron} />
              </TouchableOpacity>

              <View style={styles.rowDivider} />

              <TouchableOpacity
                style={styles.tableRow}
                onPress={() => testServerConnection(true)}
                disabled={testing}
                activeOpacity={0.7}
              >
                <View style={[styles.iconSquircle, { backgroundColor: Colors.systemGreen }]}>
                  <Ionicons name="pulse" size={17} color="#FFFFFF" />
                </View>
                <View style={styles.rowContent}>
                  <Text style={styles.rowTitle}>Test Connection</Text>
                  <Text style={styles.rowSub}>Ping engine & verify speed</Text>
                </View>
                {testing ? (
                  <ActivityIndicator size="small" color={Colors.primary} />
                ) : (
                  <View style={styles.pingBadge}>
                    <Text style={styles.pingBadgeText}>
                      {latencyMs ? `${latencyMs} ms` : "Ping"}
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
            </View>
            <Text style={styles.sectionFooter}>
              The backend engine uses yt-dlp and FFmpeg to parse media links and mux DASH audio/video streams in real-time.
            </Text>
          </>
        )}

        {/* Section 2: Downloads & Formats */}
        {showDownloads && (
          <>
            <Text style={styles.sectionHeader}>DOWNLOADS & PREFERENCES</Text>
            <View style={styles.groupedCard}>
              <TouchableOpacity
                style={styles.tableRow}
                onPress={() => setActiveSheet("quality")}
                activeOpacity={0.7}
              >
                <View style={[styles.iconSquircle, { backgroundColor: Colors.systemOrange }]}>
                  <Ionicons name="film" size={17} color="#FFFFFF" />
                </View>
                <View style={styles.rowContent}>
                  <Text style={styles.rowTitle}>Preferred Quality</Text>
                  <Text style={styles.rowSub}>Default format resolution</Text>
                </View>
                <Text style={styles.detailText}>{currentQualityLabel}</Text>
                <Ionicons name="chevron-forward" size={17} color={Colors.textMuted} style={styles.chevron} />
              </TouchableOpacity>

              <View style={styles.rowDivider} />

              <View style={styles.tableRow}>
                <View style={[styles.iconSquircle, { backgroundColor: Colors.systemPurple }]}>
                  <Ionicons name="images" size={17} color="#FFFFFF" />
                </View>
                <View style={styles.rowContent}>
                  <Text style={styles.rowTitle}>Save to Photos</Text>
                  <Text style={styles.rowSub}>Direct export to DCIM Gallery</Text>
                </View>
                <Switch
                  value={settings.saveToGallery}
                  onValueChange={toggleGallery}
                  thumbColor={Platform.OS === "android" ? "#FFFFFF" : undefined}
                  trackColor={{
                    false: Colors.backgroundElevated,
                    true: Colors.systemGreen,
                  }}
                />
              </View>

              <View style={styles.rowDivider} />

              <View style={styles.tableRow}>
                <View style={[styles.iconSquircle, { backgroundColor: Colors.systemIndigo }]}>
                  <Ionicons name="clipboard" size={17} color="#FFFFFF" />
                </View>
                <View style={styles.rowContent}>
                  <Text style={styles.rowTitle}>Auto-Detect Clipboard</Text>
                  <Text style={styles.rowSub}>Prompt to fetch copied media links</Text>
                </View>
                <Switch
                  value={settings.autoDetectClipboard}
                  onValueChange={toggleClipboard}
                  thumbColor={Platform.OS === "android" ? "#FFFFFF" : undefined}
                  trackColor={{
                    false: Colors.backgroundElevated,
                    true: Colors.systemGreen,
                  }}
                />
              </View>
            </View>
            <Text style={styles.sectionFooter}>
              When enabled, SnapDrop automatically parses copied social links upon opening and saves completed downloads to your device photo library.
            </Text>
          </>
        )}

        {/* Section 3: Storage & Library */}
        {showStorage && (
          <>
            <Text style={styles.sectionHeader}>STORAGE & DATA</Text>
            <View style={styles.groupedCard}>
              <TouchableOpacity
                style={styles.tableRow}
                onPress={() => router.push("/history")}
                activeOpacity={0.7}
              >
                <View style={[styles.iconSquircle, { backgroundColor: Colors.systemTeal }]}>
                  <Ionicons name="folder" size={17} color="#FFFFFF" />
                </View>
                <View style={styles.rowContent}>
                  <Text style={styles.rowTitle}>Offline Media Library</Text>
                  <Text style={styles.rowSub}>Saved songs, reels and photos</Text>
                </View>
                <Text style={styles.detailText}>{historyCount} items</Text>
                <Ionicons name="chevron-forward" size={17} color={Colors.textMuted} style={styles.chevron} />
              </TouchableOpacity>

              <View style={styles.rowDivider} />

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
                  <Text style={styles.rowSub}>Reset list of previous downloads</Text>
                </View>
                <Ionicons name="chevron-forward" size={17} color={Colors.textMuted} style={styles.chevron} />
              </TouchableOpacity>
            </View>
            <Text style={styles.sectionFooter}>
              Clearing history records only wipes local download records; files already saved to your device Photos / Gallery will remain intact.
            </Text>
          </>
        )}

        {/* Section 4: About & Guidelines */}
        {showAbout && (
          <>
            <Text style={styles.sectionHeader}>ABOUT & SUPPORT</Text>
            <View style={styles.groupedCard}>
              <TouchableOpacity
                style={styles.tableRow}
                onPress={() => setActiveSheet("platforms")}
                activeOpacity={0.7}
              >
                <View style={[styles.iconSquircle, { backgroundColor: Colors.systemPink }]}>
                  <Ionicons name="globe" size={17} color="#FFFFFF" />
                </View>
                <View style={styles.rowContent}>
                  <Text style={styles.rowTitle}>Supported Platforms</Text>
                  <Text style={styles.rowSub}>YouTube, Instagram, TikTok, Facebook, X</Text>
                </View>
                <Text style={styles.detailText}>7 Sites</Text>
                <Ionicons name="chevron-forward" size={17} color={Colors.textMuted} style={styles.chevron} />
              </TouchableOpacity>

              <View style={styles.rowDivider} />

              <TouchableOpacity
                style={styles.tableRow}
                onPress={() => setActiveSheet("policy")}
                activeOpacity={0.7}
              >
                <View style={[styles.iconSquircle, { backgroundColor: Colors.textSecondary }]}>
                  <Ionicons name="shield-checkmark" size={17} color="#FFFFFF" />
                </View>
                <View style={styles.rowContent}>
                  <Text style={styles.rowTitle}>Fair-Use Guidelines</Text>
                  <Text style={styles.rowSub}>Educational & personal backup terms</Text>
                </View>
                <Ionicons name="chevron-forward" size={17} color={Colors.textMuted} style={styles.chevron} />
              </TouchableOpacity>

              <View style={styles.rowDivider} />

              <TouchableOpacity
                style={styles.tableRow}
                onPress={handleResetSettings}
                activeOpacity={0.7}
              >
                <View style={[styles.iconSquircle, { backgroundColor: Colors.primary }]}>
                  <Ionicons name="refresh" size={17} color="#FFFFFF" />
                </View>
                <View style={styles.rowContent}>
                  <Text style={styles.rowTitle}>Reset All Settings</Text>
                  <Text style={styles.rowSub}>Restore factory defaults</Text>
                </View>
                <Ionicons name="chevron-forward" size={17} color={Colors.textMuted} style={styles.chevron} />
              </TouchableOpacity>
            </View>
          </>
        )}

        {/* Apple HIG Footer Info */}
        <View style={styles.footerContainer}>
          <Text style={styles.appName}>SnapDrop for iOS</Text>
          <Text style={styles.versionLabel}>Version 1.0.0 (Build 42)</Text>
          <Text style={styles.copyrightLabel}>Engineered with Apple Human Interface Guidelines</Text>
        </View>
      </ScrollView>

      {/* ======================================================== */}
      {/* INTERACTIVE MODAL SHEETS (Native iOS Sheet Presentations) */}
      {/* ======================================================== */}
      <Modal
        visible={activeSheet !== "none"}
        transparent
        animationType="none"
        statusBarTranslucent
        onRequestClose={() => closeSheet()}
      >
        <View style={styles.modalRoot}>
          {/* Backdrop */}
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
            <TouchableOpacity style={styles.backdropDismiss} activeOpacity={1} onPress={() => closeSheet()} />
          </Animated.View>

          {/* Sheet Card */}
          <Animated.View
            style={[
              styles.sheetCard,
              {
                transform: [{ translateY: sheetPanY }],
                paddingBottom: Math.max(insets.bottom, 20) + 16,
              },
            ]}
          >
            {/* Grabber Handle */}
            <View style={styles.sheetHandleContainer}>
              <View style={styles.sheetHandle} />
            </View>

            {/* 1. SERVER CONFIG SHEET */}
            {activeSheet === "server" && (
              <View>
                <View style={styles.sheetHeader}>
                  <Text style={styles.sheetHeaderTitle}>Backend Engine Host</Text>
                  <TouchableOpacity onPress={() => closeSheet()} style={styles.sheetDoneBtn}>
                    <Text style={styles.sheetDoneText}>Done</Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.sheetDescription}>
                  Enter the URL where your Python yt-dlp & FFmpeg backend server is running.
                </Text>

                <View style={styles.sheetInputBox}>
                  <Ionicons name="server-outline" size={18} color={Colors.primary} style={{ marginRight: 10 }} />
                  <TextInput
                    style={styles.sheetTextInput}
                    value={backendUrl}
                    onChangeText={setBackendUrl}
                    placeholder="https://your-service.onrender.com"
                    placeholderTextColor={Colors.textMuted}
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                  {backendUrl !== defaultSettings.backendUrl && (
                    <TouchableOpacity onPress={() => setBackendUrl(defaultSettings.backendUrl)}>
                      <Text style={styles.sheetResetBtn}>Reset</Text>
                    </TouchableOpacity>
                  )}
                </View>

                {/* Presets */}
                <Text style={styles.presetLabel}>QUICK PRESETS</Text>
                <View style={styles.presetRow}>
                  <TouchableOpacity
                    style={styles.presetBtn}
                    onPress={() => setBackendUrl(defaultSettings.backendUrl)}
                  >
                    <Ionicons name="cloud" size={15} color={Colors.primary} />
                    <Text style={styles.presetBtnText}>Render Cloud</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.presetBtn}
                    onPress={() => setBackendUrl("http://127.0.0.1:8000")}
                  >
                    <Ionicons name="laptop" size={15} color={Colors.systemTeal} />
                    <Text style={styles.presetBtnText}>Local Host (8000)</Text>
                  </TouchableOpacity>
                </View>

                {/* Action Buttons */}
                <View style={styles.sheetActionRow}>
                  <TouchableOpacity
                    style={styles.sheetTestBtn}
                    onPress={() => testServerConnection(true)}
                    disabled={testing}
                  >
                    {testing ? (
                      <ActivityIndicator size="small" color={Colors.primary} />
                    ) : (
                      <>
                        <Ionicons name="pulse" size={16} color={Colors.primary} />
                        <Text style={styles.sheetTestText}>Test Latency</Text>
                      </>
                    )}
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.sheetSaveBtn}
                    onPress={() => handleSaveUrl(backendUrl)}
                  >
                    <Text style={styles.sheetSaveText}>Save Host</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {/* 2. QUALITY PICKER SHEET */}
            {activeSheet === "quality" && (
              <View>
                <View style={styles.sheetHeader}>
                  <Text style={styles.sheetHeaderTitle}>Preferred Video Quality</Text>
                  <TouchableOpacity onPress={() => closeSheet()} style={styles.sheetDoneBtn}>
                    <Text style={styles.sheetDoneText}>Done</Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.sheetDescription}>
                  Choose your default resolution when extracting media streams:
                </Text>

                <View style={styles.qualityList}>
                  {QUALITY_OPTIONS.map((opt) => {
                    const isSelected = (settings.preferredQuality || "ask") === opt.id;
                    return (
                      <TouchableOpacity
                        key={opt.id}
                        style={styles.qualityRow}
                        onPress={() => handleSelectQuality(opt.id)}
                        activeOpacity={0.7}
                      >
                        <View style={{ flex: 1, marginRight: 12 }}>
                          <Text style={[styles.qualityRowTitle, isSelected && { color: Colors.primary }]}>
                            {opt.label}
                          </Text>
                          <Text style={styles.qualityRowDesc}>{opt.desc}</Text>
                        </View>
                        {isSelected && (
                          <Ionicons name="checkmark-circle" size={22} color={Colors.primary} />
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}

            {/* 3. SUPPORTED PLATFORMS SHEET */}
            {activeSheet === "platforms" && (
              <View>
                <View style={styles.sheetHeader}>
                  <Text style={styles.sheetHeaderTitle}>Supported Platforms</Text>
                  <TouchableOpacity onPress={() => closeSheet()} style={styles.sheetDoneBtn}>
                    <Text style={styles.sheetDoneText}>Done</Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.sheetDescription}>
                  SnapDrop features automatic link extraction, carousel parsing, and video audio muxing for:
                </Text>

                <ScrollView style={{ maxHeight: 340 }} showsVerticalScrollIndicator={false}>
                  {SUPPORTED_PLATFORMS.map((p, idx) => (
                    <View key={idx} style={styles.platformRow}>
                      <View style={[styles.platformIconCircle, { backgroundColor: p.color }]}>
                        <Ionicons name={p.icon as any} size={18} color="#FFFFFF" />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.platformName}>{p.name}</Text>
                        <Text style={styles.platformTag}>{p.tag}</Text>
                      </View>
                      <Ionicons name="checkmark" size={16} color={Colors.systemGreen} />
                    </View>
                  ))}
                </ScrollView>
              </View>
            )}

            {/* 4. POLICY / FAIR USE SHEET */}
            {activeSheet === "policy" && (
              <View>
                <View style={styles.sheetHeader}>
                  <Text style={styles.sheetHeaderTitle}>Fair-Use Guidelines</Text>
                  <TouchableOpacity onPress={() => closeSheet()} style={styles.sheetDoneBtn}>
                    <Text style={styles.sheetDoneText}>Done</Text>
                  </TouchableOpacity>
                </View>

                <ScrollView style={{ maxHeight: 320 }} showsVerticalScrollIndicator={false}>
                  <Text style={styles.policyBodyText}>
                    SnapDrop is engineered strictly for personal, educational, and backup purposes.
                    {"\n\n"}
                    1. <Text style={{ fontWeight: "700", color: Colors.text }}>Ownership & Authorization:</Text> You must only download media that you have authored, publicly made available by copyright holders under creative commons, or have explicit permission to preserve offline.
                    {"\n\n"}
                    2. <Text style={{ fontWeight: "700", color: Colors.text }}>Commercial Restrictions:</Text> Media downloaded with SnapDrop must not be resold, broadcasted, or redistributed without permission from original content creators.
                    {"\n\n"}
                    3. <Text style={{ fontWeight: "700", color: Colors.text }}>Platform Terms:</Text> Respect the terms of service of each social platform. SnapDrop does not circumvent DRM protections or access private/restricted posts.
                  </Text>
                </ScrollView>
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
    paddingBottom: 10,
    backgroundColor: Colors.background,
  },
  headerTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  largeTitle: {
    fontSize: 34,
    fontWeight: "700",
    color: Colors.text,
    letterSpacing: -0.6,
  },
  headerIconButton: {
    padding: 6,
  },
  searchBarBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.backgroundCard,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 38,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: Colors.text,
    paddingVertical: 4,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 8,
  },

  // ------------------------------------
  // Apple ID / Hero Card Style
  // ------------------------------------
  heroCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.backgroundCard,
    borderRadius: 16,
    padding: 14,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  heroAppIcon: {
    width: 52,
    height: 52,
    borderRadius: 13,
    marginRight: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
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
    fontSize: 17,
    fontWeight: "600",
    color: Colors.text,
    letterSpacing: -0.3,
  },
  proPill: {
    backgroundColor: Colors.primaryMuted,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  proPillText: {
    fontSize: 9.5,
    fontWeight: "700",
    color: Colors.primary,
    letterSpacing: 0.5,
  },
  heroSubtitle: {
    fontSize: 12.5,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  heroStatusRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 4,
    gap: 6,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  statusDotOnline: {
    backgroundColor: Colors.systemGreen,
    shadowColor: Colors.systemGreen,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 4,
  },
  statusDotChecking: {
    backgroundColor: Colors.systemOrange,
  },
  statusDotOffline: {
    backgroundColor: Colors.systemRed,
  },
  heroStatusText: {
    fontSize: 11.5,
    color: Colors.textSecondary,
    fontWeight: "500",
  },

  // ------------------------------------
  // Grouped Inset Table Views
  // ------------------------------------
  sectionHeader: {
    fontSize: 12.5,
    fontWeight: "600",
    color: Colors.textSecondary,
    letterSpacing: 0.8,
    textTransform: "uppercase",
    marginLeft: 16,
    marginBottom: 6,
    marginTop: 22,
  },
  groupedCard: {
    backgroundColor: Colors.backgroundCard,
    borderRadius: 14,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  tableRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 11,
    paddingHorizontal: 16,
    minHeight: 52,
  },
  iconSquircle: {
    width: 30,
    height: 30,
    borderRadius: 7,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 14,
  },
  rowContent: {
    flex: 1,
    marginRight: 10,
  },
  rowTitle: {
    fontSize: 15.5,
    fontWeight: "500",
    color: Colors.text,
    letterSpacing: -0.2,
  },
  rowSub: {
    fontSize: 12,
    color: Colors.textSecondary,
    marginTop: 1.5,
  },
  detailText: {
    fontSize: 14,
    color: Colors.textSecondary,
    marginRight: 4,
    maxWidth: 130,
  },
  chevron: {
    marginLeft: 2,
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Colors.divider,
    marginLeft: 60,
  },
  pingBadge: {
    backgroundColor: Colors.primaryMuted,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  pingBadgeText: {
    fontSize: 12,
    fontWeight: "600",
    color: Colors.primary,
  },
  sectionFooter: {
    fontSize: 12,
    color: Colors.textMuted,
    lineHeight: 16,
    marginTop: 6,
    marginHorizontal: 16,
  },

  // ------------------------------------
  // App Info Footer
  // ------------------------------------
  footerContainer: {
    alignItems: "center",
    marginTop: 36,
    marginBottom: 10,
  },
  appName: {
    fontSize: 14,
    fontWeight: "600",
    color: Colors.textSecondary,
  },
  versionLabel: {
    fontSize: 12,
    color: Colors.textMuted,
    marginTop: 2,
  },
  copyrightLabel: {
    fontSize: 11,
    color: Colors.textDim,
    marginTop: 4,
  },

  // ------------------------------------
  // Interactive Modal Sheets (Apple Presentation)
  // ------------------------------------
  modalRoot: {
    flex: 1,
    justifyContent: "flex-end",
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0, 0, 0, 0.65)",
  },
  backdropDismiss: {
    flex: 1,
  },
  sheetCard: {
    backgroundColor: Colors.backgroundCard,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 20,
    paddingTop: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    borderBottomWidth: 0,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.5,
    shadowRadius: 16,
    elevation: 20,
  },
  sheetHandleContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 6,
    paddingBottom: 12,
  },
  sheetHandle: {
    width: 36,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: "rgba(255, 255, 255, 0.28)",
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 6,
  },
  sheetHeaderTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: Colors.text,
    letterSpacing: -0.3,
  },
  sheetDoneBtn: {
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  sheetDoneText: {
    fontSize: 16,
    fontWeight: "600",
    color: Colors.primary,
  },
  sheetDescription: {
    fontSize: 13,
    color: Colors.textSecondary,
    marginBottom: 16,
    lineHeight: 18,
  },
  sheetInputBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.backgroundElevated,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 48,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    marginBottom: 14,
  },
  sheetTextInput: {
    flex: 1,
    fontSize: 14,
    color: Colors.text,
  },
  sheetResetBtn: {
    fontSize: 13,
    fontWeight: "600",
    color: Colors.primary,
    paddingHorizontal: 6,
  },
  presetLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: Colors.textMuted,
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  presetRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 20,
  },
  presetBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: Colors.backgroundElevated,
    borderRadius: 10,
    paddingVertical: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  presetBtnText: {
    fontSize: 12.5,
    fontWeight: "500",
    color: Colors.text,
  },
  sheetActionRow: {
    flexDirection: "row",
    gap: 10,
  },
  sheetTestBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: 46,
    borderRadius: 23,
    backgroundColor: Colors.primaryMuted,
  },
  sheetTestText: {
    fontSize: 14,
    fontWeight: "600",
    color: Colors.primary,
  },
  sheetSaveBtn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    height: 46,
    borderRadius: 23,
    backgroundColor: Colors.primary,
  },
  sheetSaveText: {
    fontSize: 14,
    fontWeight: "700",
    color: Colors.primaryText,
  },
  qualityList: {
    gap: 6,
  },
  qualityRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: Colors.backgroundElevated,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  qualityRowTitle: {
    fontSize: 15,
    fontWeight: "600",
    color: Colors.text,
  },
  qualityRowDesc: {
    fontSize: 12,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  platformRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.divider,
    gap: 12,
  },
  platformIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  platformName: {
    fontSize: 14.5,
    fontWeight: "600",
    color: Colors.text,
  },
  platformTag: {
    fontSize: 11.5,
    color: Colors.textSecondary,
    marginTop: 1,
  },
  policyBodyText: {
    fontSize: 13,
    color: Colors.textSecondary,
    lineHeight: 19,
  },
});
