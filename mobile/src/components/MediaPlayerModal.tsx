import React, { useState } from "react";
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
  Platform,
  Alert,
  Image,
  ActivityIndicator,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useVideoPlayer, VideoView } from "expo-video";
import { useEvent } from "expo";
import * as Sharing from "expo-sharing";
import { DownloadItem } from "../services/storage";
import { VinylThumbnail } from "./VinylThumbnail";
import { Colors } from "../theme/colors";
import { saveMediaToGallery } from "../services/gallery";
import { downloadMimeType, imageMimeType } from "../utils/mediaType";

const { width: SCREEN_WIDTH } = Dimensions.get("window");

interface MediaPlayerModalProps {
  item: DownloadItem | null;
  onClose: () => void;
  onDelete?: (id: string) => void;
}

type ActiveMediaPlayerProps = MediaPlayerModalProps & { item: DownloadItem };

/**
 * Dedicated viewer for downloaded images / photos.
 * Prevents invoking useVideoPlayer on static image files and provides native gallery saving.
 */
const ImageViewerModal: React.FC<ActiveMediaPlayerProps> = ({
  item,
  onClose,
  onDelete,
}) => {
  const insets = useSafeAreaInsets();
  const [saving, setSaving] = useState(false);

  const handleShare = async () => {
    try {
      const isAvailable = await Sharing.isAvailableAsync();
      if (isAvailable) {
        await Sharing.shareAsync(item.fileUri, {
          mimeType: imageMimeType(item.fileUri),
          dialogTitle: `Share ${item.title}`,
        });
      } else {
        Alert.alert(
          "Sharing Unavailable",
          "Native sharing is not supported on this platform.",
        );
      }
    } catch (e: any) {
      Alert.alert("Share Error", e.message);
    }
  };

  const handleSaveToGallery = async () => {
    setSaving(true);
    try {
      const result = await saveMediaToGallery(item.fileUri);
      if (result.gallerySaved) {
        Alert.alert(
          "Saved to Gallery! 📸",
          result.albumSaved ? "Photo saved to your Photos/Gallery in the SnapDrop album." : "Photo saved to your device media library.",
        );
      } else {
        Alert.alert("Save Failed", result.galleryError || "Could not save photo to gallery.");
      }
    } catch (e: any) {
      Alert.alert(
        "Save Failed",
        e.message || "Could not save photo to gallery.",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = () => {
    Alert.alert(
      "Delete Photo",
      `Are you sure you want to delete "${item.title}"?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            onClose();
            if (onDelete) onDelete(item.id);
          },
        },
      ],
    );
  };

  return (
    <Modal
      visible={true}
      animationType="slide"
      transparent={false}
      onRequestClose={onClose}
    >
      <View style={[styles.container, { paddingTop: Math.max(insets.top, 20) }]}>
        {/* Top Header Bar */}
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.iconButton}>
            <Ionicons name="chevron-down" size={28} color={Colors.text} />
          </TouchableOpacity>

          <View style={styles.headerCenter}>
            <Text style={styles.headerSubtitle}>VIEWING PHOTO</Text>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {item.title}
            </Text>
          </View>

          <View style={styles.headerActions}>
            <TouchableOpacity onPress={handleShare} style={styles.iconButton}>
              <Ionicons name="share-outline" size={22} color={Colors.text} />
            </TouchableOpacity>
            <TouchableOpacity onPress={handleDelete} style={styles.iconButton}>
              <Ionicons name="trash-outline" size={22} color={Colors.danger} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Image Content Body */}
        <View style={styles.imageContentBody}>
          <View style={styles.imageViewerContainer}>
            <Image
              source={{ uri: item.fileUri }}
              style={styles.imageViewer}
              resizeMode="contain"
            />
          </View>

          {/* Details & Actions Footer */}
          <View style={styles.imageFooterCard}>
            <Text style={styles.videoTitle} numberOfLines={2}>
              {item.title}
            </Text>

            <View style={styles.videoMetaRow}>
              <View style={styles.qualityBadge}>
                <Ionicons
                  name="camera"
                  size={12}
                  color={Colors.primary}
                  style={{ marginRight: 4 }}
                />
                <Text style={styles.qualityBadgeText}>
                  {item.quality || "HD Photo"}
                </Text>
              </View>
              {item.fileSize && (
                <Text style={styles.fileSizeText}>• {item.fileSize}</Text>
              )}
              <Text style={styles.platformBadge}>
                {item.platform.toUpperCase()}
              </Text>
            </View>

            {/* Quick Action Buttons */}
            <View style={styles.imageActionRow}>
              <TouchableOpacity
                style={styles.actionBtnOutline}
                onPress={handleSaveToGallery}
                disabled={saving}
                activeOpacity={0.7}
              >
                {saving ? (
                  <ActivityIndicator size="small" color={Colors.primary} />
                ) : (
                  <>
                    <Ionicons
                      name="download-outline"
                      size={18}
                      color={Colors.primary}
                      style={{ marginRight: 6 }}
                    />
                    <Text style={styles.actionBtnOutlineText}>
                      Save to Gallery
                    </Text>
                  </>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.actionBtnFilled}
                onPress={handleShare}
                activeOpacity={0.8}
              >
                <Ionicons
                  name="share-social-outline"
                  size={18}
                  color={Colors.primaryText}
                  style={{ marginRight: 6 }}
                />
                <Text style={styles.actionBtnFilledText}>Share Photo</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
};

/**
 * Player for Audio (spinning vinyl record) and Video (VideoView).
 */
const AudioVideoPlayerModal: React.FC<ActiveMediaPlayerProps> = ({
  item,
  onClose,
  onDelete,
}) => {
  const insets = useSafeAreaInsets();
  const isAudio = item.mediaType === "audio";

  const player = useVideoPlayer(item.fileUri, (p) => {
    p.loop = true;
    p.play();
  });

  const { isPlaying } = useEvent(player, "playingChange", {
    isPlaying: player.playing,
  });

  const handleShare = async () => {
    try {
      const isAvailable = await Sharing.isAvailableAsync();
      if (isAvailable) {
        await Sharing.shareAsync(item.fileUri, {
          mimeType: downloadMimeType(item.fileUri, item.mediaType),
          dialogTitle: `Share ${item.title}`,
        });
      } else {
        Alert.alert(
          "Sharing Unavailable",
          "Native sharing is not supported on this platform.",
        );
      }
    } catch (e: any) {
      Alert.alert("Share Error", e.message);
    }
  };

  const handleDelete = () => {
    Alert.alert(
      "Delete Item",
      `Are you sure you want to delete "${item.title}"?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            player.pause();
            onClose();
            if (onDelete) onDelete(item.id);
          },
        },
      ],
    );
  };

  return (
    <Modal
      visible={true}
      animationType="slide"
      transparent={false}
      onRequestClose={onClose}
    >
      <View style={[styles.container, { paddingTop: Math.max(insets.top, 20) }]}>
        {/* Top Header Bar */}
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.iconButton}>
            <Ionicons name="chevron-down" size={28} color={Colors.text} />
          </TouchableOpacity>

          <View style={styles.headerCenter}>
            <Text style={styles.headerSubtitle}>
              {isAudio ? "NOW PLAYING MUSIC" : "PLAYING VIDEO"}
            </Text>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {item.title}
            </Text>
          </View>

          <View style={styles.headerActions}>
            <TouchableOpacity onPress={handleShare} style={styles.iconButton}>
              <Ionicons name="share-outline" size={22} color={Colors.text} />
            </TouchableOpacity>
            <TouchableOpacity onPress={handleDelete} style={styles.iconButton}>
              <Ionicons name="trash-outline" size={22} color={Colors.danger} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Content Body */}
        <View style={styles.contentBody}>
          {isAudio ? (
            <View style={styles.audioBody}>
              {/* Spinning Vinyl Record */}
              <View style={styles.vinylWrapper}>
                <VinylThumbnail
                  uri={item.thumbnail}
                  size={Math.min(SCREEN_WIDTH * 0.72, 280)}
                  isSpinning={isPlaying}
                />
              </View>

              {/* Title and Metadata */}
              <View style={styles.trackDetails}>
                <Text style={styles.trackTitle} numberOfLines={2}>
                  {item.title}
                </Text>
                <View style={styles.metadataBadgeRow}>
                  <View style={styles.qualityBadge}>
                    <Ionicons
                      name="musical-notes"
                      size={12}
                      color={Colors.primary}
                      style={{ marginRight: 4 }}
                    />
                    <Text style={styles.qualityBadgeText}>{item.quality}</Text>
                  </View>
                  {item.fileSize && (
                    <Text style={styles.fileSizeText}>• {item.fileSize}</Text>
                  )}
                </View>
              </View>

              {/* Audio Controls */}
              <View style={styles.controlsSection}>
                <View style={styles.controlsRow}>
                  <TouchableOpacity
                    style={styles.subControlBtn}
                    onPress={() => player.seekBy(-10)}
                    activeOpacity={0.7}
                  >
                    <Ionicons name="play-back" size={26} color={Colors.text} />
                    <Text style={styles.seekLabel}>-10s</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.mainPlayBtn}
                    onPress={() => {
                      if (isPlaying) {
                        player.pause();
                      } else {
                        player.play();
                      }
                    }}
                    activeOpacity={0.85}
                  >
                    <Ionicons
                      name={isPlaying ? "pause" : "play"}
                      size={36}
                      color={Colors.primaryText}
                    />
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.subControlBtn}
                    onPress={() => player.seekBy(10)}
                    activeOpacity={0.7}
                  >
                    <Ionicons
                      name="play-forward"
                      size={26}
                      color={Colors.text}
                    />
                    <Text style={styles.seekLabel}>+10s</Text>
                  </TouchableOpacity>
                </View>

                {/* Hidden VideoView to keep player engine securely attached on Android */}
                <VideoView
                  style={{
                    width: 1,
                    height: 1,
                    opacity: 0,
                    position: "absolute",
                  }}
                  player={player}
                  nativeControls={false}
                />
              </View>
            </View>
          ) : (
            <View style={styles.videoBody}>
              <View style={styles.videoCard}>
                <VideoView
                  player={player}
                  style={styles.videoView}
                  contentFit="contain"
                  nativeControls={true}
                />
              </View>

              <View style={styles.videoDetails}>
                <Text style={styles.videoTitle} numberOfLines={2}>
                  {item.title}
                </Text>
                <View style={styles.videoMetaRow}>
                  <View style={styles.qualityBadge}>
                    <Ionicons
                      name="videocam"
                      size={12}
                      color={Colors.videoAccent}
                      style={{ marginRight: 4 }}
                    />
                    <Text style={styles.qualityBadgeText}>{item.quality}</Text>
                  </View>
                  {item.fileSize && (
                    <Text style={styles.fileSizeText}>• {item.fileSize}</Text>
                  )}
                  <Text style={styles.platformBadge}>
                    {item.platform.toUpperCase()}
                  </Text>
                </View>
              </View>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
};

export const MediaPlayerModal: React.FC<MediaPlayerModalProps> = ({
  item,
  onClose,
  onDelete,
}) => {
  if (!item) return null;

  if (item.mediaType === "image") {
    return (
      <ImageViewerModal item={item} onClose={onClose} onDelete={onDelete} />
    );
  }

  return (
    <AudioVideoPlayerModal item={item} onClose={onClose} onDelete={onDelete} />
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  headerCenter: {
    flex: 1,
    alignItems: "center",
    marginHorizontal: 8,
  },
  headerSubtitle: {
    color: Colors.primary,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1,
    marginBottom: 2,
  },
  headerTitle: {
    color: Colors.text,
    fontSize: 13,
    fontWeight: "600",
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
  },
  iconButton: {
    padding: 8,
  },
  contentBody: {
    flex: 1,
  },
  imageContentBody: {
    flex: 1,
    justifyContent: "space-between",
  },
  imageViewerContainer: {
    flex: 1,
    backgroundColor: "#000000",
    justifyContent: "center",
    alignItems: "center",
  },
  imageViewer: {
    width: "100%",
    height: "100%",
  },
  imageFooterCard: {
    backgroundColor: Colors.backgroundElevated,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: Platform.OS === "ios" ? 34 : 20,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  imageActionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 16,
  },
  actionBtnOutline: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: Colors.primary,
    backgroundColor: "rgba(234, 179, 8, 0.08)",
  },
  actionBtnOutlineText: {
    color: Colors.primary,
    fontSize: 14,
    fontWeight: "700",
  },
  actionBtnFilled: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: Colors.primary,
  },
  actionBtnFilledText: {
    color: Colors.primaryText,
    fontSize: 14,
    fontWeight: "700",
  },
  audioBody: {
    flex: 1,
    alignItems: "center",
    justifyContent: "space-around",
    paddingVertical: 24,
    paddingHorizontal: 24,
  },
  vinylWrapper: {
    alignItems: "center",
    justifyContent: "center",
    marginVertical: 16,
  },
  trackDetails: {
    alignItems: "center",
    width: "100%",
    paddingHorizontal: 16,
  },
  trackTitle: {
    color: Colors.text,
    fontSize: 18,
    fontWeight: "700",
    textAlign: "center",
    lineHeight: 24,
  },
  metadataBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 10,
    gap: 8,
  },
  qualityBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.backgroundElevated,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  qualityBadgeText: {
    color: Colors.text,
    fontSize: 12,
    fontWeight: "700",
  },
  fileSizeText: {
    color: Colors.textSecondary,
    fontSize: 13,
    fontWeight: "600",
  },
  controlsSection: {
    width: "100%",
    alignItems: "center",
  },
  controlsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 32,
  },
  subControlBtn: {
    alignItems: "center",
    justifyContent: "center",
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: Colors.backgroundElevated,
  },
  seekLabel: {
    color: Colors.textMuted,
    fontSize: 9,
    fontWeight: "700",
    marginTop: 2,
  },
  mainPlayBtn: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: Colors.primary,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.45,
    shadowRadius: 12,
    elevation: 8,
  },
  videoBody: {
    flex: 1,
    justifyContent: "center",
    padding: 16,
  },
  videoCard: {
    width: "100%",
    aspectRatio: 16 / 9,
    backgroundColor: "#000000",
    borderRadius: 16,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: Colors.border,
  },
  videoView: {
    width: "100%",
    height: "100%",
  },
  videoDetails: {
    marginTop: 20,
    paddingHorizontal: 8,
  },
  videoTitle: {
    color: Colors.text,
    fontSize: 17,
    fontWeight: "700",
    lineHeight: 24,
  },
  videoMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 10,
    gap: 10,
  },
  platformBadge: {
    color: Colors.textSecondary,
    fontSize: 11,
    fontWeight: "700",
    backgroundColor: Colors.backgroundElevated,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
});
