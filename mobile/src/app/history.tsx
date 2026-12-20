import { Design } from "../theme/design";
import React, {
  useState,
  useRef,
  useCallback,
  useMemo,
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
  StatusBar,
  Dimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Sharing from "expo-sharing";
import * as FileSystem from "expo-file-system/legacy";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { StorageService, DownloadItem } from "../services/storage";
import { MediaPlayerModal } from "../components/MediaPlayerModal";
import { VinylThumbnail } from "../components/VinylThumbnail";
import { BannerAdComponent } from "../components/BannerAdComponent";
import { AppBottomSheet } from "../components/AppBottomSheet";
import { NavbarBlurTarget, NavbarGlass } from "../components/NavbarGlass";
import { Colors } from "../theme/colors";
import { SearchBar } from "../components/ui/search-bar";
import { saveMediaToGallery } from "../services/gallery";

const { width: SCREEN_WIDTH } = Dimensions.get("window");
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
  onSelectingChange?: (selecting: boolean) => void;
}

export function HistoryContent({
  embedded = false,
  isActive = true,
  onGoToDownload,
  onSelectingChange,
}: HistoryContentProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const headerBlurTarget = useRef<View>(null);
  const [headerHeight, setHeaderHeight] = useState(150);
  const [history, setHistory] = useState<DownloadItem[]>([]);
  const [filterType, setFilterType] = useState<FilterType>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [selecting, setSelecting] = useState(false);
  useEffect(() => onSelectingChange?.(selecting), [selecting, onSelectingChange]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectedItem, setSelectedItem] = useState<DownloadItem | null>(null);
  const [actionMenuItem, setActionMenuItem] = useState<DownloadItem | null>(
    null,
  );
  const [missingFileIds, setMissingFileIds] = useState<Set<string>>(new Set());

  const closeActionMenu = (callback?: () => void) => {
    setActionMenuItem(null);
    if (callback) callback();
  };

  const loadHistory = useCallback(async () => {
    let items = await StorageService.getHistory();

    // Purge any legacy sample items so library is completely clean & empty by default
    if (items.some((x) => x.id.startsWith("sample_"))) {
      items = items.filter((x) => !x.id.startsWith("sample_"));
      for (const sampleId of ["sample_rick_astley", "sample_music_track"]) {
        await StorageService.removeHistoryItem(sampleId).catch(() => {});
      }
    }

    setHistory(items);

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
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (isActive) void loadHistory();
    }, [isActive, loadHistory]),
  );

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
    const result = await saveMediaToGallery(item.fileUri);
    if (result.gallerySaved) {
      Alert.alert("Saved! 📸", result.albumSaved ? "File saved to Gallery (SnapDrop album)." : "File saved to your device media library.");
    } else {
      Alert.alert("Save Error", result.galleryError || "Could not save file to Gallery.");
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

  const toggleSelected = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const exitSelection = () => {
    setSelecting(false);
    setSelectedIds(new Set());
  };

  const deleteSelected = () => {
    const items = history.filter(item => selectedIds.has(item.id));
    if (!items.length) return;
    Alert.alert("Delete downloads?", `Permanently delete ${items.length} selected file(s) from the app?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: async () => {
        const deleted = new Set<string>();
        for (const item of items) {
          try {
            if (item.fileUri) {
              const info = await FileSystem.getInfoAsync(item.fileUri);
              if (info.exists) await FileSystem.deleteAsync(item.fileUri);
            }
            await StorageService.removeHistoryItem(item.id);
            deleted.add(item.id);
          } catch { /* Keep failed items available for retry. */ }
        }
        setHistory(prev => prev.filter(item => !deleted.has(item.id)));
        exitSelection();
        if (deleted.size !== items.length) Alert.alert("Delete incomplete", "Some files could not be deleted.");
      }},
    ]);
  };

  const renderMediaCard = (item: DownloadItem, height: number) => {
    const isAudio = item.mediaType === "audio";
    const isVideo = item.mediaType === "video";

    return (
      <TouchableOpacity
        key={item.id}
        style={styles.mediaCard}
        onPress={() => selecting ? toggleSelected(item.id) : handleCardPress(item)}
        onLongPress={() => selecting ? toggleSelected(item.id) : setActionMenuItem(item)}
        activeOpacity={0.88}
      >
        {selecting && <View style={[styles.checkCircle, selectedIds.has(item.id) && styles.checkActive]}>
          {selectedIds.has(item.id) && <Ionicons name="checkmark" size={16} color="#000000" />}
        </View>}
        {isAudio ? (
          <View style={styles.audioPlaceholderBg}>
            <VinylThumbnail uri={item.thumbnail} size={64} isSpinning={false} />
          </View>
        ) : item.thumbnail ? (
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
          <Text style={styles.cardTitle} numberOfLines={2}>
            {item.title}
          </Text>
          <View style={styles.cardFooterRow}>
            <Text style={styles.cardMetaText} numberOfLines={1}>
              {missingFileIds.has(item.id) ? "File removed" : item.fileSize || "Saved"}{item.quality ? ` · ${item.quality}` : ""}
            </Text>

            {!selecting && <TouchableOpacity
              style={styles.cardMenuIcon}
              onPress={() => setActionMenuItem(item)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="ellipsis-horizontal" size={20} color="#AAAAAA" />
            </TouchableOpacity>}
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

      {/* The list scrolls underneath the fixed glass header. */}
      <NavbarBlurTarget ref={headerBlurTarget} style={{ flex: 1 }}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.timelineContent,
          { paddingTop: headerHeight },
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
      </NavbarBlurTarget>

      <View onLayout={(event) => setHeaderHeight(event.nativeEvent.layout.height)} style={[styles.header, { paddingTop: embedded ? Math.max(insets.top, 16) + 10 : 14 }]}>
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}>
          <NavbarGlass target={headerBlurTarget} />
        </View>
        <View style={styles.downloadHeader}>
          {selecting ? (
            <>
              <TouchableOpacity accessibilityLabel="Cancel selection" onPress={exitSelection} style={styles.headerIcon}>
                <Ionicons name="close" size={25} color="#FFFFFF" />
              </TouchableOpacity>
              <Text style={styles.downloadHeading}>{selectedIds.size} items</Text>
            </>
          ) : (
            <>
              <Text style={styles.downloadHeading}>Downloads</Text>
              <TouchableOpacity accessibilityLabel="Filter downloads" onPress={() => setFilterOpen(!filterOpen)} style={styles.headerIcon}>
                <Ionicons name="filter-outline" size={23} color={filterType === "all" ? "#FFFFFF" : Colors.primary} />
              </TouchableOpacity>
              <TouchableOpacity accessibilityLabel="Select downloads to delete" onPress={() => { setFilterOpen(false); setSelecting(true); }} style={styles.headerIcon}>
                <Ionicons name="trash-outline" size={23} color="#FFFFFF" />
              </TouchableOpacity>

            </>
          )}
        </View>
        {!selecting && <SearchBar value={searchQuery} onChangeText={setSearchQuery}
          placeholder="Search downloads" variant="filled" showCancel={false} style={{ marginBottom: 10 }} />}
        {selecting && <TouchableOpacity style={styles.selectAllRow} onPress={() => {
          const all = filteredItems.length > 0 && filteredItems.every(item => selectedIds.has(item.id));
          setSelectedIds(all ? new Set() : new Set(filteredItems.map(item => item.id)));
        }}>
          <View style={[styles.checkCircle, filteredItems.length > 0 && filteredItems.every(item => selectedIds.has(item.id)) && styles.checkActive]} />
          <Text style={{ color: "#FFFFFF" }}>Select all</Text>
        </TouchableOpacity>}
        {filterOpen && !selecting && <View style={styles.filterMenu}>
          {([
            ["audio", "Music only", "musical-notes-outline"],
            ["video", "Video only", "play-circle-outline"],
            ["image", "Picture etc.", "image-outline"],
            ["all", "All downloads", "grid-outline"],
          ] as const).map(([id, label, icon]) => (
            <TouchableOpacity key={id} style={styles.filterOption} onPress={() => { setFilterType(id); setFilterOpen(false); }}>
              <Ionicons name={icon} size={22} color={filterType === id ? Colors.primary : "#FFFFFF"} />
              <Text style={{ color: "#FFFFFF", fontSize: 15 }}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>}
      </View>
      {filterOpen && <TouchableOpacity accessibilityLabel="Close filter menu" style={styles.menuDismiss} activeOpacity={1} onPress={() => setFilterOpen(false)} />}

      {selecting && <TouchableOpacity disabled={!selectedIds.size} onPress={deleteSelected}
        style={[styles.bulkDelete, embedded && { marginBottom: insets.bottom + 12 }, !selectedIds.size && { opacity: 0.45 }]}>
        <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>Delete</Text>
      </TouchableOpacity>}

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
  downloadHeader: { flexDirection: "row", alignItems: "center", minHeight: 52 },
  downloadHeading: { color: "#FFFFFF", fontSize: Design.type.screen, fontWeight: "700", flex: 1 },
  headerIcon: { width: 42, height: 44, alignItems: "center", justifyContent: "center" },
  filterMenu: { position: "absolute", right: 50, top: "100%", width: 190, backgroundColor: Design.color.raised, borderRadius: 10, paddingVertical: 4, zIndex: 20, elevation: 12 },
  filterOption: { flexDirection: "row", alignItems: "center", gap: 16, paddingHorizontal: Design.space.base, height: 48 },
  menuDismiss: { position: "absolute", top: 0, bottom: 0, left: 0, right: 0, zIndex: 4 },
  selectAllRow: { flexDirection: "row", alignItems: "center", gap: 16, paddingVertical: 12 },
  checkCircle: { width: 22, height: 22, borderRadius: 11, borderWidth: 1, borderColor: "#666666", backgroundColor: "#272727", marginRight: 10, alignItems: "center", justifyContent: "center" },
  checkActive: { backgroundColor: "#FFC107", borderColor: "#FFC107" },
  bulkDelete: { marginHorizontal: 14, marginBottom: 12, padding: 16, borderRadius: 30, alignItems: "center", backgroundColor: "#A52A2A" },
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },

  // ------------------------------------
  // Top Header (Settings-Calibrated & Segmented Control)
  // ------------------------------------
  header: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
    backgroundColor: "transparent",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(255,255,255,0.10)",
    paddingHorizontal: Design.space.base,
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
    backgroundColor: Design.color.raised,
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
    paddingHorizontal: Design.space.base,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#2F3336",
    backgroundColor: "#000000",
  },
  cardImage: {
    width: 72,
    height: 72,
    borderRadius: 12,
    backgroundColor: Design.color.raised,
  },
  audioPlaceholderBg: {
    width: 72,
    height: 72,
    borderRadius: 12,
    backgroundColor: Design.color.raised,
    justifyContent: "center",
    alignItems: "center",
  },
  fallbackPlaceholderBg: {
    width: 72,
    height: 72,
    borderRadius: 12,
    backgroundColor: Design.color.raised,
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
