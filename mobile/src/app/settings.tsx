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
import { useSafeAreaInsets } from "react-native-safe-area-context";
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
  const insets = useSafeAreaInsets();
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
    Alert.alert("Saved", "Backend server URL updated successfully.");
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
          "Connected",
          `Successfully reached backend engine:\n${cleanUrl}`,
        );
      } else {
        Alert.alert("Response Error", "Server replied with unexpected status.");
      }
    } catch (e: any) {
      Alert.alert(
        "Connection Failed",
        `Could not reach ${backendUrl}.\nEnsure the server is running and accessible.`,
      );
    } finally {
      setTesting(false);
    }
  };

  const handleClearAll = () => {
    Alert.alert(
      "Clear Download History",
      "Are you sure you want to delete all download records from history? Downloaded media files in gallery will not be deleted.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Clear History",
          style: "destructive",
          onPress: async () => {
            await StorageService.clearHistory();
            Alert.alert("Cleared", "Download history has been reset.");
          },
        },
      ],
    );
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" translucent backgroundColor="transparent" />

      {/* iOS Large Title Header */}
      <View style={[styles.headerContainer, { paddingTop: Math.max(insets.top, 20) + 12 }]}>
        <View style={styles.headerTopRow}>
          <Text style={styles.largeTitle}>Settings</Text>
          <TouchableOpacity
            style={styles.infoButton}
            onPress={() =>
              Alert.alert(
                "SnapDrop",
                "Universal Media Downloader & Player built for iOS and Android.\nVersion 1.0.0",
              )
            }
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons
              name="information-circle-outline"
              size={24}
              color={Colors.primary}
            />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 24) + 40 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Section 1: Server Configuration */}
        <Text style={styles.sectionHeader}>SERVER CONFIGURATION</Text>
        <View style={styles.groupedCard}>
          <View style={styles.tableRow}>
            <View style={[styles.iconSquircle, { backgroundColor: Colors.systemBlue }]}>
              <Ionicons name="server" size={17} color="#FFFFFF" />
            </View>
            <View style={styles.rowContent}>
              <Text style={styles.rowTitle}>Backend Server</Text>
              <Text style={styles.rowSub}>yt-dlp & FFmpeg extraction engine</Text>
            </View>
          </View>

          <View style={styles.inputContainer}>
            <TextInput
              style={styles.urlInput}
              value={backendUrl}
              onChangeText={setBackendUrl}
              placeholder="https://snapdrop-yu8c.onrender.com"
              placeholderTextColor={Colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {backendUrl !== defaultSettings.backendUrl && (
              <TouchableOpacity
                onPress={() => setBackendUrl(defaultSettings.backendUrl)}
                style={styles.resetButton}
              >
                <Text style={styles.resetText}>Reset</Text>
              </TouchableOpacity>
            )}
          </View>

          <View style={styles.actionButtonsRow}>
            <TouchableOpacity
              style={styles.secondaryButton}
              onPress={testConnection}
              disabled={testing}
              activeOpacity={0.7}
            >
              {testing ? (
                <ActivityIndicator size="small" color={Colors.primary} />
              ) : (
                <>
                  <Ionicons name="pulse-outline" size={16} color={Colors.primary} />
                  <Text style={styles.secondaryButtonText}>Test Connection</Text>
                </>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.primaryButton}
              onPress={handleSaveUrl}
              activeOpacity={0.8}
            >
              <Text style={styles.primaryButtonText}>Save URL</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Section 2: General Preferences */}
        <Text style={styles.sectionHeader}>PREFERENCES</Text>
        <View style={styles.groupedCard}>
          <View style={styles.tableRow}>
            <View style={[styles.iconSquircle, { backgroundColor: Colors.systemOrange }]}>
              <Ionicons name="clipboard" size={17} color="#FFFFFF" />
            </View>
            <View style={styles.rowContent}>
              <Text style={styles.rowTitle}>Auto-Detect Clipboard</Text>
              <Text style={styles.rowSub}>Prompt to fetch when a supported link is copied</Text>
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

          <View style={styles.rowDivider} />

          <View style={styles.tableRow}>
            <View style={[styles.iconSquircle, { backgroundColor: Colors.systemPurple }]}>
              <Ionicons name="images" size={17} color="#FFFFFF" />
            </View>
            <View style={styles.rowContent}>
              <Text style={styles.rowTitle}>Save to Photos / Gallery</Text>
              <Text style={styles.rowSub}>Automatically store media in device gallery</Text>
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
        </View>

        {/* Section 3: Data Management */}
        <Text style={styles.sectionHeader}>DATA & STORAGE</Text>
        <View style={styles.groupedCard}>
          <TouchableOpacity
            style={styles.tableRow}
            onPress={handleClearAll}
            activeOpacity={0.7}
          >
            <View style={[styles.iconSquircle, { backgroundColor: Colors.systemRed }]}>
              <Ionicons name="trash" size={17} color="#FFFFFF" />
            </View>
            <View style={styles.rowContent}>
              <Text style={[styles.rowTitle, { color: Colors.danger }]}>
                Clear Download History
              </Text>
              <Text style={styles.rowSub}>Reset list of past downloads</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
          </TouchableOpacity>
        </View>

        {/* Section 4: Fair Use & Legal Policy */}
        <Text style={styles.sectionHeader}>POLICY & GUIDELINES</Text>
        <View style={styles.groupedCard}>
          <View style={styles.policyRow}>
            <View style={[styles.iconSquircle, { backgroundColor: Colors.systemIndigo }]}>
              <Ionicons name="shield-checkmark" size={17} color="#FFFFFF" />
            </View>
            <View style={styles.rowContent}>
              <Text style={styles.rowTitle}>Fair-Use Notice</Text>
              <Text style={styles.policyText}>
                SnapDrop is created for personal backups and offline viewing. Only download publicly accessible media that you own or have explicit permission to preserve. Respect copyright and platform terms.
              </Text>
            </View>
          </View>
        </View>

        {/* App Version Branding Footer */}
        <View style={styles.footerContainer}>
          <Image
            source={require("../../assets/images/icon.png")}
            style={styles.appIcon}
            resizeMode="contain"
          />
          <Text style={styles.appName}>SnapDrop</Text>
          <Text style={styles.versionLabel}>Version 1.0.0 (Build 42)</Text>
          <Text style={styles.copyrightLabel}>Crafted with iOS HIG Design Standards</Text>
        </View>
      </ScrollView>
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
    paddingBottom: 8,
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
  infoButton: {
    padding: 4,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  sectionHeader: {
    fontSize: 12.5,
    fontWeight: "600",
    color: Colors.textSecondary,
    letterSpacing: 0.8,
    textTransform: "uppercase",
    marginLeft: 16,
    marginBottom: 8,
    marginTop: 20,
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
    paddingVertical: 12,
    paddingHorizontal: 16,
    minHeight: 56,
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
    marginRight: 12,
  },
  rowTitle: {
    fontSize: 16,
    fontWeight: "500",
    color: Colors.text,
    letterSpacing: -0.2,
  },
  rowSub: {
    fontSize: 12.5,
    color: Colors.textSecondary,
    marginTop: 2,
    lineHeight: 16,
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Colors.divider,
    marginLeft: 60,
  },
  inputContainer: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 16,
    marginBottom: 12,
    backgroundColor: Colors.backgroundElevated,
    borderRadius: 10,
    paddingHorizontal: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  urlInput: {
    flex: 1,
    height: 42,
    fontSize: 14,
    color: Colors.text,
  },
  resetButton: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  resetText: {
    fontSize: 12,
    color: Colors.primary,
    fontWeight: "600",
  },
  actionButtonsRow: {
    flexDirection: "row",
    paddingHorizontal: 16,
    paddingBottom: 14,
    gap: 10,
  },
  secondaryButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: 38,
    backgroundColor: Colors.primaryMuted,
    borderRadius: 10,
  },
  secondaryButtonText: {
    fontSize: 13.5,
    fontWeight: "600",
    color: Colors.primary,
  },
  primaryButton: {
    width: 100,
    alignItems: "center",
    justifyContent: "center",
    height: 38,
    backgroundColor: Colors.primary,
    borderRadius: 10,
  },
  primaryButtonText: {
    fontSize: 13.5,
    fontWeight: "600",
    color: Colors.primaryText,
  },
  policyRow: {
    flexDirection: "row",
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  policyText: {
    fontSize: 12.5,
    color: Colors.textSecondary,
    marginTop: 4,
    lineHeight: 18,
  },
  footerContainer: {
    alignItems: "center",
    marginTop: 36,
    marginBottom: 20,
  },
  appIcon: {
    width: 48,
    height: 48,
    borderRadius: 12,
    marginBottom: 8,
  },
  appName: {
    fontSize: 16,
    fontWeight: "600",
    color: Colors.text,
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
});
