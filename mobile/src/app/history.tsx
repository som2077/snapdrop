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
import { Colors } from "../theme/colors";

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get("window");
const COLUMN_GAP = 10;
const HORIZONTAL_PADDING = 12;
const COLUMN_WIDTH = (SCREEN_WIDTH - HORIZONTAL_PADDING * 2 - COLUMN_GAP) / 2;

type FilterType = "all" | "audio" | "video" | "image";

interface CategoryTab {
  id: FilterType;
  label: string;
}

const CATEGORY_TABS: CategoryTab[] = [
  { id: "all", label: "#all" },
  { id: "audio", label: "#music" },
  { id: "video", label: "#video" },
  { id: "image", label: "#image" },
];

export default function HistoryScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [history, setHistory] = useState<DownloadItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState<FilterType>("all");
  const [selectedItem, setSelectedItem] = useState<DownloadItem | null>(null);
  const [actionMenuItem, setActionMenuItem] = useState<DownloadItem | null>(
    null,
  );
  const [missingFileIds, setMissingFileIds] = useState<Set<string>>(new Set());

  // Industry Standard BottomSheet Animation & Gesture Handling
  const menuPanY = useRef(new Animated.Value(SCREEN_HEIGHT)).current;

  useEffect(() => {
    if (actionMenuItem) {
      menuPanY.setValue(SCREEN_HEIGHT);
      Animated.spring(menuPanY, {
        toValue: 0,
        friction: 8,
        tension: 65,
        useNativeDriver: true,
      }).start();
    }
  }, [actionMenuItem]);

  const closeActionMenu = (callback?: () => void) => {
    Animated.timing(menuPanY, {
      toValue: SCREEN_HEIGHT,
      duration: 200,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(() => {
      setActionMenuItem(null);
      if (callback) callback();
    });
  };

  const menuPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gestureState) => {
        return Math.abs(gestureState.dy) > 5;
      },
      onPanResponderMove: (_, gestureState) => {
        if (gestureState.dy > 0) {
          menuPanY.setValue(gestureState.dy);
        } else {
          menuPanY.setValue(gestureState.dy * 0.15);
        }
      },
      onPanResponderRelease: (_, gestureState) => {
        if (gestureState.dy > 90 || gestureState.vy > 0.5) {
          closeActionMenu();
        } else {
          Animated.spring(menuPanY, {
            toValue: 0,
            friction: 8,
            tension: 65,
            useNativeDriver: true,
          }).start();
        }
      },
    }),
  ).current;

  const loadHistory = async () => {
    setLoading(true);
    let items = await StorageService.getHistory();
    if (items.length === 0) {
      const sampleVideo: DownloadItem = {
        id: "sample_rick_astley",
        title: "Rick Astley - Never Gonna Give You Up (Official Music Video)",
        thumbnail: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
        platform: "youtube",
        quality: "1080p",
        fileUri: "",
        mediaType: "video",
        fileSize: "24.5 MB",
        createdAt: Date.now() - 3600000,
        sourceUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      };
      const sampleAudio: DownloadItem = {
        id: "sample_music_track",
        title: "Classical Piano Masterpiece (320Kbps HD)",
        thumbnail:
          "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=600",
        platform: "snapdrop",
        quality: "320K",
        fileUri: "",
        mediaType: "audio",
        fileSize: "8.4 MB",
        createdAt: Date.now() - 7200000,
      };
      await StorageService.addHistoryItem(sampleAudio);
      await StorageService.addHistoryItem(sampleVideo);
      items = [sampleVideo, sampleAudio];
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

  const activeDataset = history;

  const filteredItems = useMemo(() => {
    return activeDataset.filter((item) => {
      // Filter by category tab
      if (filterType !== "all") {
        if (filterType === "audio" && item.mediaType !== "audio") return false;
        if (filterType === "video" && item.mediaType !== "video") return false;
        if (filterType === "image" && item.mediaType !== "image") return false;
      }
      return true;
    });
  }, [activeDataset, filterType]);

  // Distribute items into left and right columns for the 2342.png masonry aesthetic
  const { leftCol, rightCol } = useMemo(() => {
    const left: { item: DownloadItem; height: number }[] = [];
    const right: { item: DownloadItem; height: number }[] = [];
    let leftAccumulated = 0;
    let rightAccumulated = 0;

    filteredItems.forEach((item, index) => {
      // Height calculation for the staggered Pinterest/Masonry effect:
      // Index 1 (top right) is tall portrait (310px) matching 2342.png!
      let h = 210;
      if (item.mediaType === "audio") {
        h = 195;
      } else if (item.mediaType === "video") {
        h = index % 3 === 1 ? 310 : 220;
      } else {
        h = index % 2 === 0 ? 180 : 250;
      }

      if (leftAccumulated <= rightAccumulated) {
        left.push({ item, height: h });
        leftAccumulated += h + COLUMN_GAP;
      } else {
        right.push({ item, height: h });
        rightAccumulated += h + COLUMN_GAP;
      }
    });

    return { leftCol: left, rightCol: right };
  }, [filteredItems]);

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
        style={[styles.mediaCard, { height }]}
        onPress={() => handleCardPress(item)}
        onLongPress={() => setActionMenuItem(item)}
        activeOpacity={0.88}
      >
        {/* Card Background / Thumbnail */}
        {item.thumbnail ? (
          <Image
            source={{ uri: item.thumbnail }}
            style={styles.cardImage}
            resizeMode="cover"
          />
        ) : isAudio ? (
          <View style={styles.audioPlaceholderBg}>
            <VinylThumbnail uri={item.thumbnail} size={84} isSpinning={false} />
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

        {/* Top Floating Badge (#music, #video, #image) */}
        <View style={styles.cardTopBadgeRow}>
          <View style={styles.cardTypeBadge}>
            <Ionicons
              name={
                isAudio ? "musical-notes" : isVideo ? "play-circle" : "image"
              }
              size={12}
              color="#FFFFFF"
              style={{ marginRight: 4 }}
            />
            <Text style={styles.cardTypeBadgeText}>
              {isAudio ? "#music" : isVideo ? "#video" : "#image"}
            </Text>
          </View>

          {missingFileIds.has(item.id) ? (
            <View style={styles.fileMissingBadge}>
              <Ionicons
                name="alert-circle"
                size={11}
                color="#EF4444"
                style={{ marginRight: 3 }}
              />
              <Text style={styles.fileMissingBadgeText}>Removed</Text>
            </View>
          ) : item.quality ? (
            <View style={styles.qualityPill}>
              <Text style={styles.qualityPillText}>{item.quality}</Text>
            </View>
          ) : null}
        </View>

        {/* Center Action Icon */}
        {missingFileIds.has(item.id) ? (
          <View style={styles.cardPlayCenter}>
            <View
              style={[
                styles.cardPlayCircle,
                { backgroundColor: "rgba(239, 68, 68, 0.75)" },
              ]}
            >
              <Ionicons
                name="cloud-download-outline"
                size={18}
                color="#FFFFFF"
              />
            </View>
          </View>
        ) : !isImage ? (
          <View style={styles.cardPlayCenter}>
            <View style={styles.cardPlayCircle}>
              <Ionicons
                name={isAudio ? "musical-note" : "play"}
                size={18}
                color="#FFFFFF"
                style={isVideo ? { marginLeft: 2 } : {}}
              />
            </View>
          </View>
        ) : null}

        {/* Gradient Overlay for Title & Metadata at Bottom */}
        <LinearGradient
          colors={["transparent", "rgba(0,0,0,0.45)", "rgba(0,0,0,0.92)"]}
          locations={[0, 0.4, 1]}
          style={styles.cardBottomGradient}
        >
          <Text style={styles.cardTitle} numberOfLines={2}>
            {item.title}
          </Text>

          <View style={styles.cardFooterRow}>
            <Text style={styles.cardMetaText} numberOfLines={1}>
              {item.fileSize || item.platform.toUpperCase()}
            </Text>

            <TouchableOpacity
              style={styles.cardMenuIcon}
              onPress={() => setActionMenuItem(item)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="ellipsis-horizontal" size={16} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </LinearGradient>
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

      {/* Top Header matching homescreen_images/2342.png */}
      <View style={styles.header}>
        {/* Horizontal Category Tabs (#all, #music, #video, #image) */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabsContainer}
        >
          {CATEGORY_TABS.map((tab) => {
            const isActive = filterType === tab.id;
            return (
              <TouchableOpacity
                key={tab.id}
                onPress={() => setFilterType(tab.id)}
                style={styles.tabItem}
                activeOpacity={0.7}
              >
                <Text
                  style={[
                    styles.tabItemText,
                    isActive && styles.tabItemTextActive,
                  ]}
                >
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Right Trash / Action Button */}
        {history.length > 0 && (
          <TouchableOpacity
            style={styles.headerRightAction}
            onPress={handleClearAll}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="trash-outline" size={20} color="#FFFFFF" />
          </TouchableOpacity>
        )}
      </View>

      {/* Masonry / Asymmetrical Staggered 2-Column Grid or Screenshot 2 Empty State */}
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.masonryScrollContent,
          filteredItems.length === 0 && styles.emptyScrollContent,
        ]}
      >
        {filteredItems.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Image
              source={require("../../assets/images/empty_folder.png")}
              style={styles.emptyIllustration}
              resizeMode="contain"
            />
            <Text style={styles.emptyTitle}>There are no items here!</Text>
            <Text style={styles.emptySubtitle}>
              {filterType !== "all"
                ? `No items found under ${CATEGORY_TABS.find((t) => t.id === filterType)?.label || filterType}`
                : "Start adding your documents"}
            </Text>
          </View>
        ) : (
          <View style={styles.columnsRow}>
            {/* Left Column */}
            <View style={styles.column}>
              {leftCol.map(({ item, height }) => renderMediaCard(item, height))}
            </View>

            {/* Right Column */}
            <View style={styles.column}>
              {rightCol.map(({ item, height }) =>
                renderMediaCard(item, height),
              )}
            </View>
          </View>
        )}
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
      <Modal
        visible={!!actionMenuItem}
        animationType="none"
        transparent
        statusBarTranslucent
        onRequestClose={() => closeActionMenu()}
      >
        <View style={styles.modalRoot}>
          <Animated.View
            style={[
              styles.menuBackdrop,
              {
                opacity: menuPanY.interpolate({
                  inputRange: [0, SCREEN_HEIGHT * 0.4],
                  outputRange: [1, 0],
                  extrapolate: "clamp",
                }),
              },
            ]}
          >
            <TouchableOpacity
              style={styles.menuBackdropDismiss}
              activeOpacity={1}
              onPress={() => closeActionMenu()}
            />
          </Animated.View>

          <Animated.View
            style={[
              styles.actionMenuCard,
              {
                transform: [{ translateY: menuPanY }],
                paddingBottom: Math.max(insets.bottom, 20),
              },
            ]}
          >
            {/* Grab Handle */}
            <View
              style={styles.sheetHandleContainer}
              {...menuPanResponder.panHandlers}
            >
              <View style={styles.sheetHandle} />
            </View>

            {/* Media Header Preview */}
            <View
              style={styles.actionMenuHeader}
              {...menuPanResponder.panHandlers}
            >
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
                <Ionicons
                  name="share-social-outline"
                  size={20}
                  color="#38BDF8"
                />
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
                <Ionicons
                  name="trash-outline"
                  size={20}
                  color={Colors.danger}
                />
              </View>
              <Text
                style={[styles.actionMenuItemText, { color: Colors.danger }]}
              >
                Delete from Device
              </Text>
              <Ionicons
                name="chevron-forward"
                size={16}
                color="#7F1D1D"
                style={{ marginLeft: "auto" }}
              />
            </TouchableOpacity>
          </Animated.View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#0C0E12",
    paddingTop: Platform.OS === "ios" ? 44 : StatusBar.currentHeight || 12,
  },

  // ------------------------------------
  // Top Header (homescreen_images/2342.png)
  // ------------------------------------
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: "#0C0E12",
  },
  tabsContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    paddingRight: 12,
  },
  tabItem: {
    paddingVertical: 6,
    paddingHorizontal: 2,
  },
  tabItemText: {
    color: "rgba(255, 255, 255, 0.55)",
    fontSize: 16,
    fontWeight: "600",
  },
  tabItemTextActive: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 16,
  },
  headerRightAction: {
    padding: 6,
    marginLeft: 6,
  },

  // ------------------------------------
  // Masonry Layout
  // ------------------------------------
  masonryScrollContent: {
    paddingHorizontal: HORIZONTAL_PADDING,
    paddingBottom: 90,
    paddingTop: 4,
  },
  emptyScrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
    minHeight: 460,
  },
  columnsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  column: {
    width: COLUMN_WIDTH,
  },

  // ------------------------------------
  // Media Card (2342.png)
  // ------------------------------------
  mediaCard: {
    width: COLUMN_WIDTH,
    borderRadius: 20,
    backgroundColor: "#161A24",
    overflow: "hidden",
    marginBottom: COLUMN_GAP,
    position: "relative",
  },
  cardImage: {
    width: "100%",
    height: "100%",
    position: "absolute",
    top: 0,
    left: 0,
  },
  audioPlaceholderBg: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "#12141C",
    justifyContent: "center",
    alignItems: "center",
  },
  fallbackPlaceholderBg: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "#161B26",
    justifyContent: "center",
    alignItems: "center",
  },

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
    fontSize: 11,
    fontWeight: "700",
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
    fontWeight: "800",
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
    fontWeight: "800",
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
    color: "#FFFFFF",
    fontSize: 12.5,
    fontWeight: "700",
    lineHeight: 17,
    textShadowColor: "rgba(0, 0, 0, 0.75)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  cardFooterRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 4,
  },
  cardMetaText: {
    color: "#94A3B8",
    fontSize: 10.5,
    fontWeight: "600",
    flex: 1,
  },
  cardMenuIcon: {
    padding: 3,
  },

  // ------------------------------------
  // Empty State
  // ------------------------------------
  emptyContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 24,
    paddingHorizontal: 28,
    width: SCREEN_WIDTH - HORIZONTAL_PADDING * 2,
  },
  emptyIllustration: {
    width: 220,
    height: 156,
    marginBottom: 20,
  },
  emptyTitle: {
    color: "#FFFFFF",
    fontSize: 20,
    fontWeight: "700",
    marginBottom: 6,
    textAlign: "center",
    letterSpacing: -0.2,
  },
  emptySubtitle: {
    color: "#94A3B8",
    fontSize: 14,
    textAlign: "center",
    marginBottom: 8,
    lineHeight: 20,
  },

  // ------------------------------------
  // Action Menu Bottom Sheet (Industry Standard)
  // ------------------------------------
  modalRoot: {
    flex: 1,
    justifyContent: "flex-end",
  },
  menuBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0, 0, 0, 0.72)",
  },
  menuBackdropDismiss: {
    flex: 1,
  },
  actionMenuCard: {
    backgroundColor: "#161922",
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 18,
    paddingTop: 8,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
    borderBottomWidth: 0,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.65,
    shadowRadius: 18,
    elevation: 25,
  },
  sheetHandleContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 8,
    paddingBottom: 12,
    width: "100%",
  },
  sheetHandle: {
    width: 40,
    height: 4.5,
    borderRadius: 2.5,
    backgroundColor: "rgba(255, 255, 255, 0.28)",
  },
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
    fontWeight: "700",
    letterSpacing: -0.2,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 3,
  },
  actionMenuSubtitle: {
    color: "#94A3B8",
    fontSize: 12,
    fontWeight: "600",
  },
  metaDot: {
    color: "#64748B",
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
    fontSize: 15,
    fontWeight: "600",
  },
});
