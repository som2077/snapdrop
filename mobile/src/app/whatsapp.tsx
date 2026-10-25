import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Image,
  StyleSheet,
  StatusBar,
  Dimensions,
  Alert,
  ActivityIndicator,
  Platform,
  Linking,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import * as FileSystem from "expo-file-system/legacy";
import * as MediaLibrary from "expo-media-library/legacy";
import * as Sharing from "expo-sharing";
import { Colors } from "../theme/colors";
import { MediaPlayerModal } from "../components/MediaPlayerModal";
import { PermissionService } from "../services/permissionService";
import { NotificationService } from "../services/notificationService";

const { width: SCREEN_WIDTH } = Dimensions.get("window");
const COLUMN_GAP = 12;
const HORIZONTAL_PADDING = 16;
const CARD_WIDTH = (SCREEN_WIDTH - HORIZONTAL_PADDING * 2 - COLUMN_GAP) / 2;

export interface WhatsAppStatusItem {
  id: string;
  uri: string;
  filename: string;
  isVideo: boolean;
  size?: number;
  modificationTime?: number;
}

const WHATSAPP_STATUS_DIRS = [
  // Android 11+ Scoped Storage path
  "/storage/emulated/0/Android/media/com.whatsapp/WhatsApp/Media/.Statuses/",
  // Legacy Android path
  "/storage/emulated/0/WhatsApp/Media/.Statuses/",
  // WhatsApp Business Android 11+
  "/storage/emulated/0/Android/media/com.whatsapp.w4b/WhatsApp Business/Media/.Statuses/",
  // Legacy WhatsApp Business
  "/storage/emulated/0/WhatsApp Business/Media/.Statuses/",
];

type FilterType = "all" | "video" | "image";

export default function WhatsAppStatusScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const [filter, setFilter] = useState<FilterType>("all");
  const [statuses, setStatuses] = useState<WhatsAppStatusItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [hasPermission, setHasPermission] = useState<boolean | null>(null);

  // Media preview modal
  const [previewItem, setPreviewItem] = useState<WhatsAppStatusItem | null>(
    null,
  );

  const isAndroid = Platform.OS === "android";

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/");
    }
  };

  const handleRequestPermission = async () => {
    const res = await PermissionService.requestAllPermissions();
    if (res.mediaGranted) {
      setHasPermission(true);
      scanStatuses();
    } else {
      Alert.alert(
        "Permission Denied",
        "Please enable storage or photos access in your device Settings to allow SnapDrop to scan WhatsApp statuses.",
      );
    }
  };

  const handleOpenWhatsApp = async () => {
    try {
      const canOpen = await Linking.canOpenURL("whatsapp://app");
      if (canOpen) {
        await Linking.openURL("whatsapp://app");
      } else {
        await Linking.openURL("https://api.whatsapp.com/");
      }
    } catch {
      Alert.alert(
        "Notice",
        "Please open WhatsApp from your device home screen.",
      );
    }
  };

  const scanStatuses = useCallback(async () => {
    setLoading(true);
    const found: WhatsAppStatusItem[] = [];

    try {
      if (isAndroid) {
        const granted = await PermissionService.checkPermissionsGranted();
        setHasPermission(granted);
        if (!granted) {
          setLoading(false);
          return;
        }

        for (const dir of WHATSAPP_STATUS_DIRS) {
          try {
            const dirUri = dir.startsWith("file://") ? dir : `file://${dir}`;
            const dirInfo = await FileSystem.getInfoAsync(dirUri);
            if (dirInfo.exists && dirInfo.isDirectory) {
              const files = await FileSystem.readDirectoryAsync(dirUri);
              for (const file of files) {
                if (file.startsWith(".") || file === ".nomedia") continue;
                const lower = file.toLowerCase();
                const isVideo =
                  lower.endsWith(".mp4") ||
                  lower.endsWith(".3gp") ||
                  lower.endsWith(".mov");
                const isImage =
                  lower.endsWith(".jpg") ||
                  lower.endsWith(".jpeg") ||
                  lower.endsWith(".png") ||
                  lower.endsWith(".webp");

                if (isVideo || isImage) {
                  const rawPath = dirUri.endsWith("/")
                    ? `${dirUri}${file}`
                    : `${dirUri}/${file}`;
                  const fileUri = rawPath.startsWith("file://")
                    ? rawPath
                    : `file://${rawPath}`;

                  found.push({
                    id: file,
                    uri: fileUri,
                    filename: file,
                    isVideo,
                  });
                }
              }
            }
          } catch {
            // Directory might not exist or be accessible; continue to next fallback
          }
        }
      }
    } catch (err) {
      console.warn("Failed scanning WhatsApp statuses:", err);
    } finally {
      setStatuses(found);
      setLoading(false);
    }
  }, [isAndroid]);

  useEffect(() => {
    scanStatuses();
  }, [scanStatuses]);

  const handleSaveToGallery = async (item: WhatsAppStatusItem) => {
    try {
      setSavingId(item.id);
      const perm = await MediaLibrary.requestPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(
          "Permission Required",
          "Storage permission is needed to save statuses to your Photos / Gallery.",
        );
        return;
      }

      let saved = false;
      try {
        const asset = await MediaLibrary.createAssetAsync(item.uri);
        try {
          await MediaLibrary.createAlbumAsync("SnapDrop", asset, false);
        } catch {}
        saved = true;
      } catch {
        try {
          await MediaLibrary.saveToLibraryAsync(item.uri);
          saved = true;
        } catch (saveErr: any) {
          throw new Error(
            saveErr?.message || "Could not save status to gallery.",
          );
        }
      }

      if (saved) {
        await NotificationService.notifyDownloadComplete(
          item.filename,
          item.uri,
        );
        Alert.alert(
          "Saved! 🎉",
          "Status has been saved to your Photos / Gallery in the SnapDrop album.",
        );
      }
    } catch (err: any) {
      Alert.alert("Save Failed", err?.message || "Could not save status file.");
    } finally {
      setSavingId(null);
    }
  };

  const handleShare = async (item: WhatsAppStatusItem) => {
    try {
      const isAvailable = await Sharing.isAvailableAsync();
      if (!isAvailable) {
        Alert.alert("Error", "Sharing is not supported on this device.");
        return;
      }
      await Sharing.shareAsync(item.uri, {
        mimeType: item.isVideo ? "video/mp4" : "image/jpeg",
        dialogTitle: `Share ${item.filename}`,
      });
    } catch (err: any) {
      Alert.alert("Share Failed", err?.message || "Could not share file.");
    }
  };

  const filteredStatuses = statuses.filter((item) => {
    if (filter === "video") return item.isVideo;
    if (filter === "image") return !item.isVideo;
    return true;
  });

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <StatusBar barStyle="light-content" backgroundColor={Colors.background} />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={handleBack}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Ionicons name="arrow-back" size={24} color={Colors.text} />
        </TouchableOpacity>

        <View style={styles.titleContainer}>
          <View style={styles.whatsappIconBadge}>
            <Ionicons name="logo-whatsapp" size={18} color="#FFFFFF" />
          </View>
          <Text style={styles.headerTitle}>Status Saver</Text>
        </View>

        <TouchableOpacity
          style={styles.refreshButton}
          onPress={scanStatuses}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator size="small" color={Colors.primary} />
          ) : (
            <Ionicons name="refresh" size={22} color={Colors.primary} />
          )}
        </TouchableOpacity>
      </View>

      {/* Filter Tabs (Shown when android & has statuses) */}
      {isAndroid && (
        <View style={styles.tabsContainer}>
          {(["all", "video", "image"] as FilterType[]).map((tab) => {
            const isActive = filter === tab;
            const label =
              tab === "all"
                ? `All (${statuses.length})`
                : tab === "video"
                  ? `Videos (${statuses.filter((s) => s.isVideo).length})`
                  : `Photos (${statuses.filter((s) => !s.isVideo).length})`;

            return (
              <TouchableOpacity
                key={tab}
                style={[styles.tabButton, isActive && styles.tabButtonActive]}
                onPress={() => setFilter(tab)}
              >
                <Text
                  style={[styles.tabText, isActive && styles.tabTextActive]}
                >
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {/* Main Content Area */}
      {loading ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={Colors.primary} />
          <Text style={styles.loadingText}>Scanning WhatsApp statuses...</Text>
        </View>
      ) : !isAndroid ? (
        /* iOS / Non-Android Notice */
        <ScrollView
          contentContainerStyle={styles.emptyContainer}
          showsVerticalScrollIndicator={false}
        >
          <View
            style={[
              styles.emptyIconCircle,
              { backgroundColor: "rgba(100, 116, 139, 0.15)" },
            ]}
          >
            <Ionicons
              name="logo-apple"
              size={48}
              color={Colors.textSecondary}
            />
          </View>
          <Text style={styles.emptyTitle}>Android Only Feature</Text>
          <Text style={styles.emptySubtitle}>
            WhatsApp Status Saver is only available on Android. iOS application
            sandboxing prevents third-party apps from accessing WhatsApp
            temporary status files.
          </Text>

          <TouchableOpacity
            style={[
              styles.scanButton,
              {
                backgroundColor: Colors.backgroundElevated,
                borderWidth: 1,
                borderColor: Colors.border,
              },
            ]}
            onPress={handleBack}
          >
            <Ionicons name="arrow-back" size={20} color={Colors.text} />
            <Text style={[styles.scanButtonText, { color: Colors.text }]}>
              Back to Downloads
            </Text>
          </TouchableOpacity>
        </ScrollView>
      ) : hasPermission === false ? (
        /* Android Permission Denied State */
        <ScrollView
          contentContainerStyle={styles.emptyContainer}
          showsVerticalScrollIndicator={false}
        >
          <View
            style={[
              styles.emptyIconCircle,
              { backgroundColor: "rgba(234, 179, 8, 0.15)" },
            ]}
          >
            <Ionicons
              name="folder-open-outline"
              size={48}
              color={Colors.primary}
            />
          </View>
          <Text style={styles.emptyTitle}>Storage Permission Required</Text>
          <Text style={styles.emptySubtitle}>
            SnapDrop requires storage permission to scan and display WhatsApp
            statuses saved on your device.
          </Text>

          <TouchableOpacity
            style={styles.scanButton}
            onPress={handleRequestPermission}
          >
            <Ionicons
              name="shield-checkmark"
              size={20}
              color={Colors.primaryText}
            />
            <Text style={styles.scanButtonText}>Grant Storage Permission</Text>
          </TouchableOpacity>
        </ScrollView>
      ) : filteredStatuses.length === 0 ? (
        /* Empty status folder state */
        <ScrollView
          contentContainerStyle={styles.emptyContainer}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.emptyIconCircle}>
            <Ionicons name="logo-whatsapp" size={48} color="#25D366" />
          </View>
          <Text style={styles.emptyTitle}>No Recent Statuses Found</Text>
          <Text style={styles.emptySubtitle}>
            WhatsApp saves statuses temporarily after you view them in WhatsApp.
          </Text>

          <View style={styles.guideBox}>
            <Text style={styles.guideStep}>1. Open WhatsApp</Text>
            <Text style={styles.guideStep}>
              2. View status updates of your contacts
            </Text>
            <Text style={styles.guideStep}>
              3. Return here and tap "Scan Again"
            </Text>
          </View>

          <View style={styles.emptyActionRow}>
            <TouchableOpacity
              style={styles.openWhatsAppButton}
              onPress={handleOpenWhatsApp}
            >
              <Ionicons name="logo-whatsapp" size={20} color="#FFFFFF" />
              <Text style={styles.openWhatsAppButtonText}>Open WhatsApp</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.scanButton} onPress={scanStatuses}>
              <Ionicons name="refresh" size={20} color={Colors.primaryText} />
              <Text style={styles.scanButtonText}>Scan Again</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      ) : (
        /* Status Media Grid */
        <ScrollView
          contentContainerStyle={styles.gridContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.gridRow}>
            {filteredStatuses.map((item) => (
              <View key={item.id} style={styles.card}>
                <TouchableOpacity
                  style={styles.cardMediaContainer}
                  onPress={() => {
                    setPreviewItem(item);
                  }}
                  activeOpacity={0.8}
                >
                  <Image source={{ uri: item.uri }} style={styles.cardImage} />

                  {item.isVideo && (
                    <View style={styles.videoBadge}>
                      <Ionicons name="play" size={16} color="#FFFFFF" />
                      <Text style={styles.videoBadgeText}>Video</Text>
                    </View>
                  )}

                  <LinearGradient
                    colors={["transparent", "rgba(0,0,0,0.7)"]}
                    style={styles.gradientOverlay}
                  />
                </TouchableOpacity>

                {/* Card Action Buttons */}
                <View style={styles.cardFooter}>
                  <TouchableOpacity
                    style={styles.actionBtn}
                    onPress={() => handleSaveToGallery(item)}
                    disabled={savingId === item.id}
                  >
                    {savingId === item.id ? (
                      <ActivityIndicator size="small" color={Colors.primary} />
                    ) : (
                      <>
                        <Ionicons
                          name="download-outline"
                          size={18}
                          color={Colors.primary}
                        />
                        <Text style={styles.actionBtnText}>Save</Text>
                      </>
                    )}
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.actionBtnIcon}
                    onPress={() => handleShare(item)}
                  >
                    <Ionicons
                      name="share-social-outline"
                      size={18}
                      color={Colors.textSecondary}
                    />
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </View>
        </ScrollView>
      )}

      {/* Media Player Modal Preview */}
      {previewItem && (
        <MediaPlayerModal
          item={{
            id: previewItem.id,
            title: previewItem.filename,
            fileUri: previewItem.uri,
            fileSize: previewItem.size
              ? `${Math.round(previewItem.size / 1024)} KB`
              : "Status",
            quality: "HD",
            platform: "whatsapp",
            mediaType: previewItem.isVideo ? "video" : "image",
            createdAt: Date.now(),
          }}
          onClose={() => {
            setPreviewItem(null);
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: HORIZONTAL_PADDING,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: Colors.divider,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.backgroundElevated,
    alignItems: "center",
    justifyContent: "center",
  },
  titleContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  whatsappIconBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#25D366",
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: Colors.text,
  },
  refreshButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.backgroundElevated,
    alignItems: "center",
    justifyContent: "center",
  },
  tabsContainer: {
    flexDirection: "row",
    paddingHorizontal: HORIZONTAL_PADDING,
    paddingVertical: 12,
    gap: 8,
  },
  tabButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: Colors.backgroundElevated,
  },
  tabButtonActive: {
    backgroundColor: Colors.primary,
  },
  tabText: {
    fontSize: 13,
    fontWeight: "600",
    color: Colors.textSecondary,
  },
  tabTextActive: {
    color: Colors.primaryText,
  },
  centerContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  loadingText: {
    fontSize: 14,
    color: Colors.textSecondary,
  },
  emptyContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
    paddingTop: 50,
  },
  emptyIconCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: "rgba(37, 211, 102, 0.12)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 20,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: Colors.text,
    marginBottom: 8,
    textAlign: "center",
  },
  emptySubtitle: {
    fontSize: 14,
    color: Colors.textSecondary,
    textAlign: "center",
    marginBottom: 24,
    lineHeight: 20,
  },
  guideBox: {
    backgroundColor: Colors.backgroundElevated,
    borderRadius: 12,
    padding: 16,
    width: "100%",
    marginBottom: 24,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  guideStep: {
    fontSize: 14,
    color: Colors.text,
    marginVertical: 4,
    fontWeight: "500",
  },
  emptyActionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  openWhatsAppButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#25D366",
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 24,
  },
  openWhatsAppButtonText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  scanButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: Colors.primary,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 24,
  },
  scanButtonText: {
    fontSize: 14,
    fontWeight: "700",
    color: Colors.primaryText,
  },
  gridContent: {
    paddingHorizontal: HORIZONTAL_PADDING,
    paddingBottom: 100,
  },
  gridRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },
  card: {
    width: CARD_WIDTH,
    backgroundColor: Colors.backgroundCard,
    borderRadius: 14,
    overflow: "hidden",
    marginBottom: COLUMN_GAP,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  cardMediaContainer: {
    width: "100%",
    height: 180,
    backgroundColor: Colors.backgroundElevated,
    position: "relative",
  },
  cardImage: {
    width: "100%",
    height: "100%",
    resizeMode: "cover",
  },
  videoBadge: {
    position: "absolute",
    top: 8,
    left: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(0,0,0,0.65)",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  videoBadgeText: {
    fontSize: 11,
    fontWeight: "600",
    color: "#FFFFFF",
  },
  gradientOverlay: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 40,
  },
  cardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: Colors.divider,
  },
  actionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: Colors.primaryMuted,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
  },
  actionBtnText: {
    fontSize: 12,
    fontWeight: "700",
    color: Colors.primary,
  },
  actionBtnIcon: {
    padding: 6,
  },
});
