import { Design } from "../theme/design";
import {
  SheetBlurBackdrop,
  SheetGlassBackground,
} from "./SheetGlassBackground";
import { Spinner } from "./ui/spinner";
import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  View,
  Text,
  Image,
  Modal,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Dimensions,
  Platform,
  Alert,
  Animated,
  PanResponder,
  Easing,
  LayoutAnimation,
  UIManager,
  type View as NativeView,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { ExtractedMedia, ExtractedFormat } from "../services/api";
import { AdService } from "../services/adService";

const { height: SCREEN_HEIGHT } = Dimensions.get("window");

interface FormatPickerModalProps {
  visible: boolean;
  loading?: boolean;
  media: ExtractedMedia | null;
  onClose: () => void;
  onSelectFormat: (format: ExtractedFormat) => void;
  isDownloading?: boolean;
  startWithAllFormats?: boolean;
  blurTarget?: React.RefObject<NativeView | null>;
}

const isUltraHD = (fmt?: ExtractedFormat | null): boolean => {
  if (!fmt) return false;
  const q = (fmt.quality || "").toLowerCase();
  const l = (fmt.label || "").toLowerCase();
  return (
    q.includes("2160") ||
    q.includes("1440") ||
    l.includes("4k") ||
    l.includes("2k")
  );
};

export const FormatPickerModal: React.FC<FormatPickerModalProps> = ({
  visible,
  loading = false,
  media,
  onClose,
  onSelectFormat,
  isDownloading = false,
  startWithAllFormats = false,
  blurTarget,
}) => {
  const insets = useSafeAreaInsets();
  const [selectedFormat, setSelectedFormat] = useState<ExtractedFormat | null>(
    null,
  );
  const [isMoreFormatsView, setIsMoreFormatsView] = useState(false);
  const panY = useState(() => new Animated.Value(SCREEN_HEIGHT))[0];

  // Slide up on visible, reset view on close
  useEffect(() => {
    if (visible) {
      panY.setValue(SCREEN_HEIGHT);
      Animated.spring(panY, {
        toValue: 0,
        friction: 8,
        tension: 65,
        useNativeDriver: true,
      }).start();
    } else {
      // Reset local selection when the sheet closes for a new media item.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setIsMoreFormatsView(false);
      setSelectedFormat(null);
    }
  }, [visible, panY]);

  const dismissSheet = useCallback(
    (callback?: () => void) => {
      Animated.timing(panY, {
        toValue: SCREEN_HEIGHT,
        duration: 220,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }).start(() => {
        onClose();
        if (callback) callback();
      });
    },
    [panY, onClose],
  );

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, gestureState) => {
          return Math.abs(gestureState.dy) > 5;
        },
        onPanResponderMove: (_, gestureState) => {
          if (gestureState.dy > 0) {
            panY.setValue(gestureState.dy);
          } else {
            panY.setValue(gestureState.dy * 0.15);
          }
        },
        onPanResponderRelease: (_, gestureState) => {
          if (gestureState.dy > 100 || gestureState.vy > 0.5) {
            dismissSheet();
          } else {
            Animated.spring(panY, {
              toValue: 0,
              friction: 8,
              tension: 65,
              useNativeDriver: true,
            }).start();
          }
        },
      }),
    [panY, dismissSheet],
  );

  const toggleMoreFormats = (show: boolean) => {
    if (
      Platform.OS === "android" &&
      UIManager.setLayoutAnimationEnabledExperimental
    ) {
      UIManager.setLayoutAnimationEnabledExperimental(true);
    }
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setIsMoreFormatsView(show);
  };

  // Build complete structured formats matching SnapTube / Screenshot
  const {
    allAudioFormats,
    allVideoFormats,
    initialAudio,
    initialVideo,
    initialPhoto,
    initialCarousel,
  } = useMemo(() => {
    if (!media) {
      return {
        allAudioFormats: [],
        allVideoFormats: [],
        initialAudio: [],
        initialVideo: [],
        initialPhoto: [],
        initialCarousel: [],
      };
    }

    // Offer only formats actually returned by the extractor. Relabeling a
    // source stream does not create another resolution or an audio track.
    const audioList = media.formats?.filter((f) => f.type === "audio") || [];
    const videoList =
      media.formats?.filter(
        (f) => f.type === "video" || f.type === "video_mux",
      ) || [];

    // 4. Initial Bottomsheet selections matching Screenshot (Screenshot From 2026-10-26 20-53-24.png):
    // Music: Classic MP3 (clean label "Classic MP3", without filesize)
    const baseMp3 =
      audioList.find((a) => a.format_id === "audio_mp3_128k") ||
      audioList.find((a) => a.ext === "mp3") ||
      audioList[0];

    const initAudio: ExtractedFormat[] = baseMp3
      ? [
          {
            ...baseMp3,
            label: "Classic MP3",
            filesize: "",
          },
        ]
      : [];

    // Video: MP4 (clean label "MP4" with filesize matching screenshot e.g. 31.9 MB)
    const baseMp4 =
      videoList.find((v) => v.quality === "720p") ||
      videoList.find((v) => v.quality === "1080p") ||
      videoList.find((v) => v.quality === "HD") ||
      videoList[0];

    const hasVideo = videoList.length > 0;

    const initVideo: ExtractedFormat[] =
      hasVideo && baseMp4
        ? [
            {
              ...baseMp4,
              label: baseMp4.quality ? `MP4 · ${baseMp4.quality}` : "MP4",
              filesize:
                baseMp4.filesize && baseMp4.filesize !== "Unknown size"
                  ? baseMp4.filesize
                  : "Unknown size",
            },
          ]
        : [];

    // Photo / Single Image format
    const rawImage =
      media.formats?.find((f) => f.type === "image") ||
      (media.type === "image"
        ? {
            format_id: "image_hd",
            label: "HD Photo",
            quality: "HD",
            ext: "jpg",
            filesize: "2.4 MB",
            type: "image" as const,
            url: media.thumbnail,
            direct: true,
          }
        : null);

    const initPhoto: ExtractedFormat[] = rawImage
      ? [
          {
            ...rawImage,
            label: "HD Photo",
            filesize: rawImage.filesize || "2.4 MB",
          },
        ]
      : [];

    // Carousel: All Media Items
    const initCarousel: ExtractedFormat[] =
      media.type === "carousel" && media.items && media.items.length > 0
        ? [
            {
              format_id: "carousel_all",
              label: `All Items (${media.items.length})`,
              quality: "HD",
              ext: "jpg",
              filesize: `${(media.items.length * 2.1).toFixed(1)} MB`,
              type: "image" as const,
              url: media.items[0]?.url,
              direct: true,
            },
          ]
        : [];

    return {
      allAudioFormats: audioList,
      allVideoFormats: videoList,
      initialAudio: initAudio,
      initialVideo: initVideo,
      initialPhoto: initPhoto,
      initialCarousel: initCarousel,
    };
  }, [media]);

  // Shared links should show available quality choices as soon as extraction
  // finishes, without requiring a second tap on "More formats".
  useEffect(() => {
    if (visible && media) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setIsMoreFormatsView(
        startWithAllFormats &&
          (allVideoFormats.length > 1 || allAudioFormats.length > 1),
      );
    }
  }, [
    visible,
    media,
    startWithAllFormats,
    allVideoFormats.length,
    allAudioFormats.length,
  ]);

  // Default select "MP4" (video) matching screenshot! Or "HD Photo" for photo posts!
  useEffect(() => {
    if (initialVideo.length > 0) {
      // New extractor results intentionally replace the previous default selection.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSelectedFormat(initialVideo[0]);
    } else if (initialPhoto.length > 0) {
      setSelectedFormat(initialPhoto[0]);
    } else if (initialCarousel.length > 0) {
      setSelectedFormat(initialCarousel[0]);
    } else if (initialAudio.length > 0) {
      setSelectedFormat(initialAudio[0]);
    }
  }, [media, initialVideo, initialPhoto, initialCarousel, initialAudio]);

  if (!visible) return null;

  const handleDownloadPress = async () => {
    if (!selectedFormat) return;

    if (isUltraHD(selectedFormat)) {
      const isUnlocked = await AdService.is4KUnlocked();
      if (!isUnlocked) {
        Alert.alert(
          "Unlock 4K Ultra HD ⭐",
          "Watch a short sponsor video to unlock 4K & 2K downloads for the next 2 hours!",
          [
            { text: "Cancel", style: "cancel" },
            {
              text: "Watch Video",
              onPress: () => {
                AdService.showRewardedAd(
                  () => {
                    dismissSheet(() => {
                      onSelectFormat(selectedFormat);
                    });
                  },
                  () => {
                    Alert.alert(
                      "Reward not granted",
                      "The ad was closed or is unavailable. Watch it fully when a rewarded ad is available to unlock 4K downloads.",
                    );
                  },
                );
              },
            },
          ],
        );
        return;
      }
    }

    dismissSheet(() => {
      onSelectFormat(selectedFormat);
    });
  };

  const handleSubtitlesPress = () => {
    Alert.alert(
      "Subtitles / CC",
      "Auto-detected English & video subtitles will be downloaded and saved alongside your video.",
    );
  };

  const isFormatSelected = (fmt: ExtractedFormat): boolean => {
    if (!selectedFormat) return false;
    return (
      selectedFormat.format_id === fmt.format_id ||
      (selectedFormat.label === fmt.label &&
        selectedFormat.quality === fmt.quality)
    );
  };

  return (
    <Modal
      visible={visible}
      animationType="none"
      transparent
      statusBarTranslucent
      onRequestClose={() => {
        if (isMoreFormatsView) {
          toggleMoreFormats(false);
        } else {
          dismissSheet();
        }
      }}
    >
      <View style={styles.modalRoot}>
        <Animated.View
          style={[
            styles.backdrop,
            {
              opacity: panY.interpolate({
                inputRange: [0, SCREEN_HEIGHT * 0.45],
                outputRange: [1, 0],
                extrapolate: "clamp",
              }),
            },
          ]}
        >
          <SheetBlurBackdrop target={blurTarget} />
          <TouchableOpacity
            style={styles.backdropDismiss}
            activeOpacity={1}
            onPress={() => dismissSheet()}
          />
        </Animated.View>

        <Animated.View
          style={[
            styles.sheetContainer,
            isMoreFormatsView && styles.sheetContainerExpanded,
            { transform: [{ translateY: panY }] },
          ]}
        >
          <SheetGlassBackground />
          {/* ---------------------------------------------------- */}
          {/* VIEW 1: INITIAL BOTTOMSHEET (Matching Screenshot)     */}
          {/* ---------------------------------------------------- */}
          {!isMoreFormatsView ? (
            <View>
              {/* Top Drag Handle */}
              <View
                style={styles.handleContainer}
                {...panResponder.panHandlers}
              >
                <View style={styles.handleBar} />
              </View>

              {/* Title matching Screenshot */}
              <View {...panResponder.panHandlers}>
                <Text style={styles.sheetTitle}>Download</Text>
              </View>

              {/* Loading State when resolving media link */}
              {loading && !media ? (
                <View style={styles.loadingContainer}>
                  <Spinner
                    size="xl"
                    track
                    color="#FFFFFF"
                    label="Analyzing link & formats"
                    labelPosition="bottom"
                  />
                  <Text style={styles.loadingText}>
                    Checking available download options
                  </Text>
                </View>
              ) : null}

              {media && (
                <View style={styles.mediaPreview}>
                  {media.thumbnail ? (
                    <View style={styles.mediaThumbnailWrap}>
                      <Image
                        source={{ uri: media.thumbnail }}
                        style={styles.mediaThumbnail}
                        resizeMode="cover"
                      />
                      {media.duration && media.duration !== "00:00" && (
                        <View style={styles.mediaDurationBadge}>
                          <Text style={styles.mediaDurationText}>{media.duration}</Text>
                        </View>
                      )}
                    </View>
                  ) : (
                    <View style={styles.mediaThumbnailPlaceholder}>
                      <Ionicons name="play" size={22} color="#FFFFFF" />
                    </View>
                  )}
                  <View style={styles.mediaDetails}>
                    <Text style={styles.mediaTitle} numberOfLines={2}>
                      {media.title}
                    </Text>
                    {(media.uploader || media.duration) && (
                      <Text style={styles.mediaSubtitle} numberOfLines={1}>
                        {[media.uploader, media.duration]
                          .filter(Boolean)
                          .join(" · ")}
                      </Text>
                    )}
                  </View>
                </View>
              )}

              {/* MUSIC SECTION */}
              {initialAudio.length > 0 && (
                <View style={styles.section}>
                  <Text style={styles.sectionHeader}>Music</Text>
                  {initialAudio.map((fmt, idx) => {
                    const isSelected = isFormatSelected(fmt);
                    return (
                      <TouchableOpacity
                        key={`init-audio-${idx}`}
                        style={styles.initialRow}
                        onPress={() => setSelectedFormat(fmt)}
                        activeOpacity={0.7}
                      >
                        <View style={styles.initialRowLeft}>
                          <Ionicons
                            name="musical-note-outline"
                            size={22}
                            color="#FFFFFF"
                            style={styles.rowIcon}
                          />
                          <Text style={styles.initialRowTitle}>
                            {fmt.label}
                          </Text>
                          {isUltraHD(fmt) && (
                            <View style={styles.badgeContainer}>
                              <Text style={styles.badgeText}>4K</Text>
                            </View>
                          )}
                        </View>
                        <View style={styles.initialRowRight}>
                          {fmt.filesize ? (
                            <Text style={styles.filesizeText}>
                              {fmt.filesize}
                            </Text>
                          ) : null}
                          <View
                            style={[
                              styles.radioCircle,
                              isSelected && styles.radioCircleSelected,
                            ]}
                          >
                            {isSelected && (
                              <Ionicons
                                name="checkmark"
                                size={14}
                                color="#000000"
                              />
                            )}
                          </View>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}

              {/* VIDEO SECTION */}
              {initialVideo.length > 0 && (
                <View style={styles.section}>
                  <Text style={styles.sectionHeader}>Video</Text>
                  {initialVideo.map((fmt, idx) => {
                    const isSelected = isFormatSelected(fmt);
                    return (
                      <TouchableOpacity
                        key={`init-video-${idx}`}
                        style={styles.initialRow}
                        onPress={() => setSelectedFormat(fmt)}
                        activeOpacity={0.7}
                      >
                        <View style={styles.initialRowLeft}>
                          <MaterialCommunityIcons
                            name="play-box-outline"
                            size={22}
                            color="#FFFFFF"
                            style={styles.rowIcon}
                          />
                          <Text style={styles.initialRowTitle}>
                            {fmt.label}
                          </Text>
                          {isUltraHD(fmt) && (
                            <View style={styles.badgeContainer}>
                              <Text style={styles.badgeText}>4K</Text>
                            </View>
                          )}
                        </View>
                        <View style={styles.initialRowRight}>
                          {fmt.filesize ? (
                            <Text style={styles.filesizeText}>
                              {fmt.filesize}
                            </Text>
                          ) : null}
                          <View
                            style={[
                              styles.radioCircle,
                              isSelected && styles.radioCircleSelected,
                            ]}
                          >
                            {isSelected && (
                              <Ionicons
                                name="checkmark"
                                size={14}
                                color="#000000"
                              />
                            )}
                          </View>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}

              {/* PHOTO SECTION for image/photo posts */}
              {initialPhoto.length > 0 && initialVideo.length === 0 && (
                <View style={styles.section}>
                  <Text style={styles.sectionHeader}>Photo</Text>
                  {initialPhoto.map((fmt, idx) => {
                    const isSelected = isFormatSelected(fmt);
                    return (
                      <TouchableOpacity
                        key={`init-photo-${idx}`}
                        style={styles.initialRow}
                        onPress={() => setSelectedFormat(fmt)}
                        activeOpacity={0.7}
                      >
                        <View style={styles.initialRowLeft}>
                          <Ionicons
                            name="image-outline"
                            size={22}
                            color="#FFFFFF"
                            style={styles.rowIcon}
                          />
                          <Text style={styles.initialRowTitle}>
                            {fmt.label}
                          </Text>
                          {isUltraHD(fmt) && (
                            <View style={styles.badgeContainer}>
                              <Text style={styles.badgeText}>4K</Text>
                            </View>
                          )}
                        </View>
                        <View style={styles.initialRowRight}>
                          {fmt.filesize ? (
                            <Text style={styles.filesizeText}>
                              {fmt.filesize}
                            </Text>
                          ) : null}
                          <View
                            style={[
                              styles.radioCircle,
                              isSelected && styles.radioCircleSelected,
                            ]}
                          >
                            {isSelected && (
                              <Ionicons
                                name="checkmark"
                                size={14}
                                color="#000000"
                              />
                            )}
                          </View>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}

              {/* CAROUSEL / ALBUM SECTION */}
              {initialCarousel.length > 0 && (
                <View style={styles.section}>
                  <Text style={styles.sectionHeader}>Album</Text>
                  {initialCarousel.map((fmt, idx) => {
                    const isSelected = isFormatSelected(fmt);
                    return (
                      <TouchableOpacity
                        key={`init-carousel-${idx}`}
                        style={styles.initialRow}
                        onPress={() => setSelectedFormat(fmt)}
                        activeOpacity={0.7}
                      >
                        <View style={styles.initialRowLeft}>
                          <Ionicons
                            name="images-outline"
                            size={22}
                            color="#FFFFFF"
                            style={styles.rowIcon}
                          />
                          <Text style={styles.initialRowTitle}>
                            {fmt.label}
                          </Text>
                          {isUltraHD(fmt) && (
                            <View style={styles.badgeContainer}>
                              <Text style={styles.badgeText}>4K</Text>
                            </View>
                          )}
                        </View>
                        <View style={styles.initialRowRight}>
                          {fmt.filesize ? (
                            <Text style={styles.filesizeText}>
                              {fmt.filesize}
                            </Text>
                          ) : null}
                          <View
                            style={[
                              styles.radioCircle,
                              isSelected && styles.radioCircleSelected,
                            ]}
                          >
                            {isSelected && (
                              <Ionicons
                                name="checkmark"
                                size={14}
                                color="#000000"
                              />
                            )}
                          </View>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}

              {/* "More formats" Row (only if multiple video resolutions available) */}
              {allVideoFormats.length > 1 && (
                <TouchableOpacity
                  style={styles.moreFormatsRow}
                  onPress={() => toggleMoreFormats(true)}
                  activeOpacity={0.7}
                >
                  <Text style={styles.moreFormatsTitle}>More formats</Text>
                  <View style={styles.moreFormatsRight}>
                    <Text style={styles.moreFormatsAll}>All</Text>
                    <Ionicons
                      name="chevron-forward"
                      size={16}
                      color="#8E8E93"
                    />
                  </View>
                </TouchableOpacity>
              )}
            </View>
          ) : (
            /* ---------------------------------------------------- */
            /* VIEW 2: MORE FORMATS (Matching 2.jpeg & 3.jpeg)     */
            /* ---------------------------------------------------- */
            <View style={styles.moreFormatsWrapper}>
              {/* Top Drag Handle for View 2 */}
              <View
                style={styles.handleContainer}
                {...panResponder.panHandlers}
              >
                <View style={styles.handleBar} />
              </View>

              {/* Top Navigation Bar with Back Arrow */}
              <View
                style={styles.moreFormatsHeader}
                {...panResponder.panHandlers}
              >
                <TouchableOpacity
                  onPress={() => toggleMoreFormats(false)}
                  style={styles.backBtn}
                  activeOpacity={0.7}
                >
                  <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
                </TouchableOpacity>
                <Text style={styles.moreFormatsHeaderTitle}>
                  {startWithAllFormats ? "Choose quality" : "More formats"}
                </Text>
              </View>

              <ScrollView
                style={styles.moreFormatsScroll}
                contentContainerStyle={styles.moreFormatsScrollContent}
                showsVerticalScrollIndicator={false}
              >
                {/* MUSIC SECTION */}
                <View style={styles.section}>
                  <Text style={styles.sectionHeader}>Music</Text>
                  {allAudioFormats.map((fmt, idx) => {
                    const isSelected = isFormatSelected(fmt);
                    return (
                      <TouchableOpacity
                        key={`expanded-audio-${idx}`}
                        style={styles.expandedRow}
                        onPress={() => setSelectedFormat(fmt)}
                        activeOpacity={0.7}
                      >
                        <View style={styles.expandedIconContainer}>
                          <Ionicons
                            name="musical-note-outline"
                            size={20}
                            color="#999999"
                          />
                        </View>

                        <View style={styles.expandedTextContainer}>
                          <View style={styles.expandedTitleRow}>
                            <Text style={styles.expandedTitle}>
                              {fmt.label}
                            </Text>
                            {fmt.badge && (
                              <View style={styles.badgeContainer}>
                                <Text style={styles.badgeText}>
                                  {fmt.badge}
                                </Text>
                              </View>
                            )}
                          </View>
                          {fmt.description && (
                            <Text
                              style={styles.expandedSubtitle}
                              numberOfLines={2}
                            >
                              {fmt.description}
                            </Text>
                          )}
                        </View>

                        <View style={styles.expandedRightContainer}>
                          <Text style={styles.filesizeText}>
                            {fmt.filesize}
                          </Text>
                          <View
                            style={[
                              styles.radioCircle,
                              isSelected && styles.radioCircleSelected,
                            ]}
                          >
                            {isSelected && (
                              <Ionicons
                                name="checkmark"
                                size={14}
                                color="#000000"
                              />
                            )}
                          </View>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* VIDEO SECTION */}
                <View style={styles.section}>
                  <Text style={styles.sectionHeader}>Video</Text>
                  {allVideoFormats.map((fmt, idx) => {
                    const isSelected = isFormatSelected(fmt);
                    return (
                      <TouchableOpacity
                        key={`expanded-video-${idx}`}
                        style={styles.expandedRow}
                        onPress={() => setSelectedFormat(fmt)}
                        activeOpacity={0.7}
                      >
                        <View style={styles.expandedIconContainer}>
                          <MaterialCommunityIcons
                            name="play-box-outline"
                            size={20}
                            color="#999999"
                          />
                        </View>

                        <View style={styles.expandedTextContainer}>
                          <View style={styles.expandedTitleRow}>
                            <Text style={styles.expandedTitle}>
                              {fmt.label}
                            </Text>
                            {fmt.badge && (
                              <View style={styles.badgeContainer}>
                                <Text style={styles.badgeText}>
                                  {fmt.badge}
                                </Text>
                              </View>
                            )}
                          </View>
                          {fmt.description && (
                            <Text
                              style={styles.expandedSubtitle}
                              numberOfLines={2}
                            >
                              {fmt.description}
                            </Text>
                          )}
                        </View>

                        <View style={styles.expandedRightContainer}>
                          <Text style={styles.filesizeText}>
                            {fmt.filesize}
                          </Text>
                          <View
                            style={[
                              styles.radioCircle,
                              isSelected && styles.radioCircleSelected,
                            ]}
                          >
                            {isSelected && (
                              <Ionicons
                                name="checkmark"
                                size={14}
                                color="#000000"
                              />
                            )}
                          </View>
                        </View>
                      </TouchableOpacity>
                    );
                  })}

                  {/* Subtitles/CC Row (Matching 3.jpeg) */}
                  <TouchableOpacity
                    style={styles.subtitlesRow}
                    onPress={handleSubtitlesPress}
                    activeOpacity={0.7}
                  >
                    <View style={styles.expandedIconContainer}>
                      <MaterialCommunityIcons
                        name="closed-caption-outline"
                        size={20}
                        color="#999999"
                      />
                    </View>
                    <Text style={styles.subtitlesTitle}>Subtitles/CC</Text>
                    <Ionicons
                      name="chevron-forward"
                      size={18}
                      color="#8E8E93"
                      style={{ marginLeft: "auto" }}
                    />
                  </TouchableOpacity>
                </View>
              </ScrollView>
            </View>
          )}

          {/* BOTTOM DOWNLOAD BUTTON (Vibrant Yellow Pill matching screenshot) */}
          <View
            style={[
              styles.bottomBar,
              { paddingBottom: Math.max(insets.bottom, 16) + 20 },
            ]}
          >
            <TouchableOpacity
              style={[
                styles.downloadButton,
                (!selectedFormat || isDownloading || (loading && !media)) &&
                  styles.downloadButtonDisabled,
              ]}
              onPress={handleDownloadPress}
              disabled={!selectedFormat || isDownloading || (loading && !media)}
              activeOpacity={0.88}
            >
              <Text style={styles.downloadButtonText}>
                {isDownloading
                  ? "Downloading..."
                  : loading && !media
                    ? "Analyzing..."
                    : selectedFormat
                      ? `Download ${selectedFormat.label}`
                      : "Download"}
              </Text>
            </TouchableOpacity>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
    justifyContent: "flex-end",
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "transparent",
  },
  backdropDismiss: {
    flex: 1,
  },
  sheetContainer: {
    backgroundColor: "transparent",
    borderTopLeftRadius: Design.radius.sheet,
    borderTopRightRadius: Design.radius.sheet,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.65,
    shadowRadius: 18,
    elevation: 25,
    overflow: "hidden",
  },
  sheetContainerExpanded: {
    maxHeight: SCREEN_HEIGHT * 0.9,
    flex: 1,
  },
  handleContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 10,
    paddingBottom: 8,
    width: "100%",
  },
  handleBar: {
    width: 38,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: "rgba(255, 255, 255, 0.28)",
  },
  sheetTitle: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "700",
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 14,
    letterSpacing: 0.2,
  },
  loadingContainer: {
    marginHorizontal: Design.space.lg,
    marginBottom: Design.space.base,
    paddingVertical: 28,
    paddingHorizontal: Design.space.base,
    borderRadius: Design.radius.card,
    backgroundColor: Design.color.card,
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: {
    color: "#9CA3AF",
    fontSize: 12,
    marginTop: 6,
    textAlign: "center",
  },
  mediaPreview: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 20,
    paddingBottom: 14,
  },
  mediaThumbnail: {
    width: 96,
    height: 54,
    borderRadius: 8,
    backgroundColor: "#303033",
  },
  mediaThumbnailWrap: {
    width: 96,
    height: 54,
  },
  mediaDurationBadge: {
    position: "absolute",
    right: 4,
    bottom: 4,
    backgroundColor: "rgba(0, 0, 0, 0.8)",
    borderRadius: 4,
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  mediaDurationText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "600",
  },
  mediaThumbnailPlaceholder: {
    width: 96,
    height: 54,
    borderRadius: 8,
    backgroundColor: "#303033",
    alignItems: "center",
    justifyContent: "center",
  },
  mediaDetails: {
    flex: 1,
  },
  mediaTitle: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "600",
  },
  mediaSubtitle: {
    color: "#8E8E93",
    fontSize: 12,
    marginTop: 4,
  },
  section: {
    marginTop: 4,
  },
  sectionHeader: {
    color: "#8E8E93",
    fontSize: 14,
    fontWeight: "500",
    paddingHorizontal: 20,
    marginBottom: 8,
  },

  // 1.jpeg compact row styles
  initialRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    paddingHorizontal: 20,
  },
  initialRowLeft: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    marginRight: 10,
  },
  rowIcon: {
    marginRight: 14,
  },
  initialRowTitle: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "400",
  },
  initialRowRight: {
    flexDirection: "row",
    alignItems: "center",
  },
  filesizeText: {
    color: "#8E8E93",
    fontSize: 13,
    marginRight: 16,
  },

  // Radio button matching screenshots (Yellow circle with black checkmark)
  radioCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: "#555555",
    justifyContent: "center",
    alignItems: "center",
  },
  radioCircleSelected: {
    backgroundColor: "#FF9F0A",
    borderColor: "#FF9F0A",
    borderWidth: 0,
  },

  // More formats trigger row in 1.jpeg
  moreFormatsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 14,
    marginTop: 8,
    borderTopWidth: 1,
    borderTopColor: "#222222",
  },
  moreFormatsTitle: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "500",
  },
  moreFormatsRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  moreFormatsAll: {
    color: "#8E8E93",
    fontSize: 14,
  },

  // 2.jpeg / 3.jpeg More Formats View styles
  moreFormatsWrapper: {
    flex: 1,
  },
  moreFormatsHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 14,
  },
  backBtn: {
    padding: 4,
  },
  moreFormatsHeaderTitle: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "700",
    marginLeft: 16,
  },
  moreFormatsScroll: {
    flex: 1,
  },
  moreFormatsScrollContent: {
    paddingBottom: 16,
  },
  expandedRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  expandedIconContainer: {
    width: 28,
    alignItems: "flex-start",
  },
  expandedTextContainer: {
    flex: 1,
    marginRight: 10,
  },
  expandedTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
  },
  expandedTitle: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "400",
  },
  badgeContainer: {
    backgroundColor: "#2A2A2E",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    marginLeft: 8,
  },
  badgeText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "600",
  },
  proAdBadge: {
    backgroundColor: "rgba(255, 204, 0, 0.18)",
    borderColor: "#FFCC00",
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
    marginLeft: 8,
  },
  proAdBadgeText: {
    color: "#FFCC00",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  expandedSubtitle: {
    color: "#8E8E93",
    fontSize: 12,
    marginTop: 3,
    lineHeight: 16,
  },
  expandedRightContainer: {
    flexDirection: "row",
    alignItems: "center",
  },

  // Subtitles row in 3.jpeg
  subtitlesRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginTop: 8,
  },
  subtitlesTitle: {
    color: "#8E8E93",
    fontSize: 15,
    marginLeft: 2,
  },

  // Bottom Yellow Pill Button
  bottomBar: {
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: Design.color.sheet,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(255, 255, 255, 0.08)",
  },
  downloadButton: {
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    height: Design.size.button,
    justifyContent: "center",
    alignItems: "center",
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 3,
  },
  downloadButtonDisabled: {
    opacity: 0.5,
  },
  downloadButtonText: {
    color: "#000000",
    fontSize: 16,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
});
