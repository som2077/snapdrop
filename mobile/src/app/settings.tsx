import React, { useState, useEffect } from "react";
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
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import {
  StorageService,
  AppSettings,
  defaultSettings,
} from "../services/storage";
import { Colors } from "../theme/colors";

export default function SettingsScreen() {
  const router = useRouter();
  const [settings, setSettings] = useState<AppSettings>(defaultSettings);
  const [backendUrl, setBackendUrl] = useState(defaultSettings.backendUrl);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    const s = await StorageService.getSettings();
    setSettings(s);
    setBackendUrl(s.backendUrl);
  };

  const handleSaveUrl = async () => {
    await StorageService.saveSettings({ backendUrl });
    Alert.alert("Saved! ✅", "Backend server URL updated successfully.");
  };

  const toggleClipboard = async (val: boolean) => {
    setSettings((prev) => ({ ...prev, autoDetectClipboard: val }));
    await StorageService.saveSettings({ autoDetectClipboard: val });
  };

  const toggleGallery = async (val: boolean) => {
    setSettings((prev) => ({ ...prev, saveToGallery: val }));
    await StorageService.saveSettings({ saveToGallery: val });
  };

  const testConnection = async () => {
    setTesting(true);
    try {
      const cleanUrl = backendUrl.replace(/\/+$/, "");
      const resp = await fetch(`${cleanUrl}/api/health`, { method: "GET" });
      const data = await resp.json();
      if (resp.ok && data.status === "ok") {
        Alert.alert(
          "Connected! 🚀",
          `Successfully reached backend engine:\n${cleanUrl}`,
        );
      } else {
        Alert.alert("Response Error", "Server replied with unexpected status.");
      }
    } catch (e: any) {
      Alert.alert(
        "Connection Failed ⚠️",
        `Could not reach ${backendUrl}.\nMake sure your PC backend is running and 'adb reverse tcp:8000 tcp:8000' is executed.`,
      );
    } finally {
      setTesting(false);
    }
  };

  const handleClearAll = () => {
    Alert.alert("Clear History", "Delete all download records from history?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Clear All",
        style: "destructive",
        onPress: async () => {
          await StorageService.clearHistory();
          Alert.alert("Cleared", "Download history has been reset.");
        },
      },
    ]);
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* Top Navbar matching 2342.jpeg */}
      <View style={styles.topHeaderNav}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => router.back()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Ionicons name="arrow-back" size={24} color={Colors.text} />
        </TouchableOpacity>

        <View style={styles.topHeaderTitles}>
          <Text style={styles.topHeaderSubtitle}>SnapDrop</Text>
          <Text style={styles.topHeaderMainTitle}>Settings</Text>
        </View>

        <View style={styles.topHeaderRight}>
          <TouchableOpacity
            style={styles.topHeaderIconButton}
            onPress={() =>
              Alert.alert(
                "About SnapDrop ⚡",
                "Universal Social Downloader with yt-dlp & FFmpeg real-time muxing engine.",
              )
            }
          >
            <Ionicons
              name="information-circle-outline"
              size={22}
              color={Colors.text}
            />
          </TouchableOpacity>
        </View>
      </View>

      {/* Backend API Configuration */}
      <View style={styles.section}>
        <View style={styles.sectionHeaderRow}>
          <Ionicons
            name="server-outline"
            size={18}
            color={Colors.primary}
            style={{ marginRight: 8 }}
          />
          <Text style={styles.sectionHeader}>Backend Server Configuration</Text>
        </View>
        <Text style={styles.sectionDescription}>
          The backend engine executes yt-dlp & FFmpeg to extract formats and mux
          DASH audio/video. For USB Android debugging, use 127.0.0.1:8000 with
          adb reverse.
        </Text>

        <View style={styles.inputRow}>
          <TextInput
            style={styles.input}
            value={backendUrl}
            onChangeText={setBackendUrl}
            placeholder="https://snapdrop-yu8c.onrender.com"
            placeholderTextColor={Colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <TouchableOpacity
            style={styles.saveBtn}
            onPress={handleSaveUrl}
            activeOpacity={0.8}
          >
            <Text style={styles.saveBtnText}>Save</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={styles.testBtn}
          onPress={testConnection}
          disabled={testing}
          activeOpacity={0.8}
        >
          {testing ? (
            <ActivityIndicator color={Colors.primary} size="small" />
          ) : (
            <>
              <Ionicons name="flash-outline" size={16} color={Colors.primary} />
              <Text style={styles.testBtnText}>Test Server Connection</Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      {/* Preferences */}
      <View style={styles.section}>
        <View style={styles.sectionHeaderRow}>
          <Ionicons
            name="options-outline"
            size={18}
            color={Colors.primary}
            style={{ marginRight: 8 }}
          />
          <Text style={styles.sectionHeader}>Preferences</Text>
        </View>

        <View style={styles.row}>
          <View style={{ flex: 1, marginRight: 10 }}>
            <Text style={styles.rowTitle}>Auto-detect Copied Links</Text>
            <Text style={styles.rowSub}>
              Prompts to fetch when opening the app with a media link
            </Text>
          </View>
          <Switch
            value={settings.autoDetectClipboard}
            onValueChange={toggleClipboard}
            thumbColor={
              settings.autoDetectClipboard ? Colors.primary : Colors.textMuted
            }
            trackColor={{ false: Colors.border, true: Colors.primaryMuted }}
          />
        </View>

        <View style={[styles.row, { borderBottomWidth: 0 }]}>
          <View style={{ flex: 1, marginRight: 10 }}>
            <Text style={styles.rowTitle}>Save Directly to Phone Gallery</Text>
            <Text style={styles.rowSub}>
              Stores downloaded media into DCIM / SnapDrop
            </Text>
          </View>
          <Switch
            value={settings.saveToGallery}
            onValueChange={toggleGallery}
            thumbColor={
              settings.saveToGallery ? Colors.primary : Colors.textMuted
            }
            trackColor={{ false: Colors.border, true: Colors.primaryMuted }}
          />
        </View>
      </View>

      {/* Data Management */}
      <View style={styles.section}>
        <View style={styles.sectionHeaderRow}>
          <Ionicons
            name="trash-outline"
            size={18}
            color={Colors.danger}
            style={{ marginRight: 8 }}
          />
          <Text style={styles.sectionHeader}>Data Management</Text>
        </View>
        <TouchableOpacity
          style={styles.dangerBtn}
          onPress={handleClearAll}
          activeOpacity={0.8}
        >
          <Ionicons name="trash-bin-outline" size={18} color={Colors.danger} />
          <Text style={styles.dangerBtnText}>Clear Download History</Text>
        </TouchableOpacity>
      </View>

      {/* Fair-Use & Legal Policy (Section 16.2) */}
      <View style={styles.section}>
        <View style={styles.sectionHeaderRow}>
          <Ionicons
            name="shield-checkmark-outline"
            size={18}
            color={Colors.primary}
            style={{ marginRight: 8 }}
          />
          <Text style={styles.sectionHeader}>Fair Use & Copyright Policy</Text>
        </View>
        <Text style={styles.legalNoticeText}>
          SnapDrop is designed for personal and educational backup purposes only. You must only download publicly accessible media that you own or have explicit permission to download from the copyright holder. Respect content creators and the terms of service of each platform.
        </Text>
      </View>

      {/* App Version Info */}
      <View style={styles.versionContainer}>
        <Image
          source={require("../../assets/images/icon.png")}
          style={styles.appIconSmall}
          resizeMode="contain"
        />
        <Text style={styles.appName}>SnapDrop v1.0.0</Text>
        <Text style={styles.appDescription}>
          Pure Dark Mode Universal Social Downloader
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  content: {
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 40,
  },
  topHeaderNav: {
    flexDirection: "row",
    alignItems: "center",
    paddingTop: Platform.OS === "ios" ? 44 : StatusBar.currentHeight || 12,
    paddingBottom: 16,
    marginBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  backButton: {
    padding: 6,
    marginRight: 12,
  },
  topHeaderTitles: {
    flex: 1,
  },
  topHeaderSubtitle: {
    color: Colors.textSecondary,
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 0.5,
  },
  topHeaderMainTitle: {
    color: Colors.text,
    fontSize: 20,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
  topHeaderRight: {
    flexDirection: "row",
    alignItems: "center",
  },
  topHeaderIconButton: {
    padding: 6,
  },
  section: {
    backgroundColor: Colors.backgroundCard,
    borderRadius: 18,
    padding: 18,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
  },
  sectionHeader: {
    fontSize: 15,
    fontWeight: "700",
    color: Colors.text,
  },
  sectionDescription: {
    fontSize: 12,
    color: Colors.textSecondary,
    marginBottom: 16,
    lineHeight: 18,
  },
  inputRow: {
    flexDirection: "row",
    gap: 10,
  },
  input: {
    flex: 1,
    backgroundColor: Colors.backgroundElevated,
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 48,
    color: Colors.text,
    fontSize: 14,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  saveBtn: {
    backgroundColor: Colors.primary,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 18,
    borderRadius: 12,
  },
  saveBtnText: {
    color: Colors.primaryText,
    fontWeight: "800",
    fontSize: 14,
  },
  testBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 14,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: Colors.primaryMuted,
    gap: 8,
    borderWidth: 1,
    borderColor: Colors.primary,
  },
  testBtnText: {
    color: Colors.primary,
    fontWeight: "700",
    fontSize: 13,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: Colors.divider,
  },
  rowTitle: {
    color: Colors.text,
    fontSize: 14,
    fontWeight: "600",
  },
  rowSub: {
    color: Colors.textMuted,
    fontSize: 11,
    marginTop: 3,
  },
  dangerBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: "rgba(239, 68, 68, 0.12)",
    borderWidth: 1,
    borderColor: Colors.danger,
    gap: 8,
    marginTop: 6,
  },
  dangerBtnText: {
    color: Colors.danger,
    fontWeight: "700",
    fontSize: 14,
  },
  versionContainer: {
    alignItems: "center",
    marginTop: 14,
    paddingVertical: 10,
  },
  appIconSmall: {
    width: 52,
    height: 52,
    borderRadius: 14,
    marginBottom: 8,
  },
  appName: {
    color: Colors.textSecondary,
    fontSize: 13,
    fontWeight: "700",
  },
  appDescription: {
    color: Colors.textMuted,
    fontSize: 11,
    marginTop: 2,
  },
  legalNoticeText: {
    fontSize: 12,
    color: Colors.textSecondary,
    lineHeight: 18,
  },
});
