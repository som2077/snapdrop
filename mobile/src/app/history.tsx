import React, {
  useState,
  useCallback,
  useMemo,
  useRef,
  useEffect,
} from "react";
import {
  View,
  Text,
  ScrollView,
  Image,
  TouchableOpacity,
  StyleSheet,
  Alert,
  TextInput,
  StatusBar,
  Platform,
  Dimensions,
  Modal,
  Animated,
  PanResponder,
  Easing,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import * as Sharing from "expo-sharing";
import * as FileSystem from "expo-file-system/legacy";
import * as MediaLibrary from "expo-media-library/legacy";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { StorageService, DownloadItem } from "../services/storage";
import { MediaPlayerModal } from "../components/MediaPlayerModal";
import { VinylThumbnail } from "../components/VinylThumbnail";
import { BannerAdComponent } from "../components/BannerAdComponent";
import { AppBottomSheet } from "../components/AppBottomSheet";
import { Colors } from "../theme/colors";

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get("window");
const HORIZONTAL_PADDING = 12;

type FilterType = "all" | "audio" | "video" | "image";

interface CategoryTab {
  id: FilterType;
  label: string;
}

const CATEGORY_TABS: CategoryTab[] = [
  { id: "all", label: "All" },
  { id: "audio", label: "Music" },
  { id: "video", label: "Videos" },
  { id: "image", label: "Photos" },
];

export interface HistoryContentProps {
  embedded?: boolean;
  isActive?: boolean;
  onGoToDownload?: () => void;
}

export function HistoryContent({
  embedded = false,
  isActive = true,
  onGoToDownload,
}: HistoryContentProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [history, setHistory] = useState<DownloadItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState<FilterType>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedItem, setSelectedItem] = useState<DownloadItem | null>(null);
  const [actionMenuItem, setActionMenuItem] = useState<DownloadItem | null>(
    null,
  );
  const [missingFileIds, setMissingFileIds] = useState<Set<string>>(new Set());

  const closeActionMenu = (callback?: () => void) => {
    setActionMenuItem(null);
    if (callback) callback();
  };

  const loadHistory = async () => {
    setLoading(true);
    let items = await StorageService.getHistory();

    // Purge any legacy sample items so library is completely clean & empty by default
    if (items.some((x) => x.id.startsWith("sample_"))) {
      items = items.filter((x) => !x.id.startsWith("sample_"));
      for (const sampleId of ["sample_rick_astley", "sample_music_track"]) {
        await StorageService.removeHistoryItem(sampleId).catch(() => {});
      }
    }

    setHistory(items);
    setLoading(false);

    // Asynchronously audit file presence on disk without slowing down list render
    const missing = new Set<string>();
    for (const it of items) {
      if (it.fileUri) {
        try {
          const info = await FileSystem.getInfoAsync(it.fileUri);
          if (!info.exists) {
            missing.add(it.id);
          }
        } catch {
          missing.add(it.id);
        }
      }
    }
    setMissingFileIds(missing);
  };

  useFocusEffect(
    useCallback(() => {
      loadHistory();
    }, []),
  );

  useEffect(() => {
    if (isActive) {
      loadHistory();
    }
  }, [isActive]);

  const activeDataset = history;

  const filteredItems = useMemo(() => {
    return activeDataset.filter((item) => {
      if (searchQuery.trim() && !item.title.toLowerCase().includes(searchQuery.trim().toLowerCase())) return false;
      if (filterType !== "all") {
        if (filterType === "audio" && item.mediaType !== "audio") return false;
        if (filterType === "video" && item.mediaType !== "video") return false;
        if (filterType === "image" && item.mediaType !== "image") return false;
      }
      return true;
    });
  }, [activeDataset, filterType, searchQuery]);

  const handleCardPress = async (item: DownloadItem) => {
    if (item.fileUri) {
      const info = await FileSystem.getInfoAsync(item.fileUri).catch(() => ({
        exists: false,
      }));
      if (!info.exists) {
        setMissingFileIds((prev) => new Set(prev).add(item.id));
        Alert.alert(
          "File Removed from Device ⚠️",
          `"${item.title}" was deleted or moved from your device storage. Would you like to re-download it?`,
          [
            { text: "Cancel", style: "cancel" },
            {
              text: "Re-download",
              onPress: () => {
                router.push({
                  pathname: "/",
                  params: { fetchUrl: item.sourceUrl || item.title },
                });
              },
            },
          ],
        );
        return;
      }
    }

    setSelectedItem(item);
  };

  const handleShare = async (item: DownloadItem) => {
    setActionMenuItem(null);
    try {
      const isAvailable = await Sharing.isAvailableAsync();
      if (isAvailable && item.fileUri) {
        await Sharing.shareAsync(item.fileUri, {
          dialogTitle: `Share ${item.title}`,
        });
      } else {
        Alert.alert(
          "Sharing Unavailable",
          "Native sharing is not supported for this file.",
        );
      }
    } catch (e: any) {
      Alert.alert("Share Error", e.message);
    }
  };

  const handleSaveToGallery = async (item: DownloadItem) => {
    setActionMenuItem(null);
    try {
      const { status } = await MediaLibrary.requestPermissionsAsync();
      if (status === "granted" && item.fileUri) {
        const asset = await MediaLibrary.createAssetAsync(item.fileUri);
        await MediaLibrary.createAlbumAsync("SnapDrop", asset, false);
        Alert.alert("Saved! 📸", "File saved to Gallery (SnapDrop album).");
      } else {
        Alert.alert(
          "Permission Denied",
          "Storage permission is required to save to Gallery.",
        );
      }
    } catch (e: any) {
      Alert.alert("Save Error", e.message || "Could not save file to Gallery.");
    }
  };

  const handleDelete = (item: DownloadItem) => {
    setActionMenuItem(null);
    Alert.alert(
      "Delete File",
      `Are you sure you want to delete "${item.title}" from your device?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              if (item.fileUri) {
                const fileInfo = await FileSystem.getInfoAsync(item.fileUri);
                if (fileInfo.exists) {
                  await FileSystem.deleteAsync(item.fileUri);
                }
              }
              await StorageService.removeHistoryItem(item.id);
              setHistory((prev) => prev.filter((x) => x.id !== item.id));
              if (selectedItem?.id === item.id) {
                setSelectedItem(null);
              }
            } catch (err: any) {
              Alert.alert("Error", err.message || "Could not delete file");
            }
          },
        },
      ],
    );
  };

  const handleClearAll = () => {
    if (history.length === 0) return;
    Alert.alert(
      "Clear All Downloads",
      "Do you want to delete all downloaded files from your device history?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Clear All",
          style: "destructive",
          onPress: async () => {
            for (const item of history) {
              try {
                if (item.fileUri) {
                  const info = await FileSystem.getInfoAsync(item.fileUri);
                  if (info.exists) {
                    await FileSystem.deleteAsync(item.fileUri);
                  }
                }
              } catch (e) {
                // Continue deleting rest
              }
            }
            await StorageService.clearHistory();
            setHistory([]);
          },
        },
      ],
    );
  };

  const renderMediaCard = (item: DownloadItem, height: number) => {
    const isAudio = item.mediaType === "audio";
    const isVideo = item.mediaType === "video";
    const isImage = item.mediaType === "image";

    return (
      <TouchableOpacity
        key={item.id}
        style={styles.mediaCard}
        onPress={() => handleCardPress(item)}
        onLongPress={() => setActionMenuItem(item)}
        activeOpacity={0.88}
      >
        {item.thumbnail ? (
          <Image
            source={{ uri: item.thumbnail }}
            style={styles.cardImage}
            resizeMode="cover"
          />
        ) : isAudio ? (
          <View style={styles.audioPlaceholderBg}>
            <VinylThumbnail uri={item.thumbnail} size={52} isSpinning={false} />
          </View>
        ) : (
          <View style={styles.fallbackPlaceholderBg}>
            <Ionicons
              name={isVideo ? "videocam" : "image"}
              size={36}
              color={Colors.primary}
            />
          </View>
        )}

        <View style={styles.rowContent}>
          <Text style={styles.rowEyebrow}>{item.platform.toUpperCase()} · {isAudio ? "AUDIO" : isVideo ? "VIDEO" : "PHOTO"}</Text>
          <Text style={styles.cardTitle} numberOfLines={2}>
            {item.title}
          </Text>
          <View style={styles.cardFooterRow}>
            <Text style={styles.cardMetaText} numberOfLines={1}>
              {missingFileIds.has(item.id) ? "File removed" : item.fileSize || "Saved"}{item.quality ? ` · ${item.quality}` : ""}
            </Text>

            <TouchableOpacity
              style={styles.cardMenuIcon}
              onPress={() => setActionMenuItem(item)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="ellipsis-horizontal" size={16} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      <StatusBar
        barStyle="light-content"
        translucent={false}
        backgroundColor="#000000"
      />

      {/* Settings-Calibrated Header & Segmented Filter Bar */}
      <View
        style={[styles.header, { paddingTop: Math.max(insets.top, 16) + 10 }]}
      >
        <View style={styles.headerTopRow}>
          <View style={styles.searchBox}>
            <Ionicons name="search" size={17} color="#71767B" />
            <TextInput value={searchQuery} onChangeText={setSearchQuery} placeholder="Search" placeholderTextColor="#71767B" style={styles.searchInput} />
            {!!searchQuery && <TouchableOpacity onPress={() => setSearchQuery("")}><Ionicons name="close-circle" size={17} color="#71767B" /></TouchableOpacity>}
          </View>
        </View>

        <View style={styles.segmentedControl}>
          {CATEGORY_TABS.map((tab) => {
            const isActive = filterType === tab.id;
            return (
              <TouchableOpacity
                key={tab.id}
                onPress={() => setFilterType(tab.id)}
                style={[
                  styles.segmentItem,
                  isActive && styles.segmentItemActive,
                ]}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.segmentText,
                    isActive && styles.segmentTextActive,
                  ]}
                >
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Timeline list or empty state */}
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.timelineContent,
          filteredItems.length === 0 && styles.emptyScrollContent,
        ]}
      >
        {filteredItems.length === 0 ? (
          <View style={styles.emptyContainer}>
            <View style={styles.emptyIconCircle}>
              <Ionicons
                name="albums-outline"
                size={44}
                color={Colors.primary}
              />
            </View>
            <Text style={styles.emptyTitle}>No Downloads Yet</Text>
            <Text style={styles.emptySubtitle}>
              {filterType !== "all"
                ? `No ${CATEGORY_TABS.find((t) => t.id === filterType)?.label.toLowerCase()} found in your library.`
                : "Videos, songs, and photos you download will appear here in your offline library."}
            </Text>
            <TouchableOpacity
              style={styles.emptyCtaButton}
              onPress={() => {
                if (onGoToDownload) {
                  onGoToDownload();
                } else {
                  router.push("/");
                }
              }}
              activeOpacity={0.8}
            >
              <Ionicons
                name="arrow-down-circle"
                size={18}
                color={Colors.primaryText}
              />
              <Text style={styles.emptyCtaText}>Start Downloading</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.timelineList}>
            {filteredItems.map((item) => renderMediaCard(item, 0))}
          </View>
        )}

        {/* Subtle History Banner Ad */}
        <BannerAdComponent />
      </ScrollView>

      {/* In-App Media Player Modal (Audio / Video / Photo) */}
      {selectedItem && (
        <MediaPlayerModal
          item={selectedItem}
          onClose={() => setSelectedItem(null)}
          onDelete={(id) => {
            setHistory((prev) => prev.filter((x) => x.id !== id));
            setSelectedItem(null);
          }}
        />
      )}

      {/* Contextual Action Menu Bottom Sheet (3-dots) */}
      <AppBottomSheet
        visible={!!actionMenuItem}
        onClose={() => closeActionMenu()}
        showHandle
      >
        {/* Media Header Preview */}
        <View style={styles.actionMenuHeader}>
          <View
            style={[
              styles.mediaIconBadge,
              actionMenuItem?.mediaType === "audio"
                ? styles.audioBadge
                : actionMenuItem?.mediaType === "video"
                  ? styles.videoBadge
                  : styles.imageBadge,
            ]}
          >
            <Ionicons
              name={
                actionMenuItem?.mediaType === "audio"
                  ? "musical-note"
                  : actionMenuItem?.mediaType === "video"
                    ? "film-outline"
                    : "image-outline"
              }
              size={22}
              color={
                actionMenuItem?.mediaType === "audio"
                  ? "#FFCC00"
                  : actionMenuItem?.mediaType === "video"
                    ? "#38BDF8"
                    : "#A78BFA"
              }
            />
          </View>

          <View style={styles.headerTextCol}>
            <Text style={styles.actionMenuTitle} numberOfLines={2}>
              {actionMenuItem?.title}
            </Text>
            <View style={styles.metaRow}>
              <Text style={styles.actionMenuSubtitle}>
                {actionMenuItem?.mediaType.toUpperCase()}
              </Text>
              {actionMenuItem?.quality && (
                <>
                  <Text style={styles.metaDot}>•</Text>
                  <Text style={styles.actionMenuSubtitle}>
                    {actionMenuItem?.quality}
                  </Text>
                </>
              )}
            </View>
          </View>
        </View>

        {/* Action Items */}
        {missingFileIds.has(actionMenuItem?.id || "") ? (
          <TouchableOpacity
            style={styles.actionMenuItem}
            onPress={() => {
              const item = actionMenuItem;
              closeActionMenu(() => {
                if (item) {
                  router.push({
                    pathname: "/",
                    params: { fetchUrl: item.sourceUrl || item.title },
                  });
                }
              });
            }}
            activeOpacity={0.7}
          >
            <View
              style={[
                styles.actionIconCircle,
                { backgroundColor: "rgba(234, 179, 8, 0.15)" },
              ]}
            >
              <Ionicons
                name="cloud-download-outline"
                size={20}
                color={Colors.primary}
              />
            </View>
            <Text
              style={[styles.actionMenuItemText, { color: Colors.primary }]}
            >
              Re-download Media
            </Text>
            <Ionicons
              name="chevron-forward"
              size={16}
              color="#475569"
              style={{ marginLeft: "auto" }}
            />
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={styles.actionMenuItem}
            onPress={() => {
              const item = actionMenuItem;
              closeActionMenu(() => {
                if (item) setSelectedItem(item);
              });
            }}
            activeOpacity={0.7}
          >
            <View
              style={[
                styles.actionIconCircle,
                { backgroundColor: "rgba(234, 179, 8, 0.15)" },
              ]}
            >
              <Ionicons
                name="play-circle-outline"
                size={20}
                color={Colors.primary}
              />
            </View>
            <Text style={styles.actionMenuItemText}>Play in App</Text>
            <Ionicons
              name="chevron-forward"
              size={16}
              color="#475569"
              style={{ marginLeft: "auto" }}
            />
          </TouchableOpacity>
        )}

        <TouchableOpacity
          style={styles.actionMenuItem}
          onPress={() => {
            const item = actionMenuItem;
            closeActionMenu(() => {
              if (item) handleShare(item);
            });
          }}
          activeOpacity={0.7}
        >
          <View
            style={[
              styles.actionIconCircle,
              { backgroundColor: "rgba(56, 189, 248, 0.15)" },
            ]}
          >
            <Ionicons name="share-social-outline" size={20} color="#38BDF8" />
          </View>
          <Text style={styles.actionMenuItemText}>Share File</Text>
          <Ionicons
            name="chevron-forward"
            size={16}
            color="#475569"
            style={{ marginLeft: "auto" }}
          />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.actionMenuItem}
          onPress={() => {
            const item = actionMenuItem;
            closeActionMenu(() => {
              if (item) handleSaveToGallery(item);
            });
          }}
          activeOpacity={0.7}
        >
          <View
            style={[
              styles.actionIconCircle,
              { backgroundColor: "rgba(16, 185, 129, 0.15)" },
            ]}
          >
            <Ionicons name="save-outline" size={20} color="#10B981" />
          </View>
          <Text style={styles.actionMenuItemText}>Export to Gallery</Text>
          <Ionicons
            name="chevron-forward"
            size={16}
            color="#475569"
            style={{ marginLeft: "auto" }}
          />
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.actionMenuItem, styles.actionMenuItemDestructive]}
          onPress={() => {
            const item = actionMenuItem;
            closeActionMenu(() => {
              if (item) handleDelete(item);
            });
          }}
          activeOpacity={0.7}
        >
          <View
            style={[
              styles.actionIconCircle,
              { backgroundColor: "rgba(239, 68, 68, 0.15)" },
            ]}
          >
            <Ionicons name="trash-outline" size={20} color={Colors.danger} />
          </View>
          <Text style={[styles.actionMenuItemText, { color: Colors.danger }]}>
            Delete from Device
          </Text>
          <Ionicons
            name="chevron-forward"
            size={16}
            color="#7F1D1D"
            style={{ marginLeft: "auto" }}
          />
        </TouchableOpacity>
      </AppBottomSheet>
    </View>
  );
}

export default function HistoryScreen() {
  const router = useRouter();

  useEffect(() => {
    router.replace({ pathname: "/", params: { tab: "1" } });
  }, [router]);

  return <HistoryContent embedded={false} isActive={true} />;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },

  // ------------------------------------
  // Top Header (Settings-Calibrated & Segmented Control)
  // ------------------------------------
  header: {
    backgroundColor: Colors.background,
    paddingHorizontal: 16,
    paddingBottom: 0,
  },
  headerTopRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 74,
  },
  searchBox: {
    flex: 1,
    minHeight: 42,
    borderRadius: 999,
    backgroundColor: "#16181C",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    gap: 9,
    marginBottom: 0,
  },
  searchInput: { flex: 1, color: "#FFFFFF", fontSize: 14, paddingVertical: 7 },
  segmentedControl: {
    flexDirection: "row",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#2F3336",
  },
  segmentItem: {
    flex: 1,
    paddingVertical: 11,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 0,
    borderBottomWidth: 3,
    borderBottomColor: "transparent",
  },
  segmentItemActive: {
    borderBottomColor: "#1D9BF0",
  },
  segmentText: {
    fontSize: 14,
    fontWeight: "500",
    color: "#71767B",
  },
  segmentTextActive: {
    fontSize: 14,
    fontWeight: "700",
    color: "#FFFFFF",
  },

  // ------------------------------------
  // Masonry Layout
  // ------------------------------------
  timelineContent: {
    paddingBottom: 90,
    paddingTop: 0,
  },
  emptyScrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
    minHeight: 460,
  },
  timelineList: { width: "100%" },

  // ------------------------------------
  // Media Card (2342.png)
  // ------------------------------------
  mediaCard: {
    width: "100%",
    minHeight: 104,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#2F3336",
    backgroundColor: "#000000",
  },
  cardImage: {
    width: 72,
    height: 72,
    borderRadius: 12,
    backgroundColor: "#16181C",
  },
  audioPlaceholderBg: {
    width: 72,
    height: 72,
    borderRadius: 12,
    backgroundColor: "#16181C",
    justifyContent: "center",
    alignItems: "center",
  },
  fallbackPlaceholderBg: {
    width: 72,
    height: 72,
    borderRadius: 12,
    backgroundColor: "#16181C",
    justifyContent: "center",
    alignItems: "center",
  },
  rowContent: { flex: 1, marginLeft: 13, minWidth: 0 },
  rowEyebrow: { color: "#71767B", fontSize: 10, fontWeight: "700", letterSpacing: 0.5, marginBottom: 4 },

  // Top Badge
  cardTopBadgeRow: {
    position: "absolute",
    top: 10,
    left: 10,
    right: 10,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    zIndex: 2,
  },
  cardTypeBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(0, 0, 0, 0.65)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
  },
  cardTypeBadgeText: {
    color: "#FFFFFF",
    fontSize: 10.5,
    fontWeight: "600",
  },
  qualityPill: {
    backgroundColor: "rgba(0, 0, 0, 0.65)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
  },
  qualityPillText: {
    color: Colors.primary,
    fontSize: 10,
    fontWeight: "700",
  },
  fileMissingBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(239, 68, 68, 0.25)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(239, 68, 68, 0.5)",
  },
  fileMissingBadgeText: {
    color: "#F87171",
    fontSize: 10,
    fontWeight: "700",
  },

  // Center Play Circle
  cardPlayCenter: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 40,
    justifyContent: "center",
    alignItems: "center",
    zIndex: 2,
  },
  cardPlayCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(0, 0, 0, 0.45)",
    borderWidth: 1.5,
    borderColor: "rgba(255, 255, 255, 0.4)",
    justifyContent: "center",
    alignItems: "center",
  },

  // Bottom Gradient & Metadata
  cardBottomGradient: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 12,
    paddingBottom: 10,
    paddingTop: 36,
    zIndex: 3,
  },
  cardTitle: {
    color: "#E7E9EA",
    fontSize: 14,
    fontWeight: "600",
    lineHeight: 19,
  },
  cardFooterRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 3,
  },
  cardMetaText: {
    color: "#71767B",
    fontSize: 12,
    fontWeight: "500",
    flex: 1,
  },
  cardMenuIcon: {
    padding: 3,
  },

  // ------------------------------------
  // Empty State (Settings-Calibrated Typography)
  // ------------------------------------
  emptyContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 56,
    paddingHorizontal: 32,
    width: SCREEN_WIDTH - HORIZONTAL_PADDING * 2,
  },
  emptyIconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: Colors.primaryMuted,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 20,
    borderWidth: 1,
    borderColor: Colors.primaryGlow,
  },
  emptyTitle: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "600",
    marginBottom: 8,
    textAlign: "center",
    letterSpacing: -0.1,
  },
  emptySubtitle: {
    color: "#8E8E93",
    fontSize: 13,
    textAlign: "center",
    marginBottom: 24,
    lineHeight: 19,
  },
  emptyCtaButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: Colors.primary,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 24,
  },
  emptyCtaText: {
    color: "#000000",
    fontSize: 14,
    fontWeight: "700",
  },

  // ------------------------------------
  // Action Menu Bottom Sheet (Settings-Calibrated Typography)
  // ------------------------------------
  actionMenuHeader: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.06)",
    paddingBottom: 14,
    marginBottom: 8,
    gap: 12,
  },
  mediaIconBadge: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  audioBadge: {
    backgroundColor: "rgba(255, 204, 0, 0.15)",
  },
  videoBadge: {
    backgroundColor: "rgba(56, 189, 248, 0.15)",
  },
  imageBadge: {
    backgroundColor: "rgba(167, 139, 250, 0.15)",
  },
  headerTextCol: {
    flex: 1,
  },
  actionMenuTitle: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "600",
    letterSpacing: -0.1,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 3,
  },
  actionMenuSubtitle: {
    color: "#8E8E93",
    fontSize: 12,
    fontWeight: "500",
  },
  metaDot: {
    color: "#555558",
    marginHorizontal: 5,
    fontSize: 12,
  },
  actionMenuItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 11,
    paddingHorizontal: 8,
    borderRadius: 12,
    gap: 12,
  },
  actionIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  actionMenuItemDestructive: {
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.06)",
    marginTop: 4,
    paddingTop: 12,
  },
  actionMenuItemText: {
    color: "#FFFFFF",
    fontSize: 14.5,
    fontWeight: "500",
    letterSpacing: -0.1,
  },
});
