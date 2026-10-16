import React, { useState, useCallback, useMemo } from 'react';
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
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import * as MediaLibrary from 'expo-media-library/legacy';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StorageService, DownloadItem } from '../services/storage';
import { MediaPlayerModal } from '../components/MediaPlayerModal';
import { VinylThumbnail } from '../components/VinylThumbnail';
import { Colors } from '../theme/colors';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const COLUMN_GAP = 10;
const HORIZONTAL_PADDING = 12;
const COLUMN_WIDTH = (SCREEN_WIDTH - HORIZONTAL_PADDING * 2 - COLUMN_GAP) / 2;

type FilterType = 'all' | 'audio' | 'video' | 'image';

interface CategoryTab {
  id: FilterType;
  label: string;
}

const CATEGORY_TABS: CategoryTab[] = [
  { id: 'all', label: '#all' },
  { id: 'audio', label: '#music' },
  { id: 'video', label: '#video' },
  { id: 'image', label: '#image' },
];

// Sample items matching the exact aesthetic of homescreen_images/2342.png for initial showcase
const SHOWCASE_ITEMS: DownloadItem[] = [
  {
    id: 'demo-1',
    title: 'Urban Athletic Session',
    thumbnail: 'https://images.unsplash.com/photo-1517838277536-f5f99be501cd?w=600&q=80',
    platform: 'instagram',
    quality: '1080p',
    fileUri: '',
    mediaType: 'video',
    fileSize: '18.4 MB',
    createdAt: Date.now(),
  },
  {
    id: 'demo-2',
    title: 'Editorial Balance & Grace',
    thumbnail: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=600&q=80',
    platform: 'tiktok',
    quality: '4K',
    fileUri: '',
    mediaType: 'video',
    fileSize: '42.1 MB',
    createdAt: Date.now() - 10000,
  },
  {
    id: 'demo-3',
    title: 'Midnight Lo-Fi Soul Beats',
    thumbnail: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=600&q=80',
    platform: 'youtube',
    quality: 'MP3 320K',
    fileUri: '',
    mediaType: 'audio',
    fileSize: '8.5 MB',
    createdAt: Date.now() - 20000,
  },
  {
    id: 'demo-4',
    title: 'Golden Sunset Silhouette',
    thumbnail: 'https://images.unsplash.com/photo-1516589178581-6cd7833ae3b2?w=600&q=80',
    platform: 'instagram',
    quality: '1080p',
    fileUri: '',
    mediaType: 'video',
    fileSize: '24.0 MB',
    createdAt: Date.now() - 30000,
  },
  {
    id: 'demo-5',
    title: 'Neon Atmospheric Glow',
    thumbnail: 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?w=600&q=80',
    platform: 'pinterest',
    quality: 'HD Photo',
    fileUri: '',
    mediaType: 'image',
    fileSize: '3.8 MB',
    createdAt: Date.now() - 40000,
  },
  {
    id: 'demo-6',
    title: 'Deep Woodland Canopy',
    thumbnail: 'https://images.unsplash.com/photo-1448375240586-882707db888b?w=600&q=80',
    platform: 'reddit',
    quality: 'HD Photo',
    fileUri: '',
    mediaType: 'image',
    fileSize: '4.2 MB',
    createdAt: Date.now() - 50000,
  },
];

export default function HistoryScreen() {
  const router = useRouter();
  const [history, setHistory] = useState<DownloadItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [filterType, setFilterType] = useState<FilterType>('all');
  const [selectedItem, setSelectedItem] = useState<DownloadItem | null>(null);
  const [actionMenuItem, setActionMenuItem] = useState<DownloadItem | null>(null);
  const [missingFileIds, setMissingFileIds] = useState<Set<string>>(new Set());

  const loadHistory = async () => {
    setLoading(true);
    const items = await StorageService.getHistory();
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
    }, [])
  );

  // If user hasn't downloaded any media yet, show the showcase items
  const isShowcase = history.length === 0;
  const activeDataset = isShowcase ? SHOWCASE_ITEMS : history;

  const filteredItems = useMemo(() => {
    return activeDataset.filter((item) => {
      // 1. Filter by category tab
      if (filterType !== 'all') {
        if (filterType === 'audio' && item.mediaType !== 'audio') return false;
        if (filterType === 'video' && item.mediaType !== 'video') return false;
        if (filterType === 'image' && item.mediaType !== 'image') return false;
      }
      // 2. Filter by search query
      if (searchQuery.trim().length > 0) {
        const q = searchQuery.toLowerCase();
        return (
          item.title.toLowerCase().includes(q) ||
          item.platform.toLowerCase().includes(q) ||
          (item.quality && item.quality.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [activeDataset, filterType, searchQuery]);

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
      if (item.mediaType === 'audio') {
        h = 195;
      } else if (item.mediaType === 'video') {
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
    if (isShowcase) {
      Alert.alert(
        'Sample Preview ✨',
        `"${item.title}" is a demo item. Use the Download tab to download real music and videos from YouTube, Instagram, Facebook, and more!`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Go to Downloader', onPress: () => router.push('/') },
        ]
      );
      return;
    }

    if (item.fileUri) {
      const info = await FileSystem.getInfoAsync(item.fileUri).catch(() => ({
        exists: false,
      }));
      if (!info.exists) {
        setMissingFileIds((prev) => new Set(prev).add(item.id));
        Alert.alert(
          'File Removed from Device ⚠️',
          `"${item.title}" was deleted or moved from your device storage. Would you like to re-download it?`,
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Re-download',
              onPress: () => {
                router.push({
                  pathname: '/',
                  params: { fetchUrl: item.sourceUrl || item.title },
                });
              },
            },
          ]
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
        Alert.alert('Sharing Unavailable', 'Native sharing is not supported for this file.');
      }
    } catch (e: any) {
      Alert.alert('Share Error', e.message);
    }
  };

  const handleSaveToGallery = async (item: DownloadItem) => {
    setActionMenuItem(null);
    try {
      const { status } = await MediaLibrary.requestPermissionsAsync();
      if (status === 'granted' && item.fileUri) {
        const asset = await MediaLibrary.createAssetAsync(item.fileUri);
        await MediaLibrary.createAlbumAsync('SnapDrop', asset, false);
        Alert.alert('Saved! 📸', 'File saved to Gallery (SnapDrop album).');
      } else {
        Alert.alert('Permission Denied', 'Storage permission is required to save to Gallery.');
      }
    } catch (e: any) {
      Alert.alert('Save Error', e.message || 'Could not save file to Gallery.');
    }
  };

  const handleDelete = (item: DownloadItem) => {
    setActionMenuItem(null);
    Alert.alert(
      'Delete File',
      `Are you sure you want to delete "${item.title}" from your device?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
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
              Alert.alert('Error', err.message || 'Could not delete file');
            }
          },
        },
      ]
    );
  };

  const handleClearAll = () => {
    if (history.length === 0) return;
    Alert.alert(
      'Clear All Downloads',
      'Do you want to delete all downloaded files from your device history?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear All',
          style: 'destructive',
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
      ]
    );
  };

  const renderMediaCard = (item: DownloadItem, height: number) => {
    const isAudio = item.mediaType === 'audio';
    const isVideo = item.mediaType === 'video';
    const isImage = item.mediaType === 'image';

    return (
      <TouchableOpacity
        key={item.id}
        style={[styles.mediaCard, { height }]}
        onPress={() => handleCardPress(item)}
        onLongPress={() => !isShowcase && setActionMenuItem(item)}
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
              name={isVideo ? 'videocam' : 'image'}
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
                isAudio
                  ? 'musical-notes'
                  : isVideo
                  ? 'play-circle'
                  : 'image'
              }
              size={12}
              color="#FFFFFF"
              style={{ marginRight: 4 }}
            />
            <Text style={styles.cardTypeBadgeText}>
              {isAudio ? '#music' : isVideo ? '#video' : '#image'}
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
                { backgroundColor: 'rgba(239, 68, 68, 0.75)' },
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
                name={isAudio ? 'musical-note' : 'play'}
                size={18}
                color="#FFFFFF"
                style={isVideo ? { marginLeft: 2 } : {}}
              />
            </View>
          </View>
        ) : null}

        {/* Gradient Overlay for Title & Metadata at Bottom */}
        <LinearGradient
          colors={['transparent', 'rgba(0,0,0,0.45)', 'rgba(0,0,0,0.92)']}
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

            {!isShowcase && (
              <TouchableOpacity
                style={styles.cardMenuIcon}
                onPress={() => setActionMenuItem(item)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="ellipsis-horizontal" size={16} color="#FFFFFF" />
              </TouchableOpacity>
            )}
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
        {/* Left Circular Search Button */}
        <TouchableOpacity
          style={styles.searchIconButton}
          onPress={() => setIsSearchOpen(!isSearchOpen)}
          activeOpacity={0.8}
        >
          <Ionicons
            name={isSearchOpen ? 'close' : 'search'}
            size={18}
            color="#FFFFFF"
          />
        </TouchableOpacity>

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

      {/* Expandable Search Input */}
      {isSearchOpen && (
        <View style={styles.searchBarWrapper}>
          <Ionicons
            name="search"
            size={18}
            color={Colors.textMuted}
            style={{ marginRight: 8 }}
          />
          <TextInput
            style={styles.searchBarInput}
            placeholder="Search downloaded media..."
            placeholderTextColor={Colors.textMuted}
            value={searchQuery}
            onChangeText={setSearchQuery}
            autoFocus
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Ionicons
                name="close-circle"
                size={18}
                color={Colors.textMuted}
              />
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Showcase Notification Banner (If no user files exist yet) */}
      {isShowcase && (
        <View style={styles.showcaseBanner}>
          <Ionicons
            name="sparkles"
            size={16}
            color={Colors.primary}
            style={{ marginRight: 8 }}
          />
          <Text style={styles.showcaseBannerText}>
            Showcase Gallery • Download media to play offline
          </Text>
          <TouchableOpacity
            onPress={() => router.push('/')}
            style={styles.showcaseActionBtn}
          >
            <Text style={styles.showcaseActionBtnText}>Download</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Masonry / Asymmetrical Staggered 2-Column Grid */}
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.masonryScrollContent}
      >
        {filteredItems.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Ionicons name="folder-open-outline" size={48} color="#64748B" />
            <Text style={styles.emptyTitle}>No media found</Text>
            <Text style={styles.emptySubtitle}>
              {searchQuery
                ? `No media matching "${searchQuery}"`
                : `No items downloaded under this tag.`}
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
                renderMediaCard(item, height)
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
        animationType="fade"
        transparent
        onRequestClose={() => setActionMenuItem(null)}
      >
        <View style={styles.menuBackdrop}>
          <TouchableOpacity
            style={styles.menuBackdropDismiss}
            activeOpacity={1}
            onPress={() => setActionMenuItem(null)}
          />

          <View style={styles.actionMenuCard}>
            <View style={styles.actionMenuHeader}>
              <Text style={styles.actionMenuTitle} numberOfLines={1}>
                {actionMenuItem?.title}
              </Text>
              <Text style={styles.actionMenuSubtitle}>
                {actionMenuItem?.mediaType.toUpperCase()} •{' '}
                {actionMenuItem?.quality}
              </Text>
            </View>

            {missingFileIds.has(actionMenuItem?.id || '') ? (
              <TouchableOpacity
                style={styles.actionMenuItem}
                onPress={() => {
                  const item = actionMenuItem;
                  setActionMenuItem(null);
                  if (item) {
                    router.push({
                      pathname: '/',
                      params: { fetchUrl: item.sourceUrl || item.title },
                    });
                  }
                }}
              >
                <Ionicons
                  name="cloud-download-outline"
                  size={22}
                  color={Colors.primary}
                />
                <Text
                  style={[
                    styles.actionMenuItemText,
                    { color: Colors.primary },
                  ]}
                >
                  Re-download Media
                </Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={styles.actionMenuItem}
                onPress={() => {
                  const item = actionMenuItem;
                  setActionMenuItem(null);
                  if (item) setSelectedItem(item);
                }}
              >
                <Ionicons
                  name="play-circle-outline"
                  size={22}
                  color={Colors.primary}
                />
                <Text style={styles.actionMenuItemText}>Play in App</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={styles.actionMenuItem}
              onPress={() => actionMenuItem && handleShare(actionMenuItem)}
            >
              <Ionicons
                name="share-social-outline"
                size={22}
                color={Colors.text}
              />
              <Text style={styles.actionMenuItemText}>Share File</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.actionMenuItem}
              onPress={() => actionMenuItem && handleSaveToGallery(actionMenuItem)}
            >
              <Ionicons name="save-outline" size={22} color={Colors.text} />
              <Text style={styles.actionMenuItemText}>Export to Gallery</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.actionMenuItem, styles.actionMenuItemDestructive]}
              onPress={() => actionMenuItem && handleDelete(actionMenuItem)}
            >
              <Ionicons name="trash-outline" size={22} color={Colors.danger} />
              <Text style={[styles.actionMenuItemText, { color: Colors.danger }]}>
                Delete from Device
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
    paddingTop: Platform.OS === 'ios' ? 44 : StatusBar.currentHeight || 12,
  },

  // ------------------------------------
  // Top Header (homescreen_images/2342.png)
  // ------------------------------------
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#000000',
  },
  searchIconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  tabsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingRight: 12,
  },
  tabItem: {
    paddingVertical: 6,
    paddingHorizontal: 2,
  },
  tabItemText: {
    color: 'rgba(255, 255, 255, 0.55)',
    fontSize: 16,
    fontWeight: '600',
  },
  tabItemTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 16,
  },
  headerRightAction: {
    padding: 6,
    marginLeft: 6,
  },

  // ------------------------------------
  // Search Bar
  // ------------------------------------
  searchBarWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#161923',
    marginHorizontal: HORIZONTAL_PADDING,
    marginBottom: 8,
    paddingHorizontal: 14,
    borderRadius: 24,
    height: 44,
    borderWidth: 1,
    borderColor: '#242C3E',
  },
  searchBarInput: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 14,
  },

  // ------------------------------------
  // Showcase Banner
  // ------------------------------------
  showcaseBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#131824',
    marginHorizontal: HORIZONTAL_PADDING,
    marginBottom: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#212A3D',
  },
  showcaseBannerText: {
    flex: 1,
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '600',
  },
  showcaseActionBtn: {
    backgroundColor: Colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 14,
    marginLeft: 8,
  },
  showcaseActionBtnText: {
    color: '#0B0D13',
    fontSize: 11,
    fontWeight: '800',
  },

  // ------------------------------------
  // Masonry Layout
  // ------------------------------------
  masonryScrollContent: {
    paddingHorizontal: HORIZONTAL_PADDING,
    paddingBottom: 90,
    paddingTop: 4,
  },
  columnsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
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
    backgroundColor: '#161A24',
    overflow: 'hidden',
    marginBottom: COLUMN_GAP,
    position: 'relative',
  },
  cardImage: {
    width: '100%',
    height: '100%',
    position: 'absolute',
    top: 0,
    left: 0,
  },
  audioPlaceholderBg: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#12141C',
    justifyContent: 'center',
    alignItems: 'center',
  },
  fallbackPlaceholderBg: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#161B26',
    justifyContent: 'center',
    alignItems: 'center',
  },

  // Top Badge
  cardTopBadgeRow: {
    position: 'absolute',
    top: 10,
    left: 10,
    right: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    zIndex: 2,
  },
  cardTypeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
  },
  cardTypeBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  qualityPill: {
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
  },
  qualityPillText: {
    color: Colors.primary,
    fontSize: 10,
    fontWeight: '800',
  },
  fileMissingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.25)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.5)',
  },
  fileMissingBadgeText: {
    color: '#F87171',
    fontSize: 10,
    fontWeight: '800',
  },

  // Center Play Circle
  cardPlayCenter: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 40,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 2,
  },
  cardPlayCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.4)',
    justifyContent: 'center',
    alignItems: 'center',
  },

  // Bottom Gradient & Metadata
  cardBottomGradient: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 12,
    paddingBottom: 10,
    paddingTop: 36,
    zIndex: 3,
  },
  cardTitle: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
    lineHeight: 17,
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  cardFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  cardMetaText: {
    color: '#94A3B8',
    fontSize: 10.5,
    fontWeight: '600',
    flex: 1,
  },
  cardMenuIcon: {
    padding: 3,
  },

  // ------------------------------------
  // Empty State
  // ------------------------------------
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    paddingHorizontal: 32,
    width: SCREEN_WIDTH - HORIZONTAL_PADDING * 2,
  },
  emptyTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
    marginTop: 14,
  },
  emptySubtitle: {
    color: '#64748B',
    fontSize: 13,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },

  // ------------------------------------
  // Action Menu Bottom Sheet
  // ------------------------------------
  menuBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'flex-end',
  },
  menuBackdropDismiss: {
    flex: 1,
  },
  actionMenuCard: {
    backgroundColor: '#151923',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: Platform.OS === 'ios' ? 38 : 24,
    borderWidth: 1,
    borderColor: '#242C3E',
    borderBottomWidth: 0,
  },
  actionMenuHeader: {
    borderBottomWidth: 1,
    borderBottomColor: '#21293B',
    paddingBottom: 14,
    marginBottom: 8,
  },
  actionMenuTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  actionMenuSubtitle: {
    color: '#94A3B8',
    fontSize: 12,
    marginTop: 3,
  },
  actionMenuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    gap: 14,
  },
  actionMenuItemDestructive: {
    borderTopWidth: 1,
    borderTopColor: '#21293B',
    marginTop: 6,
  },
  actionMenuItemText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
});
