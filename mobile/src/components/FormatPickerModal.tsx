import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  ScrollView,
  Image,
  StyleSheet,
  Dimensions,
  Platform,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { ExtractedMedia, ExtractedFormat } from "../services/api";
import { Colors } from "../theme/colors";

const { height: SCREEN_HEIGHT } = Dimensions.get("window");

interface FormatPickerModalProps {
  visible: boolean;
  media: ExtractedMedia | null;
  onClose: () => void;
  onSelectFormat: (format: ExtractedFormat) => void;
  isDownloading?: boolean;
}

export const FormatPickerModal: React.FC<FormatPickerModalProps> = ({
  visible,
  media,
  onClose,
  onSelectFormat,
  isDownloading = false,
}) => {
  const [selectedFormat, setSelectedFormat] = useState<ExtractedFormat | null>(
    null,
  );
  const [showAllFormats, setShowAllFormats] = useState(false);

  useEffect(() => {
    if (media && media.formats && media.formats.length > 0) {
      // Default select high quality video or first audio
      const bestVideo =
        media.formats.find((f) => f.quality === "1080p") ||
        media.formats.find((f) => f.quality === "720p") ||
        media.formats.find((f) => f.type !== "audio") ||
        media.formats[0];
      setSelectedFormat(bestVideo);
    }
  }, [media]);

  if (!media) return null;

  const audioFormats = (media.formats || []).filter((f) => f.type === "audio");
  const videoFormats = (media.formats || []).filter((f) => f.type !== "audio");

  // If not expanded, show top 2-3 audio and top 2-3 video
  const displayedAudio = showAllFormats
    ? audioFormats
    : audioFormats.slice(0, 2);
  const displayedVideo = showAllFormats
    ? videoFormats
    : videoFormats.slice(0, 3);
  const hasHiddenFormats = audioFormats.length > 2 || videoFormats.length > 3;

  const getFormatBadge = (fmt: ExtractedFormat) => {
    const q = fmt.quality.toLowerCase();
    const l = fmt.label.toLowerCase();
    if (l.includes("no watermark")) {
      return { text: "No Watermark", bg: "#059669", color: "#FFFFFF" };
    }
    if (q.includes("2160p") || q.includes("4k")) {
      return { text: "4K UHD", bg: "#7C3AED", color: "#FFFFFF" };
    }
    if (q.includes("1440p") || q.includes("2k")) {
      return { text: "2K QHD", bg: "#2563EB", color: "#FFFFFF" };
    }
    if (q.includes("1080p")) {
      return { text: "FHD", bg: Colors.tagHqBg, color: Colors.tagHqText };
    }
    if (q.includes("720p")) {
      return { text: "HD", bg: "#D97706", color: "#FFFFFF" };
    }
    if (q.includes("320k") || q.includes("flac")) {
      return { text: "HQ Audio", bg: Colors.tagHqBg, color: Colors.tagHqText };
    }
    if (q.includes("70k") || q.includes("144p") || q.includes("240p")) {
      return { text: "Low", bg: Colors.tagLowBg, color: Colors.tagLowText };
    }
    if (l.includes("slow")) {
      return { text: "Slow", bg: Colors.tagSlowBg, color: Colors.tagSlowText };
    }
    return null;
  };

  const getFormatDescription = (fmt: ExtractedFormat) => {
    if (fmt.type === "audio") {
      if (fmt.quality.includes("320") || fmt.quality.includes("256")) {
        return "Ultra high-fidelity audio for premium headphones & speakers";
      }
      return "Supports Bluetooth speakers, phones, car stereos, smartwatches, etc";
    } else {
      const q = parseInt(fmt.quality, 10);
      if (q >= 1080) return "High details for full screen play";
      if (q >= 720) return "Clear view and quick play";
      if (q <= 360) return "Normal quality for fast play & light data";
      return "Standard video quality";
    }
  };

  const handleDownloadPress = () => {
    if (selectedFormat) {
      onSelectFormat(selectedFormat);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <TouchableOpacity
          style={styles.backdropDismiss}
          activeOpacity={1}
          onPress={onClose}
        />

        <View style={styles.sheetContainer}>
          {/* Drag Handle */}
          <View style={styles.handleContainer}>
            <View style={styles.handleBar} />
          </View>

          {/* Media Header Preview */}
          <View style={styles.mediaHeader}>
            {media.thumbnail && (
              <View style={styles.thumbWrapper}>
                <Image
                  source={{ uri: media.thumbnail }}
                  style={styles.thumbnail}
                />
                {media.duration && (
                  <View style={styles.durationBadge}>
                    <Text style={styles.durationText}>{media.duration}</Text>
                  </View>
                )}
                <View style={styles.playIconOverlay}>
                  <Ionicons name="play" size={16} color="#ffffff" />
                </View>
              </View>
            )}
            <View style={styles.mediaInfo}>
              <Text style={styles.mediaTitle} numberOfLines={2}>
                {media.title}
              </Text>
              {media.uploader && (
                <Text style={styles.uploaderText} numberOfLines={1}>
                  By {media.uploader}
                </Text>
              )}
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={22} color={Colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <View style={styles.titleRow}>
            <Text style={styles.sheetTitle}>Download video as</Text>
          </View>

          {/* Formats Scroll List */}
          <ScrollView
            style={styles.formatsScroll}
            contentContainerStyle={styles.formatsScrollContent}
            showsVerticalScrollIndicator={false}
          >
            {/* MUSIC SECTION */}
            {displayedAudio.length > 0 && (
              <View style={styles.section}>
                <View style={styles.sectionTitleRow}>
                  <Ionicons
                    name="musical-notes"
                    size={16}
                    color={Colors.primary}
                    style={{ marginRight: 6 }}
                  />
                  <Text style={styles.sectionTitle}>Music</Text>
                </View>

                {displayedAudio.map((fmt, idx) => {
                  const isSelected =
                    selectedFormat?.format_id === fmt.format_id;
                  const badge = getFormatBadge(fmt);
                  return (
                    <TouchableOpacity
                      key={`audio-${idx}`}
                      style={[
                        styles.formatRow,
                        isSelected && styles.formatRowSelected,
                      ]}
                      onPress={() => setSelectedFormat(fmt)}
                      activeOpacity={0.7}
                    >
                      <View style={styles.formatIconBox}>
                        <Ionicons
                          name="musical-note"
                          size={20}
                          color={isSelected ? Colors.primary : Colors.textMuted}
                        />
                      </View>

                      <View style={styles.formatDetails}>
                        <View style={styles.formatLabelRow}>
                          <Text
                            style={[
                              styles.formatLabel,
                              isSelected && styles.formatLabelActive,
                            ]}
                          >
                            {fmt.label}
                          </Text>
                          {badge && (
                            <View
                              style={[
                                styles.badgeContainer,
                                { backgroundColor: badge.bg },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.badgeText,
                                  { color: badge.color },
                                ]}
                              >
                                {badge.text}
                              </Text>
                            </View>
                          )}
                        </View>
                        <Text style={styles.formatDesc} numberOfLines={1}>
                          {getFormatDescription(fmt)}
                        </Text>
                      </View>

                      <Text style={styles.formatSize}>{fmt.filesize}</Text>

                      {/* Radio Selector */}
                      <View
                        style={[
                          styles.radioCircle,
                          isSelected && styles.radioCircleActive,
                        ]}
                      >
                        {isSelected && (
                          <Ionicons
                            name="checkmark"
                            size={14}
                            color={Colors.primaryText}
                          />
                        )}
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}

            {/* VIDEO SECTION */}
            {displayedVideo.length > 0 && (
              <View style={styles.section}>
                <View style={styles.sectionTitleRow}>
                  <Ionicons
                    name="videocam"
                    size={16}
                    color={Colors.videoAccent}
                    style={{ marginRight: 6 }}
                  />
                  <Text style={styles.sectionTitle}>Video</Text>
                </View>

                {displayedVideo.map((fmt, idx) => {
                  const isSelected =
                    selectedFormat?.format_id === fmt.format_id;
                  const badge = getFormatBadge(fmt);
                  return (
                    <TouchableOpacity
                      key={`video-${idx}`}
                      style={[
                        styles.formatRow,
                        isSelected && styles.formatRowSelected,
                      ]}
                      onPress={() => setSelectedFormat(fmt)}
                      activeOpacity={0.7}
                    >
                      <View style={styles.formatIconBox}>
                        <Ionicons
                          name="videocam-outline"
                          size={20}
                          color={isSelected ? Colors.primary : Colors.textMuted}
                        />
                      </View>

                      <View style={styles.formatDetails}>
                        <View style={styles.formatLabelRow}>
                          <Text
                            style={[
                              styles.formatLabel,
                              isSelected && styles.formatLabelActive,
                            ]}
                          >
                            {fmt.label}
                          </Text>
                          {badge && (
                            <View
                              style={[
                                styles.badgeContainer,
                                { backgroundColor: badge.bg },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.badgeText,
                                  { color: badge.color },
                                ]}
                              >
                                {badge.text}
                              </Text>
                            </View>
                          )}
                        </View>
                        <Text style={styles.formatDesc} numberOfLines={1}>
                          {getFormatDescription(fmt)}
                        </Text>
                      </View>

                      <Text style={styles.formatSize}>{fmt.filesize}</Text>

                      {/* Radio Selector */}
                      <View
                        style={[
                          styles.radioCircle,
                          isSelected && styles.radioCircleActive,
                        ]}
                      >
                        {isSelected && (
                          <Ionicons
                            name="checkmark"
                            size={14}
                            color={Colors.primaryText}
                          />
                        )}
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}

            {/* "More Formats" Expand Row */}
            {hasHiddenFormats && (
              <TouchableOpacity
                style={styles.moreFormatsRow}
                onPress={() => setShowAllFormats(!showAllFormats)}
                activeOpacity={0.7}
              >
                <Text style={styles.moreFormatsText}>
                  {showAllFormats ? "Show fewer formats" : "More formats"}
                </Text>
                <View style={styles.moreFormatsRight}>
                  <Text style={styles.moreFormatsAll}>
                    {showAllFormats ? "Less" : "All"}
                  </Text>
                  <Ionicons
                    name={showAllFormats ? "chevron-up" : "chevron-forward"}
                    size={16}
                    color={Colors.textMuted}
                  />
                </View>
              </TouchableOpacity>
            )}
          </ScrollView>

          {/* Bottom Download Yellow Pill Button */}
          <View style={styles.bottomBar}>
            <TouchableOpacity
              style={[
                styles.downloadButton,
                (!selectedFormat || isDownloading) &&
                  styles.downloadButtonDisabled,
              ]}
              onPress={handleDownloadPress}
              disabled={!selectedFormat || isDownloading}
              activeOpacity={0.85}
            >
              <Ionicons
                name="arrow-down-circle"
                size={20}
                color={Colors.primaryText}
                style={{ marginRight: 8 }}
              />
              <Text style={styles.downloadButtonText}>
                {isDownloading
                  ? "Downloading..."
                  : selectedFormat
                    ? `Download ${selectedFormat.quality || ""}`.trim()
                    : "Download"}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.75)",
    justifyContent: "flex-end",
  },
  backdropDismiss: {
    flex: 1,
  },
  sheetContainer: {
    backgroundColor: Colors.backgroundCard,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: SCREEN_HEIGHT * 0.85,
    borderWidth: 1,
    borderColor: Colors.border,
    borderBottomWidth: 0,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.5,
    shadowRadius: 10,
    elevation: 20,
  },
  handleContainer: {
    alignItems: "center",
    paddingVertical: 10,
  },
  handleBar: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.borderLight,
  },
  mediaHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 18,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: Colors.divider,
  },
  thumbWrapper: {
    width: 64,
    height: 44,
    borderRadius: 8,
    overflow: "hidden",
    position: "relative",
    backgroundColor: "#000",
    marginRight: 12,
  },
  thumbnail: {
    width: "100%",
    height: "100%",
  },
  durationBadge: {
    position: "absolute",
    bottom: 2,
    right: 3,
    backgroundColor: "rgba(0,0,0,0.8)",
    borderRadius: 3,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  durationText: {
    color: "#ffffff",
    fontSize: 9,
    fontWeight: "700",
  },
  playIconOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.25)",
  },
  mediaInfo: {
    flex: 1,
    marginRight: 8,
  },
  mediaTitle: {
    color: Colors.text,
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 18,
  },
  uploaderText: {
    color: Colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    padding: 6,
  },
  titleRow: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 8,
  },
  sheetTitle: {
    color: Colors.text,
    fontSize: 16,
    fontWeight: "700",
  },
  formatsScroll: {
    maxHeight: SCREEN_HEIGHT * 0.48,
  },
  formatsScrollContent: {
    paddingHorizontal: 18,
    paddingBottom: 16,
  },
  section: {
    marginTop: 10,
  },
  sectionTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
  },
  sectionTitle: {
    color: Colors.textSecondary,
    fontSize: 13,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  formatRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: Colors.backgroundElevated,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "transparent",
  },
  formatRowSelected: {
    borderColor: Colors.borderActive,
    backgroundColor: Colors.primaryMuted,
  },
  formatIconBox: {
    width: 32,
    alignItems: "center",
    marginRight: 10,
  },
  formatDetails: {
    flex: 1,
    marginRight: 8,
  },
  formatLabelRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  formatLabel: {
    color: Colors.text,
    fontSize: 14,
    fontWeight: "600",
  },
  formatLabelActive: {
    color: Colors.primary,
    fontWeight: "700",
  },
  badgeContainer: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    marginLeft: 6,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: "700",
  },
  formatDesc: {
    color: Colors.textMuted,
    fontSize: 11,
    marginTop: 2,
  },
  formatSize: {
    color: Colors.textSecondary,
    fontSize: 13,
    fontWeight: "600",
    marginRight: 12,
  },
  radioCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: Colors.textMuted,
    justifyContent: "center",
    alignItems: "center",
  },
  radioCircleActive: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primary,
  },
  moreFormatsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 6,
    marginTop: 4,
    borderTopWidth: 1,
    borderTopColor: Colors.divider,
  },
  moreFormatsText: {
    color: Colors.text,
    fontSize: 14,
    fontWeight: "600",
  },
  moreFormatsRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  moreFormatsAll: {
    color: Colors.textMuted,
    fontSize: 13,
  },
  bottomBar: {
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: Platform.OS === "ios" ? 34 : 20,
    borderTopWidth: 1,
    borderTopColor: Colors.divider,
    backgroundColor: Colors.backgroundCard,
  },
  downloadButton: {
    backgroundColor: Colors.primary,
    borderRadius: 28,
    height: 52,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 4,
  },
  downloadButtonDisabled: {
    opacity: 0.5,
  },
  downloadButtonText: {
    color: Colors.primaryText,
    fontSize: 16,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
});
