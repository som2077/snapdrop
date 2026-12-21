import { Design } from "../theme/design";
import React, { useState, useEffect, useEffectEvent, useRef } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Image,
  ActivityIndicator,
  Alert,
  StyleSheet,
  StatusBar,
  AppState,
  Platform,
  useWindowDimensions,
  NativeSyntheticEvent,
  NativeScrollEvent,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import * as Linking from "expo-linking";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import Svg, { Path } from "react-native-svg";
import { ApiService, ExtractedMedia, ExtractedFormat } from "../services/api";
import { DownloadManager } from "../services/downloadManager";
import { LocalMedia } from "../services/localMedia";
import { StorageService, SiteItem, DownloadItem } from "../services/storage";
import { FormatPickerModal } from "../components/FormatPickerModal";
import { WebViewExtractorModal } from "../components/WebViewExtractorModal";
import { SocialBrowserModal } from "../components/SocialBrowserModal";
import { AppBottomSheet } from "../components/AppBottomSheet";
import { SecurityValidator } from "../services/securityValidator";
import { extractSupportedMediaUrl } from "../utils/sharedUrl";
import {
  evaluateClipboardLink,
  type ClipboardLinkRecord,
} from "../utils/clipboardAutoDetect";
import { AdService } from "../services/adService";
import { Colors } from "../theme/colors";
import { LinearGradient } from "expo-linear-gradient";
import { useFonts } from "expo-font";
import { NavbarBlurTarget } from "../components/NavbarGlass";
import { StandaloneTabBar } from "../components/CustomTabBar";
import { HistoryContent } from "./history";
import { SettingsContent } from "./settings";
import { SearchBar } from "@/components/ui/search-bar";
import { Button } from "@/components/ui/button";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Sharing from "expo-sharing";

type ScreenView = "home" | "search" | "sites";

const DEFAULT_SITES: SiteItem[] = [
  {
    id: "youtube",
    name: "YouTube",
    url: "https://m.youtube.com/",
    icon: "youtube",
    color: "#FF0000",
  },
  {
    id: "instagram",
    name: "Instagram",
    url: "https://www.instagram.com/",
    icon: "instagram",
    color: "#E1306C",
  },
  {
    id: "facebook",
    name: "Facebook",
    url: "https://m.facebook.com/",
    icon: "facebook",
    color: "#1877F2",
  },
  {
    id: "tiktok",
    name: "TikTok",
    url: "https://www.tiktok.com/",
    icon: "tiktok",
    color: "#000000",
  },
  {
    id: "whatsapp",
    name: "Status Saver",
    url: "intent://whatsapp#status",
    icon: "whatsapp",
    color: "#25D366",
  },
  {
    id: "twitter",
    name: "Twitter/X",
    url: "https://x.com/",
    icon: "twitter",
    color: "#000000",
  },
];

const HOT_SEARCHES = [
  "Punjabi song",
  "Full Movie 2025 Hindi",
  "Trending Reels",
  "Lo-Fi Chill Beats",
  "Status Video",
];

const SOCIAL_ICONS: Record<string, any> = {
  youtube: require("../../assets/icons/youtube.png"),
  instagram: require("../../assets/icons/instagram.png"),
  facebook: require("../../assets/icons/facebook.png"),
  tiktok: require("../../assets/icons/tiktok.png"),
  whatsapp: require("../../assets/icons/whatsapp.png"),
  twitter: require("../../assets/icons/twitter.png"),
};

function getSocialIcon(site: SiteItem) {
  const id = (site.id || "").toLowerCase();
  const name = (site.name || "").toLowerCase();

  if (id === "youtube" || name.includes("youtube")) return SOCIAL_ICONS.youtube;
  if (id === "instagram" || name.includes("instagram"))
    return SOCIAL_ICONS.instagram;
  if (id === "facebook" || name.includes("facebook"))
    return SOCIAL_ICONS.facebook;
  if (id === "tiktok" || name.includes("tiktok")) return SOCIAL_ICONS.tiktok;
  if (id === "whatsapp" || name.includes("whatsapp") || name.includes("status"))
    return SOCIAL_ICONS.whatsapp;
  if (
    id === "twitter" ||
    name.includes("twitter") ||
    name === "x" ||
    name.includes("twitter/x")
  )
    return SOCIAL_ICONS.twitter;

  return null;
}

// Read time only from event and asynchronous callbacks, never while rendering.
const eventTimestamp = () => Date.now();

function activityAge(createdAt: number, now: number) {
  const minutes = Math.max(0, Math.floor((now - createdAt) / 60000));
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

export default function DownloaderScreen() {
  const [brandFontLoaded] = useFonts({
    BricolageGrotesque: require("../../assets/fonts/BricolageGrotesque-Variable.ttf"),
  });
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const navbarBlurTarget = useRef<View>(null);
  const [currentView, setCurrentView] = useState<ScreenView>("home");
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [mediaData, setMediaData] = useState<ExtractedMedia | null>(null);
  const [formatModalVisible, setFormatModalVisible] = useState(false);
  const [openSharedQualityList, setOpenSharedQualityList] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [currentDownloadTitle, setCurrentDownloadTitle] = useState("");
  const [downloadSuccess, setDownloadSuccess] = useState<{
    title: string;
    message: string;
    showAd: boolean;
  } | null>(null);
  const [clipboardDetectedUrl, setClipboardDetectedUrl] = useState<
    string | null
  >(null);
  const lastProcessedUrl = useRef<string>("");
  const lastProcessedTime = useRef<number>(0);

  // Sites Management state (3.jpeg, 4.jpeg, 5.jpeg)
  const [sites, setSites] = useState<SiteItem[]>(DEFAULT_SITES);
  const [isEditSitesMode, setIsEditSitesMode] = useState(false);
  const [isAddSiteModalVisible, setIsAddSiteModalVisible] = useState(false);
  const [newSiteTitle, setNewSiteTitle] = useState("");
  const [newSiteUrl, setNewSiteUrl] = useState("");

  // In-App Social Media Browser state
  const [browserModalVisible, setBrowserModalVisible] = useState(false);
  const [browserTargetUrl, setBrowserTargetUrl] = useState("");
  const [browserSiteTitle, setBrowserSiteTitle] = useState("");
  const [browserSiteColor, setBrowserSiteColor] = useState("");

  const handleOpenSocialSite = (site: SiteItem) => {
    if (site.id === "whatsapp" || site.url.includes("whatsapp#status")) {
      router.push("/whatsapp");
      return;
    }
    setBrowserTargetUrl(site.url);
    setBrowserSiteTitle(site.name);
    setBrowserSiteColor(site.color || Colors.primary);
    setBrowserModalVisible(true);
  };

  const closeAddSiteSheet = (callback?: () => void) => {
    setIsAddSiteModalVisible(false);
    setNewSiteTitle("");
    setNewSiteUrl("");
    if (callback) callback();
  };

  const handlePasteToUrl = async () => {
    const text = await Clipboard.getStringAsync();
    if (text) {
      setNewSiteUrl(text.trim());
    }
  };

  // Carousel & Image download states
  const [downloadingItemIndex, setDownloadingItemIndex] = useState<
    number | null
  >(null);
  const [isDownloadingAll, setIsDownloadingAll] = useState(false);
  const [downloadAllProgress, setDownloadAllProgress] = useState({
    current: 0,
    total: 0,
  });
  const [selectedCarouselIndices, setSelectedCarouselIndices] = useState<
    Set<number>
  >(new Set());
  const [isCarouselSelectMode, setIsCarouselSelectMode] = useState(false);

  // Fallback in-app scraper state (SnapTube-style client extraction)
  const [fallbackUrl, setFallbackUrl] = useState<string>("");
  const [showFallbackModal, setShowFallbackModal] = useState(false);

  const routerParams = useLocalSearchParams<{
    fetchUrl?: string;
    text?: string;
    url?: string;
    shareId?: string;
    tab?: string;
  }>();

  const { width: screenWidth } = useWindowDimensions();
  const pagerRef = useRef<ScrollView>(null);
  const [activeTab, setActiveTab] = useState(0);
  const [librarySelecting, setLibrarySelecting] = useState(false);
  const [recentDownloads, setRecentDownloads] = useState<DownloadItem[]>([]);
  const [recentLoadedAt, setRecentLoadedAt] = useState(0);
  const [activityExpanded, setActivityExpanded] = useState(true);

  const onRecentDownloadsLoaded = useEffectEvent((items: DownloadItem[]) => {
    setRecentDownloads(
      items
        .filter((item) => !item.id.startsWith("sample_") && !!item.fileUri)
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 3),
    );
    setRecentLoadedAt(eventTimestamp());
  });

  const isProgrammaticScroll = useRef(false);

  const handleTabPress = (index: number) => {
    setActiveTab(index);
    isProgrammaticScroll.current = true;
    pagerRef.current?.scrollTo({
      x: index * screenWidth,
      animated: true,
    });
    setTimeout(() => {
      isProgrammaticScroll.current = false;
    }, 400);
  };

  const handlePagerScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (isProgrammaticScroll.current) return;
    const offsetX = e.nativeEvent.contentOffset.x;
    const pageIndex = Math.round(offsetX / screenWidth);
    if (pageIndex >= 0 && pageIndex <= 2 && pageIndex !== activeTab) {
      setActiveTab(pageIndex);
    }
  };

  const handlePagerMomentumEnd = (
    e: NativeSyntheticEvent<NativeScrollEvent>,
  ) => {
    isProgrammaticScroll.current = false;
    const offsetX = e.nativeEvent.contentOffset.x;
    const pageIndex = Math.round(offsetX / screenWidth);
    if (pageIndex >= 0 && pageIndex <= 2) {
      setActiveTab(pageIndex);
    }
  };

  const appStateRef = useRef(AppState.currentState);

  const handleIncomingUrl = ({ url: incomingUrl }: { url: string }) => {
    console.log("[SnapDrop] handleIncomingUrl event:", incomingUrl);
    if (incomingUrl) {
      if (incomingUrl.includes("://expo-sharing")) {
        const sharedText = Sharing.getSharedPayloads().find(
          (payload) =>
            payload.shareType === "text" || payload.shareType === "url",
        )?.value;
        if (sharedText) processSharedText(sharedText, eventTimestamp());
        return;
      }
      processSharedText(incomingUrl, eventTimestamp());
    }
  };

  const checkInitialIntent = async () => {
    try {
      const initialUrl = await Linking.getInitialURL();
      console.log("[SnapDrop] checkInitialIntent returned:", initialUrl);
      if (initialUrl) {
        processSharedText(initialUrl, eventTimestamp());
      }
    } catch (e) {
      console.warn("[SnapDrop] checkInitialIntent error:", e);
    }
  };

  /**
   * Extracts first valid http(s) URL from any shared text / deep-link.
   * Handles: raw URLs, deep-link query params, mixed text+URL, tracking params cleanup.
   */
  const processSharedText = (text: string, now: number) => {
    console.log("[SnapDrop] processSharedText called with text:", text);
    if (!text) return;

    const cleanUrl = extractSupportedMediaUrl(text);
    if (!cleanUrl) return;

    if (
      cleanUrl === lastProcessedUrl.current &&
      now - lastProcessedTime.current < 2000
    ) {
      return;
    }
    lastProcessedUrl.current = cleanUrl;
    lastProcessedTime.current = now;
    Sharing.clearSharedPayloads();

    // Navigate to home so the result card & format modal are visible
    setCurrentView("home");
    setUrl(cleanUrl);
    setFormatModalVisible(true);
    handleFetch(cleanUrl, true);
  };

  const clipboardRecordRef = useRef<ClipboardLinkRecord | null | undefined>(
    undefined,
  );
  const clipboardCheckInFlight = useRef(false);
  const extractionInFlight = useRef(false);
  const checkClipboard = async (clipboardChanged = false) => {
    if (AppState.currentState !== "active" || clipboardCheckInFlight.current)
      return;
    clipboardCheckInFlight.current = true;
    try {
      const settings = await StorageService.getSettings();
      if (!settings.autoDetectClipboard) return;
      const text = await Clipboard.getStringAsync();
      if (AppState.currentState !== "active") return;
      const cleanUrl = extractSupportedMediaUrl(text);
      const previous =
        clipboardRecordRef.current === undefined
          ? await StorageService.getClipboardLinkRecord()
          : clipboardRecordRef.current;
      const now = eventTimestamp();
      const copiedAt = await LocalMedia.clipboardTimestamp();
      const { record, shouldOpen } = evaluateClipboardLink(
        previous,
        cleanUrl,
        now,
        clipboardChanged,
        loading ||
          isDownloading ||
          formatModalVisible ||
          extractionInFlight.current,
        copiedAt ?? now,
      );
      clipboardRecordRef.current = record;
      if (record !== previous) {
        await StorageService.saveClipboardLinkRecord(record);
      }
      if (!cleanUrl) {
        setClipboardDetectedUrl(null);
        return;
      }
      if (
        !shouldOpen ||
        (cleanUrl === lastProcessedUrl.current &&
          now - lastProcessedTime.current < 2000)
      )
        return;
      lastProcessedUrl.current = cleanUrl;
      lastProcessedTime.current = now;
      setCurrentView("home");
      setUrl(cleanUrl);
      setClipboardDetectedUrl(null);
      void handleFetch(cleanUrl);
    } catch {
      // Clipboard permission can be denied by the operating system.
    } finally {
      clipboardCheckInFlight.current = false;
    }
  };

  const handleFetch = async (targetUrl?: string, fromShare = false) => {
    let toFetch = (targetUrl || url).trim();
    if (!toFetch) {
      Alert.alert(
        "Paste a Link",
        "Please paste a valid video or photo link to download.",
      );
      return;
    }

    // Auto-prefix https:// if link starts without protocol
    if (!toFetch.startsWith("http://") && !toFetch.startsWith("https://")) {
      if (toFetch.includes(".") && !toFetch.includes(" ")) {
        toFetch = `https://${toFetch}`;
        setUrl(toFetch);
      }
    }

    // Validate scheme, SSRF, host, and bounds using SecurityValidator
    const validation = SecurityValidator.validateIncomingUrl(toFetch);
    if (!validation.isValid || !validation.cleanUrl) {
      Alert.alert(
        "Invalid Link ⚠️",
        validation.error ||
          "Please enter a valid link from a supported platform.",
      );
      return;
    }
    toFetch = validation.cleanUrl;
    if (extractionInFlight.current) return;
    extractionInFlight.current = true;

    setLoading(true);
    setOpenSharedQualityList(fromShare);
    setMediaData(null);
    setFormatModalVisible(true);
    setClipboardDetectedUrl(null);
    setSelectedCarouselIndices(new Set());
    setIsCarouselSelectMode(false);

    console.log("[SnapDrop] handleFetch started for:", toFetch);
    try {
      const data = await ApiService.extractInfo(toFetch);
      console.log(
        "[SnapDrop] extractInfo succeeded, type:",
        data?.type,
        "formats:",
        data?.formats?.length,
      );
      setMediaData(data);
      // Open FormatPickerModal bottomsheet for all social media (video, photo, carousel, audio)
      setFormatModalVisible(true);
    } catch (error: any) {
      console.log("[SnapDrop] Media information unavailable:", error?.message);
      const msg = (error?.message || "").toLowerCase();
      // If error indicates login required, 403, or anti-bot challenge on supported sites, launch In-App WebView fallback
      if (
        (msg.includes("login") ||
          msg.includes("authentication") ||
          msg.includes("private") ||
          msg.includes("403") ||
          msg.includes("bot") ||
          msg.includes("could not extract") ||
          msg.includes("failed")) &&
        (toFetch.includes("instagram.com") ||
          toFetch.includes("facebook.com") ||
          toFetch.includes("tiktok.com") ||
          toFetch.includes("reddit.com") ||
          toFetch.includes("redd.it") ||
          toFetch.includes("pin.it") ||
          toFetch.includes("pinterest.com"))
      ) {
        setFormatModalVisible(false);
        setFallbackUrl(toFetch);
        setShowFallbackModal(true);
        return;
      }

      setFormatModalVisible(false);
      const needsSignIn = /sign in|login|authentication|confirm.*bot/i.test(
        msg,
      );
      Alert.alert(
        needsSignIn
          ? "YouTube link unavailable"
          : "Could not load download options",
        needsSignIn
          ? "YouTube requires sign-in for this request. You can try another public link or try again later."
          : "Download options could not be loaded. Check your connection and try again.",
        [{ text: "OK", style: "cancel" }],
      );
    } finally {
      extractionInFlight.current = false;
      setLoading(false);
    }
  };

  const handleCancelDownload = async () => {
    const wasCancelled = await DownloadManager.cancelCurrentDownload();
    setIsDownloading(false);
    setDownloadProgress(0);
    if (wasCancelled) {
      Alert.alert(
        "Download Cancelled",
        "Active download stopped and temporary files cleaned up.",
      );
    }
  };

  const closeDownloadSuccess = (viewDownloads = false) => {
    const shouldShowAd = downloadSuccess?.showAd && !viewDownloads;
    setDownloadSuccess(null);
    if (viewDownloads) {
      if (currentView === "home") {
        handleTabPress(1);
      } else {
        setCurrentView("home");
        requestAnimationFrame(() => handleTabPress(1));
      }
    }
    if (shouldShowAd) {
      setTimeout(() => AdService.showPostDownloadInterstitial(), 300);
    }
  };

  const startDownload = async (format: ExtractedFormat) => {
    if (!mediaData) return;
    setFormatModalVisible(false);
    setIsDownloading(true);
    setDownloadProgress(0);
    setCurrentDownloadTitle(mediaData.title);

    try {
      if (format.type === "image" && mediaData.type === "image") {
        await startDownloadSingleImage();
        return;
      }
      if (format.type === "image" && mediaData.type === "carousel") {
        await handleDownloadAllCarousel();
        return;
      }

      const downloadUrl = await ApiService.getDownloadUrl(
        format,
        mediaData.title,
      );
      const savedDownload = await DownloadManager.downloadMedia(
        downloadUrl,
        mediaData.title,
        format,
        mediaData.thumbnail,
        mediaData.platform,
        (progress) => {
          setDownloadProgress(Math.round(progress * 100));
        },
        url,
      );

      setDownloadSuccess({
        title: "Download complete",
        message: savedDownload.gallerySaved
          ? savedDownload.mediaType === "audio"
            ? "Saved to your device audio library and Downloads."
            : "Saved to Gallery and Downloads."
          : `Saved in the app's Downloads.${savedDownload.galleryError ? ` Device library save failed: ${savedDownload.galleryError}` : " Gallery saving is disabled."}`,
        showAd: true,
      });
    } catch (err: any) {
      if (err.message === "DOWNLOAD_CANCELLED") {
        return;
      }
      Alert.alert(
        "Download Error",
        err.message || "An error occurred while downloading.",
      );
    } finally {
      setIsDownloading(false);
      setDownloadProgress(0);
    }
  };

  const startDownloadSingleImage = async () => {
    if (!mediaData) return;
    const imgFormat = mediaData.formats?.find((f) => f.type === "image");
    const imgUrl = imgFormat?.url || mediaData.thumbnail;
    if (!imgUrl) {
      Alert.alert("Error", "No image URL available to download.");
      return;
    }

    setIsDownloading(true);
    setDownloadProgress(0);
    setCurrentDownloadTitle(mediaData.title);

    try {
      const savedImage = await DownloadManager.downloadImage(
        imgUrl,
        mediaData.title,
        mediaData.platform,
        (prog) => setDownloadProgress(Math.round(prog * 100)),
        url,
      );
      setDownloadSuccess({
        title: "Download complete",
        message: savedImage.gallerySaved
          ? "Photo saved to Gallery and Downloads."
          : `Photo saved in the app's Downloads.${savedImage.galleryError ? ` Gallery save failed: ${savedImage.galleryError}` : " Gallery saving is disabled."}`,
        showAd: true,
      });
    } catch (err: any) {
      if (err.message === "DOWNLOAD_CANCELLED") {
        return;
      }
      Alert.alert("Download Error", err.message || "Failed to download image.");
    } finally {
      setIsDownloading(false);
      setDownloadProgress(0);
    }
  };

  const toggleCarouselItemSelection = (index: number) => {
    setSelectedCarouselIndices((prev) => {
      const next = new Set(prev);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  };

  const handleToggleSelectAll = () => {
    if (!mediaData?.items) return;
    if (selectedCarouselIndices.size === mediaData.items.length) {
      setSelectedCarouselIndices(new Set());
    } else {
      setSelectedCarouselIndices(new Set(mediaData.items.map((_, i) => i)));
    }
  };

  const handleDownloadCarouselItem = async (item: any, index: number) => {
    if (!item?.url) return;
    setDownloadingItemIndex(index);
    try {
      if (item.type === "video") {
        const dummyFormat: ExtractedFormat = {
          format_id: "carousel_video",
          label: "HD Video",
          quality: "HD",
          ext: "mp4",
          filesize: "HD Video",
          type: "video",
          url: item.url,
          direct: true,
        };
        const streamUrl = await ApiService.getDownloadUrl(
          dummyFormat,
          item.title || `Item ${index + 1}`,
        );
        await DownloadManager.downloadMedia(
          streamUrl,
          item.title || `Item ${index + 1}`,
          dummyFormat,
          item.thumbnail || item.url,
          mediaData?.platform || "instagram",
          undefined,
          url,
        );
      } else {
        await DownloadManager.downloadImage(
          item.url,
          item.title || `Photo ${index + 1}`,
          mediaData?.platform || "instagram",
          undefined,
          url,
        );
      }
      setDownloadSuccess({
        title: "Item downloaded",
        message: `Saved item ${index + 1} to your Gallery.`,
        showAd: false,
      });
    } catch (e: any) {
      if (e.message === "DOWNLOAD_CANCELLED") return;
      Alert.alert(
        "Download Error",
        e.message || `Failed to download item ${index + 1}.`,
      );
    } finally {
      setDownloadingItemIndex(null);
    }
  };

  const handleDownloadSelectedCarousel = async () => {
    if (!mediaData?.items || mediaData.items.length === 0) return;
    const indices = Array.from(selectedCarouselIndices);
    if (indices.length === 0) {
      return handleDownloadAllCarousel();
    }

    setIsDownloadingAll(true);
    setDownloadAllProgress({ current: 0, total: indices.length });

    let successCount = 0;
    for (let step = 0; step < indices.length; step++) {
      const idx = indices[step];
      const item = mediaData.items[idx];
      setDownloadAllProgress({ current: step + 1, total: indices.length });
      try {
        if (item.type === "video") {
          const dummyFormat: ExtractedFormat = {
            format_id: `carousel_video_${idx}`,
            label: "HD Video",
            quality: "HD",
            ext: "mp4",
            filesize: "HD Video",
            type: "video",
            url: item.url,
            direct: true,
          };
          const streamUrl = await ApiService.getDownloadUrl(
            dummyFormat,
            item.title || `Item ${idx + 1}`,
          );
          await DownloadManager.downloadMedia(
            streamUrl,
            item.title || `Item ${idx + 1}`,
            dummyFormat,
            item.thumbnail || item.url,
            mediaData.platform || "instagram",
            undefined,
            url,
          );
        } else {
          await DownloadManager.downloadImage(
            item.url,
            item.title || `Photo ${idx + 1}`,
            mediaData.platform || "instagram",
            undefined,
            url,
          );
        }
        successCount++;
      } catch (err) {
        console.warn(`Error downloading selected item ${idx + 1}:`, err);
      }
    }

    setIsDownloadingAll(false);
    setDownloadSuccess({
      title: "Download finished",
      message: `Successfully saved ${successCount} of ${indices.length} selected items to Gallery.`,
      showAd: true,
    });
  };

  const handleDownloadAllCarousel = async () => {
    if (!mediaData?.items || mediaData.items.length === 0) return;
    const items = mediaData.items;
    setIsDownloadingAll(true);
    setDownloadAllProgress({ current: 0, total: items.length });

    let successCount = 0;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      setDownloadAllProgress({ current: i + 1, total: items.length });
      try {
        if (item.type === "video") {
          const dummyFormat: ExtractedFormat = {
            format_id: `carousel_video_${i}`,
            label: "HD Video",
            quality: "HD",
            ext: "mp4",
            filesize: "HD Video",
            type: "video",
            url: item.url,
            direct: true,
          };
          const streamUrl = await ApiService.getDownloadUrl(
            dummyFormat,
            item.title || `Item ${i + 1}`,
          );
          await DownloadManager.downloadMedia(
            streamUrl,
            item.title || `Item ${i + 1}`,
            dummyFormat,
            item.thumbnail || item.url,
            mediaData.platform || "instagram",
            undefined,
            url,
          );
        } else {
          await DownloadManager.downloadImage(
            item.url,
            item.title || `Photo ${i + 1}`,
            mediaData.platform || "instagram",
            undefined,
            url,
          );
        }
        successCount++;
      } catch (err) {
        console.warn(`Error downloading item ${i + 1}:`, err);
      }
    }

    setIsDownloadingAll(false);
    setDownloadSuccess({
      title: "Album download finished",
      message: `Successfully saved ${successCount} of ${items.length} items to Gallery.`,
      showAd: true,
    });
  };

  // Sites Add / Delete / Reset
  const handleAddNewSite = async () => {
    const trimmedTitle = newSiteTitle.trim();
    let trimmedUrl = newSiteUrl.trim();
    if (!trimmedTitle || !trimmedUrl) {
      Alert.alert(
        "Missing Fields",
        "Please enter both site title and address.",
      );
      return;
    }

    if (
      !trimmedUrl.startsWith("http://") &&
      !trimmedUrl.startsWith("https://")
    ) {
      trimmedUrl = `https://${trimmedUrl}`;
    }

    const newSite: SiteItem = {
      id: Date.now().toString(),
      name: trimmedTitle,
      url: trimmedUrl,
      icon: "globe-outline",
      color: Colors.primary,
    };

    const updated = [...sites, newSite];
    setSites(updated);
    await StorageService.saveSites(updated);
    closeAddSiteSheet();
  };

  const handleDeleteSite = async (id: string) => {
    const updated = sites.filter((s) => s.id !== id);
    setSites(updated);
    await StorageService.saveSites(updated);
  };

  const onTabParameter = useEffectEvent(handleTabPress);
  const onInitialIntent = useEffectEvent(checkInitialIntent);
  const onDeepLink = useEffectEvent(handleIncomingUrl);
  const onClipboardCheck = useEffectEvent(checkClipboard);
  const onSharedText = useEffectEvent(processSharedText);
  useEffect(() => {
    if (activeTab === 0 && currentView === "home") {
      void StorageService.getHistory().then(onRecentDownloadsLoaded);
    }
  }, [
    activeTab,
    currentView,
    isDownloading,
    isDownloadingAll,
    downloadingItemIndex,
  ]);

  useEffect(() => {
    if (routerParams.tab !== undefined) {
      const target = parseInt(routerParams.tab, 10);
      if (!isNaN(target) && target >= 0 && target <= 2) {
        const frame = requestAnimationFrame(() => onTabParameter(target));
        return () => cancelAnimationFrame(frame);
      }
    }
  }, [routerParams.tab]);

  useEffect(() => {
    StorageService.getSites().then(setSites);
    // Proactive background keep-alive to wake up Render server early
    ApiService.pingBackend().catch(() => {});
    onInitialIntent();

    const subscription = Linking.addEventListener("url", onDeepLink);

    const appStateSub = AppState.addEventListener("change", (nextAppState) => {
      const prev = appStateRef.current;
      appStateRef.current = nextAppState;
      if (nextAppState === "active" && prev !== "active") {
        void StorageService.getHistory().then(onRecentDownloadsLoaded);
        ApiService.pingBackend().catch(() => {});
        onClipboardCheck();
      }
    });

    const clipboardSubscription = Clipboard.addClipboardListener(() => {
      if (AppState.currentState === "active") void onClipboardCheck(true);
    });
    const clipboardFrame = requestAnimationFrame(() => {
      void onClipboardCheck();
    });

    return () => {
      subscription.remove();
      appStateSub.remove();
      clipboardSubscription.remove();
      cancelAnimationFrame(clipboardFrame);
    };
  }, []);

  useEffect(() => {
    const incoming =
      routerParams?.fetchUrl || routerParams?.text || routerParams?.url;
    if (incoming) {
      onSharedText(incoming, eventTimestamp());
    }
  }, [
    routerParams?.fetchUrl,
    routerParams?.text,
    routerParams?.url,
    routerParams?.shareId,
  ]);

  const downloadSuccessSheet = (
    <AppBottomSheet
      visible={downloadSuccess !== null}
      onClose={() => closeDownloadSuccess()}
      title={downloadSuccess?.title}
    >
      <View style={styles.downloadSuccessContent}>
        <View style={styles.downloadSuccessIcon}>
          <Ionicons name="checkmark" size={25} color="#000000" />
        </View>
        <Text style={styles.downloadSuccessMessage}>
          {downloadSuccess?.message}
        </Text>
        <TouchableOpacity
          style={styles.downloadSuccessPrimary}
          onPress={() => closeDownloadSuccess(true)}
          accessibilityRole="button"
          activeOpacity={0.8}
        >
          <Text style={styles.downloadSuccessPrimaryText}>View Downloads</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.downloadSuccessSecondary}
          onPress={() => closeDownloadSuccess()}
          accessibilityRole="button"
          activeOpacity={0.8}
        >
          <Text style={styles.downloadSuccessSecondaryText}>Done</Text>
        </TouchableOpacity>
      </View>
    </AppBottomSheet>
  );

  if (currentView === "sites") {
    return (
      <View style={styles.container}>
        <StatusBar
          barStyle="light-content"
          translucent={false}
          backgroundColor={Colors.background}
        />

        {/* Top Header Bar matching 3.jpeg */}
        <View style={styles.sitesHeader}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => {
              setIsEditSitesMode(false);
              setCurrentView("search");
            }}
          >
            <Ionicons name="arrow-back" size={24} color={Colors.text} />
          </TouchableOpacity>

          <Text style={styles.sitesHeaderTitle}>Sites</Text>

          <View style={styles.sitesHeaderActions}>
            <TouchableOpacity
              style={styles.sitesActionIcon}
              onPress={() => setIsEditSitesMode(!isEditSitesMode)}
            >
              <Ionicons
                name={isEditSitesMode ? "checkmark" : "trash-outline"}
                size={22}
                color={isEditSitesMode ? Colors.primary : Colors.text}
              />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.sitesActionIcon}
              onPress={() => setIsAddSiteModalVisible(true)}
            >
              <Ionicons name="add" size={26} color={Colors.text} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Sites List */}
        <ScrollView
          contentContainerStyle={styles.sitesListContent}
          showsVerticalScrollIndicator={false}
        >
          {sites.map((site) => {
            const iconSource = getSocialIcon(site);
            return (
              <TouchableOpacity
                key={site.id}
                style={styles.siteListItem}
                onPress={() => {
                  if (!isEditSitesMode) {
                    handleOpenSocialSite(site);
                  }
                }}
                activeOpacity={0.7}
              >
                {iconSource ? (
                  <Image
                    source={iconSource}
                    style={styles.siteListIconImg}
                    resizeMode="contain"
                  />
                ) : (
                  <View
                    style={[
                      styles.siteListIconBox,
                      {
                        backgroundColor:
                          site.color || Colors.backgroundElevated,
                      },
                    ]}
                  >
                    {site.isMci ? (
                      <MaterialCommunityIcons
                        name={site.icon as any}
                        size={22}
                        color="#ffffff"
                      />
                    ) : (
                      <Ionicons
                        name={site.icon as any}
                        size={22}
                        color="#ffffff"
                      />
                    )}
                  </View>
                )}

                <View style={styles.siteListTextCol}>
                  <Text style={styles.siteListName}>{site.name}</Text>
                  <Text style={styles.siteListUrl} numberOfLines={1}>
                    {site.url}
                  </Text>
                </View>

                {/* Delete (X) button matching 5.jpeg */}
                {isEditSitesMode && (
                  <TouchableOpacity
                    style={styles.siteDeleteBtn}
                    onPress={() => handleDeleteSite(site.id)}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    <Ionicons name="close-circle" size={22} color="#64748b" />
                  </TouchableOpacity>
                )}
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Add a new site Bottom Sheet (Industry Standard) */}
        <AppBottomSheet
          visible={isAddSiteModalVisible}
          onClose={() => closeAddSiteSheet()}
          title="Add Quick Link"
          avoidKeyboard
          rightAction={
            <TouchableOpacity
              onPress={() => closeAddSiteSheet()}
              style={styles.sheetCloseBtn}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons
                name="close-circle"
                size={22}
                color="rgba(255, 255, 255, 0.4)"
              />
            </TouchableOpacity>
          }
        >
          {/* Form Inputs */}
          <View style={styles.addSiteForm}>
            {/* Title Input */}
            <View style={styles.inputWrapper}>
              <Ionicons
                name="text-outline"
                size={18}
                color="#94A3B8"
                style={styles.inputIcon}
              />
              <TextInput
                style={styles.sheetTextInput}
                placeholder="Title (e.g. YouTube, TikTok)"
                placeholderTextColor="#64748B"
                value={newSiteTitle}
                onChangeText={setNewSiteTitle}
              />
            </View>

            {/* Web Address Input with Paste Button */}
            <View style={styles.inputWrapper}>
              <Ionicons
                name="globe-outline"
                size={18}
                color="#94A3B8"
                style={styles.inputIcon}
              />
              <TextInput
                style={[styles.sheetTextInput, { paddingRight: 70 }]}
                placeholder="Web address (e.g. youtube.com)"
                placeholderTextColor="#64748B"
                value={newSiteUrl}
                onChangeText={setNewSiteUrl}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <TouchableOpacity
                onPress={handlePasteToUrl}
                style={styles.pasteBtn}
                activeOpacity={0.7}
              >
                <Ionicons
                  name="clipboard-outline"
                  size={14}
                  color={Colors.primary}
                />
                <Text style={styles.pasteBtnText}>Paste</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Action Buttons */}
          <View style={styles.sheetActionsRow}>
            <TouchableOpacity
              onPress={() => closeAddSiteSheet()}
              style={styles.sheetCancelBtn}
              activeOpacity={0.7}
            >
              <Text style={styles.sheetCancelBtnText}>Cancel</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleAddNewSite}
              style={styles.sheetSubmitBtn}
              activeOpacity={0.88}
            >
              <Text style={styles.sheetSubmitBtnText}>Add Shortcut</Text>
            </TouchableOpacity>
          </View>
        </AppBottomSheet>
        {downloadSuccessSheet}
      </View>
    );
  }

  // ----------------------------------------------------
  // VIEW 2: SEARCH VIEW (2.jpeg)
  // ----------------------------------------------------
  if (currentView === "search") {
    return (
      <View style={styles.container}>
        <StatusBar
          barStyle="light-content"
          translucent={false}
          backgroundColor={Colors.background}
        />

        {/* Top Active Search Bar matching 2.jpeg */}
        <View style={styles.activeSearchBarRow}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => {
              setCurrentView("home");
            }}
          >
            <Ionicons name="arrow-back" size={24} color={Colors.text} />
          </TouchableOpacity>

          <SearchBar
            style={{ flex: 1 }}
            variant="filled"
            size="md"
            placeholder="Search or paste a media link"
            value={url}
            onChangeText={setUrl}
            autoFocus
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            showCancel={false}
            loading={loading}
            onSubmitEditing={() => handleFetch()}
          />
          <Button
            variant="accent"
            size="icon"
            pill
            accessibilityLabel="Fetch media"
            disabled={loading || !url.trim()}
            onPress={() => handleFetch()}
          >
            <Ionicons
              name="arrow-forward"
              size={20}
              color={Colors.primaryText}
            />
          </Button>
        </View>

        {/* Sleek inline loading strip for Search View */}
        {loading && (
          <View style={styles.inlineLoadingStrip}>
            <ActivityIndicator
              size="small"
              color="#FFC000"
              style={{ marginRight: 8 }}
            />
            <Text style={styles.inlineLoadingText}>
              Analyzing media in background...
            </Text>
            <TouchableOpacity
              onPress={() => setLoading(false)}
              style={styles.inlineCancelBtn}
            >
              <Text style={styles.inlineCancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        )}

        <ScrollView
          contentContainerStyle={styles.searchViewContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Hot Searches Section matching 2.jpeg */}
          <View style={styles.hotSearchesSection}>
            <Text style={styles.sectionHeading}>Hot Searches</Text>
            <View style={styles.hotChipsRow}>
              {HOT_SEARCHES.map((chip, idx) => (
                <TouchableOpacity
                  key={idx}
                  style={styles.hotChip}
                  onPress={() => {
                    setUrl(chip);
                    handleFetch(chip);
                  }}
                  activeOpacity={0.7}
                >
                  <Text style={styles.hotChipText}>{chip}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {/* View Sites Section matching 2.jpeg */}
          <View style={styles.viewSitesSection}>
            <Text style={styles.sectionHeading}>View sites</Text>
            <View style={styles.viewSitesRow}>
              {sites.slice(0, 4).map((site) => {
                const iconSource = getSocialIcon(site);
                return (
                  <TouchableOpacity
                    key={site.id}
                    style={styles.viewSiteCircleItem}
                    onPress={() => {
                      handleOpenSocialSite(site);
                    }}
                    activeOpacity={0.7}
                  >
                    {iconSource ? (
                      <Image
                        source={iconSource}
                        style={styles.viewSiteIconCircle}
                        resizeMode="contain"
                      />
                    ) : (
                      <View
                        style={[
                          styles.viewSiteIconCircle,
                          {
                            backgroundColor:
                              site.color || Colors.backgroundElevated,
                          },
                        ]}
                      >
                        <Ionicons
                          name="globe-outline"
                          size={22}
                          color="#ffffff"
                        />
                      </View>
                    )}
                    <Text style={styles.viewSiteLabel} numberOfLines={1}>
                      {site.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}

              {/* View all (Yellow Circle with 3 dots matching 2.jpeg) */}
              <TouchableOpacity
                style={styles.viewSiteCircleItem}
                onPress={() => setCurrentView("sites")}
                activeOpacity={0.7}
              >
                <View style={styles.viewSiteAllCircle}>
                  <Ionicons
                    name="ellipsis-horizontal"
                    size={22}
                    color="#000000"
                  />
                </View>
                <Text style={styles.viewSiteLabel}>View all</Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>

        {/* Format Picker Modal */}
        <FormatPickerModal
          visible={formatModalVisible}
          startWithAllFormats={openSharedQualityList}
          loading={loading}
          media={mediaData}
          onClose={() => {
            setFormatModalVisible(false);
          }}
          onSelectFormat={startDownload}
          isDownloading={isDownloading}
        />
        {downloadSuccessSheet}
      </View>
    );
  }

  // ----------------------------------------------------
  // VIEW 1: MAIN HOMESCREEN (1.jpeg)
  // ----------------------------------------------------
  return (
    <View style={styles.container}>
      <StatusBar
        barStyle="light-content"
        translucent
        backgroundColor="transparent"
      />

      {/* WhatsApp / Telegram-Style Real-time Horizontal Swipe Pager */}
      <NavbarBlurTarget ref={navbarBlurTarget} style={styles.pagerWrapper}>
        <ScrollView
          ref={pagerRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          bounces={false}
          directionalLockEnabled
          nestedScrollEnabled
          scrollEventThrottle={16}
          onScroll={handlePagerScroll}
          onMomentumScrollEnd={handlePagerMomentumEnd}
          style={styles.pagerScrollView}
          contentContainerStyle={{ width: screenWidth * 3 }}
        >
          {/* TAB 0: DOWNLOAD */}
          <View
            style={[
              styles.pagerPage,
              { width: screenWidth, backgroundColor: Design.color.homeCanvas },
            ]}
          >
            <View style={styles.simpleHome}>
              <View
                style={[styles.simpleHero, { paddingTop: insets.top + 12 }]}
              >
                <Image
                  source={require("../../assets/images/hero_banner.jpg")}
                  style={[
                    styles.simpleHeroImage,
                    { width: screenWidth, height: screenWidth * (1679 / 937) },
                  ]}
                  resizeMode="cover"
                />
                <LinearGradient
                  colors={[
                    "rgba(0,0,0,0.35)",
                    "rgba(0,0,0,0.5)",
                    Colors.background,
                  ]}
                  locations={[0, 0.55, 1]}
                  style={StyleSheet.absoluteFill}
                />
                <Text
                  style={[
                    styles.simpleTitle,
                    brandFontLoaded && { fontFamily: "BricolageGrotesque" },
                  ]}
                >
                  SnapDrop
                </Text>
                <SearchBar
                  style={styles.simpleSearchRow}
                  variant="default"
                  borderless
                  size="lg"
                  accent={Colors.primary}
                  showCancel={false}
                  accessibilityLabel="Media link or search"
                  placeholder="Search to download"
                  textColor="#FFFFFF"
                  fieldColor="#262626"
                  fieldBorderColor="rgba(255,255,255,0.45)"
                  fieldBorderWidth={0.5}
                  searchIconColor="#FFFFFF"
                  leadingIcon={
                    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
                      <Path
                        d="M12 3v13m0 0-5-5m5 5 5-5M4 21h16"
                        stroke="#FFFFFF"
                        strokeWidth={1.8}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </Svg>
                  }
                  value={url}
                  onChangeText={setUrl}
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="search"
                  onSubmitEditing={() => handleFetch()}
                  trailing={
                    <Button
                      variant="accent"
                      color="#262626"
                      size="icon"
                      pill
                      accessibilityLabel={
                        url.trim() ? "Find download formats" : "Open search"
                      }
                      onPress={() => {
                        if (url.trim()) handleFetch();
                        else setCurrentView("search");
                      }}
                    >
                      <View
                        style={{ flexDirection: "row", alignItems: "center" }}
                      >
                        <Ionicons
                          name="search-outline"
                          size={22}
                          color="#FFFFFF"
                        />
                      </View>
                    </Button>
                  }
                />
              </View>
            </View>
            <ScrollView
              contentContainerStyle={styles.homeScrollContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {recentDownloads.length > 0 && (
                <View style={styles.activitySection}>
                  <View style={styles.activityHeader}>
                    <TouchableOpacity
                      style={styles.activityHeadingButton}
                      onPress={() =>
                        setActivityExpanded((expanded) => !expanded)
                      }
                      accessibilityRole="button"
                      accessibilityLabel={
                        activityExpanded
                          ? "Collapse recent downloads"
                          : "Expand recent downloads"
                      }
                      activeOpacity={0.7}
                    >
                      <Text style={styles.activityHeading}>Activity</Text>
                      <Ionicons
                        name={activityExpanded ? "chevron-up" : "chevron-down"}
                        size={21}
                        color="#B8B8BC"
                      />
                    </TouchableOpacity>
                  </View>
                  <View
                    style={
                      activityExpanded
                        ? styles.activityList
                        : styles.activityStack
                    }
                  >
                    {!activityExpanded && (
                      <>
                        <View
                          pointerEvents="none"
                          style={[
                            styles.activityStackLayer,
                            styles.activityStackLayerBack,
                          ]}
                        />
                        <View
                          pointerEvents="none"
                          style={[
                            styles.activityStackLayer,
                            styles.activityStackLayerFront,
                          ]}
                        />
                      </>
                    )}
                    {(activityExpanded
                      ? recentDownloads
                      : recentDownloads.slice(0, 1)
                    ).map((item) => (
                      <TouchableOpacity
                        key={item.id}
                        style={styles.activityCard}
                        onPress={() => handleTabPress(1)}
                        accessibilityRole="button"
                        accessibilityLabel={`Open download: ${item.title}`}
                        activeOpacity={0.8}
                      >
                        {item.thumbnail ? (
                          <Image
                            source={{ uri: item.thumbnail }}
                            style={styles.activityThumbnail}
                          />
                        ) : (
                          <View
                            style={[
                              styles.activityThumbnail,
                              styles.activityThumbnailFallback,
                            ]}
                          >
                            <Ionicons
                              name={
                                item.mediaType === "audio"
                                  ? "musical-notes"
                                  : item.mediaType === "image"
                                    ? "image"
                                    : "play"
                              }
                              size={25}
                              color={Colors.primary}
                            />
                          </View>
                        )}
                        <View style={styles.activityTextColumn}>
                          <Text
                            style={styles.activityCardTitle}
                            numberOfLines={1}
                          >
                            {item.title}
                          </Text>
                          <Text
                            style={styles.activityCardSubtitle}
                            numberOfLines={1}
                          >
                            {[item.platform, item.quality, item.fileSize]
                              .filter(Boolean)
                              .join(" · ")}
                          </Text>
                        </View>
                        <View style={styles.activityCardEnd}>
                          <Ionicons
                            name="checkmark-circle-outline"
                            size={21}
                            color="#FFFFFF"
                          />
                          <Text style={styles.activityCardTime}>
                            {activityAge(item.createdAt, recentLoadedAt)}
                          </Text>
                        </View>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              )}

              {/* Clipboard Link Notification Banner */}
              {clipboardDetectedUrl && (
                <View style={styles.clipboardCard}>
                  <View style={styles.clipboardLeft}>
                    <Ionicons name="link" size={20} color={Colors.primary} />
                    <View style={{ marginLeft: 12, flex: 1 }}>
                      <Text style={styles.clipboardTitle}>
                        Link detected on clipboard
                      </Text>
                      <Text style={styles.clipboardUrl} numberOfLines={1}>
                        {clipboardDetectedUrl}
                      </Text>
                    </View>
                  </View>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    <TouchableOpacity
                      style={styles.clipboardFetchBtn}
                      onPress={() => {
                        const target = clipboardDetectedUrl;
                        setClipboardDetectedUrl(null);
                        setUrl(target);
                        handleFetch(target);
                      }}
                    >
                      <Text style={styles.clipboardFetchText}>Fetch</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={{ padding: 4 }}
                      onPress={() => setClipboardDetectedUrl(null)}
                    >
                      <Ionicons
                        name="close"
                        size={18}
                        color={Colors.textMuted}
                      />
                    </TouchableOpacity>
                  </View>
                </View>
              )}

              {/* Active Download Progress Banner */}
              {isDownloading && (
                <View style={styles.progressCard}>
                  <View style={styles.progressHeader}>
                    <View style={{ flex: 1, marginRight: 10 }}>
                      <Text style={styles.progressStatusLabel}>
                        DOWNLOADING FILE
                      </Text>
                      <Text style={styles.progressTitle} numberOfLines={1}>
                        {currentDownloadTitle}
                      </Text>
                    </View>
                    <View style={styles.progressRightRow}>
                      <Text style={styles.progressPercent}>
                        {downloadProgress}%
                      </Text>
                      <TouchableOpacity
                        style={styles.cancelDownloadBtn}
                        onPress={handleCancelDownload}
                        activeOpacity={0.7}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Ionicons
                          name="close-circle"
                          size={22}
                          color="#EF4444"
                        />
                      </TouchableOpacity>
                    </View>
                  </View>
                  <View style={styles.progressBarTrack}>
                    <View
                      style={[
                        styles.progressBarFill,
                        { width: `${downloadProgress}%` },
                      ]}
                    />
                  </View>
                  <View style={styles.progressFooterRow}>
                    <Text style={styles.progressFooterText}>
                      Saving to DCIM / SnapDrop Gallery...
                    </Text>
                    <TouchableOpacity
                      onPress={handleCancelDownload}
                      activeOpacity={0.7}
                    >
                      <Text style={styles.cancelDownloadText}>Cancel</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}

              {/* Non-blocking background processing banner */}
              {loading && (
                <View style={styles.backgroundLoadingCard}>
                  <ActivityIndicator
                    size="small"
                    color="#FFC000"
                    style={{ marginRight: 10 }}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.backgroundLoadingTitle}>
                      Processing link in background...
                    </Text>
                    <Text style={styles.backgroundLoadingUrl} numberOfLines={1}>
                      {url}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => setLoading(false)}
                    style={styles.backgroundCancelBtn}
                  >
                    <Ionicons name="close" size={18} color="#94A3B8" />
                  </TouchableOpacity>
                </View>
              )}

              {/* Media Preview Card */}
              {mediaData && (
                <View style={styles.previewCard}>
                  {mediaData.thumbnail && (
                    <View style={styles.previewThumbContainer}>
                      <Image
                        source={{ uri: mediaData.thumbnail }}
                        style={styles.previewThumb}
                      />
                      {mediaData.duration && (
                        <View style={styles.previewDurationBadge}>
                          <Text style={styles.previewDurationText}>
                            {mediaData.duration}
                          </Text>
                        </View>
                      )}
                    </View>
                  )}

                  <View style={styles.previewBody}>
                    <Text style={styles.previewTitle} numberOfLines={2}>
                      {mediaData.title}
                    </Text>
                    {mediaData.uploader && (
                      <Text style={styles.previewUploader}>
                        By {mediaData.uploader}
                      </Text>
                    )}

                    {mediaData.type === "video" && (
                      <TouchableOpacity
                        style={styles.chooseFormatBtn}
                        onPress={() => setFormatModalVisible(true)}
                        activeOpacity={0.85}
                      >
                        <Ionicons
                          name="options-outline"
                          size={18}
                          color={Colors.primaryText}
                          style={{ marginRight: 8 }}
                        />
                        <Text style={styles.chooseFormatBtnText}>
                          Select Formats & Download
                        </Text>
                      </TouchableOpacity>
                    )}

                    {mediaData.type === "image" && (
                      <TouchableOpacity
                        style={styles.chooseFormatBtn}
                        onPress={startDownloadSingleImage}
                        activeOpacity={0.85}
                        disabled={isDownloading}
                      >
                        <Ionicons
                          name="image-outline"
                          size={18}
                          color={Colors.primaryText}
                          style={{ marginRight: 8 }}
                        />
                        <Text style={styles.chooseFormatBtnText}>
                          {isDownloading
                            ? `Downloading... ${downloadProgress}%`
                            : "Download HD Photo"}
                        </Text>
                      </TouchableOpacity>
                    )}

                    {mediaData.type === "carousel" && (
                      <View style={styles.carouselContainer}>
                        <View style={styles.carouselHeaderRow}>
                          <View style={styles.carouselHeaderLeft}>
                            <Text style={styles.carouselHeaderText}>
                              📸 Album ({mediaData.items?.length || 0})
                            </Text>
                            <TouchableOpacity
                              style={styles.selectModeBtn}
                              onPress={() =>
                                setIsCarouselSelectMode(!isCarouselSelectMode)
                              }
                              activeOpacity={0.7}
                            >
                              <Text style={styles.selectModeBtnText}>
                                {isCarouselSelectMode ? "Done" : "Select"}
                              </Text>
                            </TouchableOpacity>
                          </View>

                          <View style={styles.carouselHeaderActions}>
                            {isCarouselSelectMode && (
                              <TouchableOpacity
                                style={styles.selectAllBtn}
                                onPress={handleToggleSelectAll}
                                activeOpacity={0.7}
                              >
                                <Text style={styles.selectAllBtnText}>
                                  {selectedCarouselIndices.size ===
                                  (mediaData.items?.length || 0)
                                    ? "Deselect"
                                    : "Select All"}
                                </Text>
                              </TouchableOpacity>
                            )}

                            <TouchableOpacity
                              style={[
                                styles.downloadAllBtn,
                                isCarouselSelectMode &&
                                  selectedCarouselIndices.size > 0 &&
                                  styles.downloadSelectedActiveBtn,
                              ]}
                              onPress={
                                isCarouselSelectMode &&
                                selectedCarouselIndices.size > 0
                                  ? handleDownloadSelectedCarousel
                                  : handleDownloadAllCarousel
                              }
                              disabled={isDownloadingAll}
                              activeOpacity={0.8}
                            >
                              <Ionicons
                                name="cloud-download-outline"
                                size={15}
                                color="#FFF"
                                style={{ marginRight: 5 }}
                              />
                              <Text style={styles.downloadAllBtnText}>
                                {isDownloadingAll
                                  ? `Saving ${downloadAllProgress.current}/${downloadAllProgress.total}`
                                  : isCarouselSelectMode &&
                                      selectedCarouselIndices.size > 0
                                    ? `Save (${selectedCarouselIndices.size})`
                                    : "Download All"}
                              </Text>
                            </TouchableOpacity>
                          </View>
                        </View>

                        <ScrollView
                          horizontal
                          showsHorizontalScrollIndicator={false}
                          contentContainerStyle={styles.carouselList}
                        >
                          {mediaData.items?.map((item, idx) => {
                            const isSelected = selectedCarouselIndices.has(idx);
                            return (
                              <TouchableOpacity
                                key={item.id || idx}
                                style={[
                                  styles.carouselItemCard,
                                  isSelected && styles.carouselItemCardSelected,
                                ]}
                                activeOpacity={0.85}
                                onPress={() => {
                                  if (isCarouselSelectMode) {
                                    toggleCarouselItemSelection(idx);
                                  }
                                }}
                              >
                                <Image
                                  source={{ uri: item.thumbnail || item.url }}
                                  style={styles.carouselItemThumb}
                                />

                                {/* Checkbox overlay when select mode is active or item selected */}
                                {(isCarouselSelectMode || isSelected) && (
                                  <TouchableOpacity
                                    style={styles.carouselItemCheckbox}
                                    onPress={() =>
                                      toggleCarouselItemSelection(idx)
                                    }
                                    activeOpacity={0.7}
                                  >
                                    <Ionicons
                                      name={
                                        isSelected
                                          ? "checkbox"
                                          : "square-outline"
                                      }
                                      size={22}
                                      color={isSelected ? "#FFC000" : "#FFFFFF"}
                                    />
                                  </TouchableOpacity>
                                )}

                                <View style={styles.carouselItemBadge}>
                                  <Text style={styles.carouselItemBadgeText}>
                                    {item.type.toUpperCase()}
                                  </Text>
                                </View>

                                <TouchableOpacity
                                  style={styles.carouselItemDownloadBtn}
                                  onPress={() =>
                                    handleDownloadCarouselItem(item, idx)
                                  }
                                  disabled={
                                    downloadingItemIndex === idx ||
                                    isDownloadingAll
                                  }
                                >
                                  <Ionicons
                                    name="arrow-down-circle"
                                    size={16}
                                    color="#FFF"
                                    style={{ marginRight: 4 }}
                                  />
                                  <Text style={styles.carouselItemDownloadText}>
                                    {downloadingItemIndex === idx
                                      ? "Saving..."
                                      : "Save"}
                                  </Text>
                                </TouchableOpacity>
                              </TouchableOpacity>
                            );
                          })}
                        </ScrollView>
                      </View>
                    )}
                  </View>
                </View>
              )}
            </ScrollView>
          </View>

          {/* TAB 1: LIBRARY */}
          <View style={[styles.pagerPage, { width: screenWidth }]}>
            <HistoryContent
              embedded
              isActive={activeTab === 1}
              onSelectingChange={setLibrarySelecting}
              onGoToDownload={() => handleTabPress(0)}
            />
          </View>

          {/* TAB 2: SETTINGS */}
          <View style={[styles.pagerPage, { width: screenWidth }]}>
            <SettingsContent />
          </View>
        </ScrollView>
      </NavbarBlurTarget>

      {/* Standalone Tab Bar (Bottom Navbar) */}
      {!librarySelecting && (
        <StandaloneTabBar
          activeIndex={activeTab}
          onTabPress={handleTabPress}
          blurTarget={navbarBlurTarget}
        />
      )}

      {/* Format Selection Bottom Sheet Modal */}
      <FormatPickerModal
        blurTarget={navbarBlurTarget}
        visible={formatModalVisible}
        startWithAllFormats={openSharedQualityList}
        loading={loading}
        media={mediaData}
        onClose={() => {
          setFormatModalVisible(false);
        }}
        onSelectFormat={startDownload}
        isDownloading={isDownloading}
      />

      {downloadSuccessSheet}

      {/* SnapTube-Style Fallback In-App Extractor Modal */}
      <WebViewExtractorModal
        visible={showFallbackModal}
        targetUrl={fallbackUrl}
        onClose={() => setShowFallbackModal(false)}
        onExtracted={(extractedMedia) => {
          setMediaData(extractedMedia);
          setShowFallbackModal(false);
          if (extractedMedia.type === "video") {
            setFormatModalVisible(true);
          }
        }}
        onError={(errMsg) => {
          Alert.alert("Extraction Failed", errMsg);
        }}
      />

      {/* In-App Social Media Browser Modal */}
      <SocialBrowserModal
        visible={browserModalVisible}
        initialUrl={browserTargetUrl}
        siteTitle={browserSiteTitle}
        siteColor={browserSiteColor}
        onClose={() => setBrowserModalVisible(false)}
        onDownloadUrl={(detectedUrl) => {
          setUrl(detectedUrl);
          handleFetch(detectedUrl);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  downloadSuccessContent: {
    alignItems: "center",
    paddingTop: Design.space.md,
    gap: Design.space.base,
  },
  downloadSuccessIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  downloadSuccessMessage: {
    color: Colors.textSecondary,
    fontSize: 15,
    lineHeight: 22,
    textAlign: "center",
    marginBottom: Design.space.sm,
  },
  downloadSuccessPrimary: {
    width: "100%",
    minHeight: Design.size.button,
    borderRadius: Design.radius.pill,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  downloadSuccessPrimaryText: {
    color: "#000000",
    fontSize: 16,
    fontWeight: "700",
  },
  downloadSuccessSecondary: {
    minHeight: Design.size.touch,
    paddingHorizontal: Design.space.xl,
    alignItems: "center",
    justifyContent: "center",
  },
  downloadSuccessSecondaryText: {
    color: Colors.textSecondary,
    fontSize: 15,
    fontWeight: "600",
  },

  // ------------------------------------
  // Horizontal Pager Layout (WhatsApp / Telegram style)
  // ------------------------------------
  pagerWrapper: {
    flex: 1,
    overflow: "hidden",
  },
  pagerScrollView: {
    flex: 1,
  },
  pagerPage: {
    flex: 1,
    height: "100%",
  },

  // ------------------------------------
  // Hero Background Banner (1.jpeg)
  // ------------------------------------
  heroBackgroundContainer: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 420,
    overflow: "hidden",
  },
  heroBackgroundImage: {
    position: "absolute",
    top: 0,
    left: 0,
  },

  // ------------------------------------
  // Home Screen Layout
  // ------------------------------------
  simpleHome: { backgroundColor: Design.color.homeCanvas },
  simpleHero: {
    minHeight: 315,
    paddingHorizontal: 24,
    paddingBottom: 18,
    overflow: "hidden",
  },
  simpleHeroImage: {
    position: "absolute",
    top: 0,
    left: 0,
    opacity: 0.75,
  },
  simpleTabs: { flexDirection: "row", justifyContent: "center", gap: 22 },
  simpleTab: {
    paddingVertical: 10,
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  simpleTabActive: { borderBottomColor: "#000000" },
  simpleTabText: { color: "#999999", fontSize: 14, fontWeight: "700" },
  simpleTitle: {
    marginTop: 300,
    // marginBottom: 5/,
    color: "#FFFFFF",
    fontSize: 32,
    fontWeight: "800",
    textAlign: "center",
  },
  simpleSearchRow: {
    marginHorizontal: 6,
    marginTop: 15,
  },
  frontHeader: { paddingHorizontal: 16, paddingBottom: 14, gap: 12 },
  frontBrandRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  frontBrandIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Design.color.homeCanvas,
    alignItems: "center",
    justifyContent: "center",
  },
  frontTitle: { color: "#FFFFFF", fontSize: 22, fontWeight: "700" },
  frontSubtitle: { color: "#A3A3AD", fontSize: 13, lineHeight: 18 },
  frontLinkRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  frontNote: { color: "#888888", fontSize: 11 },
  frontDivider: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    marginTop: 10,
  },
  frontLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: "#242424",
  },
  homeScrollContent: {
    paddingBottom: 40,
  },
  activitySection: {
    paddingHorizontal: Design.space.base,
    paddingTop: Design.space.md,
    paddingBottom: Design.space.xl,
    gap: Design.space.md,
  },
  activityHeader: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 48,
  },
  activityHeadingButton: {
    minHeight: Design.size.touch,
    flexDirection: "row",
    alignItems: "center",
    gap: Design.space.sm,
  },
  activityHeading: {
    color: Colors.text,
    fontSize: 22,
    fontWeight: "700",
  },
  activityList: {
    gap: Design.space.sm,
  },
  activityStack: {
    position: "relative",
    paddingBottom: 14,
  },
  activityStackLayer: {
    position: "absolute",
    left: 12,
    right: 12,
    height: 82,
    borderRadius: 18,
    backgroundColor: "#303030",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
  },
  activityStackLayerBack: { top: 16, left: 24, right: 24 },
  activityStackLayerFront: { top: 8 },
  activityCard: {
    minHeight: 82,
    flexDirection: "row",
    alignItems: "center",
    gap: Design.space.md,
    paddingHorizontal: Design.space.md,
    paddingVertical: Design.space.sm,
    borderRadius: 18,
    backgroundColor: "#363636",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.12)",
  },
  activityThumbnail: {
    width: 58,
    height: 58,
    borderRadius: 12,
    backgroundColor: "#1D1D1D",
  },
  activityThumbnailFallback: {
    alignItems: "center",
    justifyContent: "center",
  },
  activityTextColumn: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  activityCardTitle: {
    color: Colors.text,
    fontSize: 15,
    fontWeight: "600",
  },
  activityCardSubtitle: {
    color: "#A5A5A8",
    fontSize: 13,
  },
  activityCardEnd: {
    minWidth: 32,
    alignItems: "center",
    gap: 8,
  },
  activityCardTime: {
    color: "#A5A5A8",
    fontSize: 12,
  },
  homeHeroSpacing: {
    height: Platform.OS === "ios" ? 150 : (StatusBar.currentHeight || 24) + 230,
  },
  homeIntro: {
    paddingHorizontal: 22,
    gap: 4,
    marginBottom: 12,
  },
  homeEyebrow: {
    color: Colors.primary,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 2,
  },
  homeSubtitle: {
    color: "#B7B7C0",
    fontSize: 15,
    lineHeight: 21,
  },
  homeLinkCard: {
    backgroundColor: "#111114",
    borderColor: "#303036",
  },
  linkCardLabel: {
    color: Colors.text,
    fontSize: 15,
    fontWeight: "600",
  },
  snapdropTitleContainer: {
    alignItems: "center",
    marginBottom: 10,
  },
  snapdropTitle: {
    fontSize: 38,
    fontWeight: "800",
    color: Colors.text,
    letterSpacing: -0.6,
    textAlign: "left",
  },
  searchBarWrapper: {
    paddingHorizontal: 16,
    marginTop: 8,
  },
  homeSearchPill: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.backgroundCard,
    height: 52,
    borderRadius: 26,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    paddingRight: 6,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 4,
  },
  homeSearchPlaceholder: {
    flex: 1,
    color: Colors.textSecondary,
    fontSize: 14.5,
    marginLeft: 10,
    fontWeight: "400",
  },
  homePasteBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.primaryMuted,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 18,
    marginRight: 4,
  },
  homePasteBtnText: {
    color: Colors.primary,
    fontSize: 12.5,
    fontWeight: "600",
  },
  homeSearchCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.primary,
    justifyContent: "center",
    alignItems: "center",
    marginLeft: 4,
    marginRight: 4,
  },
  quickPlatformsContainer: {
    marginTop: 18,
  },
  quickPlatformsScroll: {
    paddingHorizontal: 16,
    gap: 14,
  },
  quickPlatformItem: {
    alignItems: "center",
    width: 60,
  },
  quickPlatformIconSquircle: {
    width: 48,
    height: 48,
    borderRadius: Design.radius.sheet,
    backgroundColor: "#080808",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#242424",
    marginBottom: 6,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 2,
  },
  quickPlatformIconImg: {
    width: 28,
    height: 28,
  },
  quickPlatformLabel: {
    color: Colors.textSecondary,
    fontSize: 11,
    fontWeight: "500",
    textAlign: "center",
  },

  // ------------------------------------
  // Active Search View (Apple HIG Search View)
  // ------------------------------------
  activeSearchBarRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingTop: Platform.OS === "ios" ? 48 : StatusBar.currentHeight || 16,
    paddingBottom: 12,
    backgroundColor: Colors.background,
  },
  backBtn: {
    padding: 6,
    marginRight: 8,
  },
  activeSearchInputBox: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.backgroundCard,
    borderRadius: Design.radius.sheet,
    paddingHorizontal: 14,
    height: 46,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  activeSearchInput: {
    flex: 1,
    color: Colors.text,
    fontSize: 15,
    paddingVertical: 8,
  },
  clearSearchBtn: {
    padding: 4,
    marginRight: 4,
  },
  activeSearchSubmit: {
    padding: 6,
  },
  searchViewContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 40,
  },
  hotSearchesSection: {
    marginBottom: 28,
  },
  sectionHeading: {
    color: Colors.textSecondary,
    fontSize: 13,
    fontWeight: "600",
    letterSpacing: 0.5,
    marginBottom: 12,
    textTransform: "uppercase",
  },
  hotChipsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  hotChip: {
    backgroundColor: Colors.backgroundCard,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  hotChipText: {
    color: Colors.text,
    fontSize: 13,
    fontWeight: "500",
  },
  viewSitesSection: {
    marginTop: 8,
  },
  viewSitesRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 8,
  },
  viewSiteCircleItem: {
    alignItems: "center",
    width: 60,
  },
  viewSiteIconCircle: {
    width: 48,
    height: 48,
    borderRadius: Design.radius.sheet,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 8,
  },
  viewSiteAllCircle: {
    width: 48,
    height: 48,
    borderRadius: Design.radius.sheet,
    backgroundColor: "#FFC000",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 8,
  },
  viewSiteLabel: {
    color: "#94A3B8",
    fontSize: 12,
    fontWeight: "500",
    textAlign: "center",
  },

  // ------------------------------------
  // Sites Screen (3.jpeg, 4.jpeg, 5.jpeg)
  // ------------------------------------
  sitesHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingTop: Platform.OS === "ios" ? 44 : StatusBar.currentHeight || 12,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.divider,
  },
  sitesHeaderTitle: {
    flex: 1,
    color: "#FFFFFF",
    fontSize: 20,
    fontWeight: "800",
    marginLeft: 8,
  },
  sitesHeaderActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    marginRight: 6,
  },
  sitesActionIcon: {
    padding: 4,
  },
  sitesListContent: {
    paddingVertical: 12,
  },
  siteListItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  siteListIconImg: {
    width: 42,
    height: 42,
    borderRadius: 21,
    marginRight: 16,
  },
  siteListIconBox: {
    width: 42,
    height: 42,
    borderRadius: 21,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 16,
  },
  siteListTextCol: {
    flex: 1,
  },
  siteListName: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "600",
    marginBottom: 2,
  },
  siteListUrl: {
    color: "#64748B",
    fontSize: 12,
  },
  siteDeleteBtn: {
    padding: 6,
  },

  // ------------------------------------
  // Add Site Bottom Sheet (Industry Standard)
  // ------------------------------------
  addSiteModalRoot: {
    flex: 1,
    justifyContent: "flex-end",
  },
  addSiteBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0, 0, 0, 0.72)",
  },
  backdropDismiss: {
    flex: 1,
  },
  keyboardAvoid: {
    width: "100%",
  },
  addSiteSheet: {
    backgroundColor: Colors.backgroundCard,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 20,
    paddingTop: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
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
    width: 36,
    height: 4.5,
    borderRadius: 2.5,
    backgroundColor: "rgba(255, 255, 255, 0.28)",
  },
  addSiteHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingBottom: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.divider,
  },
  addSiteHeaderTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  addSiteIconBubble: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: Colors.primaryMuted,
    alignItems: "center",
    justifyContent: "center",
  },
  addSiteSheetTitle: {
    color: Colors.text,
    fontSize: 17,
    fontWeight: "700",
  },
  sheetCloseBtn: {
    padding: 2,
  },
  addSiteForm: {
    paddingTop: 16,
    gap: 14,
  },
  inputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.backgroundElevated,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    paddingHorizontal: 12,
    height: 48,
    position: "relative",
  },
  inputIcon: {
    marginRight: 10,
  },
  sheetTextInput: {
    flex: 1,
    color: Colors.text,
    fontSize: 14,
    height: "100%",
  },
  pasteBtn: {
    position: "absolute",
    right: 10,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.primaryMuted,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    gap: 4,
  },
  pasteBtnText: {
    color: Colors.primary,
    fontSize: 12,
    fontWeight: "700",
  },
  sheetActionsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 20,
    marginBottom: 8,
  },
  sheetCancelBtn: {
    flex: 1,
    height: 48,
    borderRadius: Design.radius.sheet,
    backgroundColor: Colors.backgroundElevated,
    alignItems: "center",
    justifyContent: "center",
  },
  sheetCancelBtnText: {
    color: Colors.textSecondary,
    fontSize: 14,
    fontWeight: "600",
  },
  sheetSubmitBtn: {
    flex: 1.5,
    height: 48,
    borderRadius: Design.radius.sheet,
    backgroundColor: Colors.primary,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 3,
  },
  sheetSubmitBtnText: {
    color: Colors.primaryText,
    fontSize: 14,
    fontWeight: "700",
    letterSpacing: 0.2,
  },

  // ------------------------------------
  // Shared Components (Clipboard, Progress, Preview)
  // ------------------------------------
  clipboardCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: Colors.backgroundCard,
    marginHorizontal: 16,
    marginTop: 12,
    padding: 10,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  clipboardLeft: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    marginRight: 10,
    marginLeft: 4,
  },
  clipboardTitle: {
    color: Colors.text,
    fontSize: 13.5,
    fontWeight: "600",
  },
  clipboardUrl: {
    color: Colors.textSecondary,
    fontSize: 11.5,
    marginTop: 2,
  },
  clipboardFetchBtn: {
    backgroundColor: Colors.primary,
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 20,
  },
  clipboardFetchText: {
    color: Colors.primaryText,
    fontSize: 13,
    fontWeight: "700",
  },
  progressCard: {
    backgroundColor: Colors.backgroundCard,
    marginHorizontal: 16,
    marginTop: 16,
    padding: 16,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  progressHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  progressStatusLabel: {
    color: Colors.primary,
    fontSize: 10.5,
    fontWeight: "700",
    letterSpacing: 0.8,
  },
  progressTitle: {
    color: Colors.text,
    fontSize: 14,
    fontWeight: "600",
    marginTop: 2,
  },
  progressPercent: {
    color: Colors.primary,
    fontSize: 17,
    fontWeight: "700",
  },
  progressRightRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  cancelDownloadBtn: {
    padding: 2,
  },
  progressBarTrack: {
    height: 5,
    backgroundColor: Colors.backgroundElevated,
    borderRadius: 2.5,
    marginVertical: 12,
    overflow: "hidden",
  },
  progressBarFill: {
    height: "100%",
    backgroundColor: Colors.primary,
    borderRadius: 2.5,
  },
  progressFooterRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  progressFooterText: {
    color: Colors.textSecondary,
    fontSize: 11.5,
  },
  cancelDownloadText: {
    color: Colors.danger,
    fontSize: 12,
    fontWeight: "600",
  },
  previewCard: {
    backgroundColor: Colors.backgroundCard,
    marginHorizontal: 16,
    marginTop: 20,
    borderRadius: 16,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  previewThumbContainer: {
    width: "100%",
    aspectRatio: 16 / 9,
    backgroundColor: "#000",
    position: "relative",
  },
  previewThumb: {
    width: "100%",
    height: "100%",
  },
  previewDurationBadge: {
    position: "absolute",
    bottom: 8,
    right: 8,
    backgroundColor: "rgba(0, 0, 0, 0.8)",
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  previewDurationText: {
    color: "#ffffff",
    fontSize: 11,
    fontWeight: "700",
  },
  previewBody: {
    padding: 16,
  },
  previewTitle: {
    color: Colors.text,
    fontSize: 15,
    fontWeight: "600",
    lineHeight: 20,
  },
  previewUploader: {
    color: Colors.textSecondary,
    fontSize: 12,
    marginTop: 4,
  },
  chooseFormatBtn: {
    backgroundColor: Colors.primary,
    borderRadius: Design.radius.sheet,
    height: 48,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    marginTop: 14,
  },
  chooseFormatBtnText: {
    color: Colors.primaryText,
    fontSize: 14,
    fontWeight: "700",
  },
  carouselContainer: {
    marginTop: 14,
  },
  carouselHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  carouselHeaderLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  selectModeBtn: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
  },
  selectModeBtnText: {
    color: "#FFC000",
    fontSize: 11,
    fontWeight: "700",
  },
  carouselHeaderActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  selectAllBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
  },
  selectAllBtnText: {
    color: "#94A3B8",
    fontSize: 11,
    fontWeight: "600",
  },
  carouselHeaderText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
  downloadAllBtn: {
    backgroundColor: "#2563EB",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  downloadSelectedActiveBtn: {
    backgroundColor: "#EAB308",
  },
  downloadAllBtnText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
  },
  carouselList: {
    paddingRight: 10,
    gap: 12,
  },
  carouselItemCard: {
    width: 130,
    backgroundColor: Colors.backgroundCard,
    borderRadius: 12,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    position: "relative",
  },
  carouselItemCardSelected: {
    borderWidth: 2,
    borderColor: Colors.primary,
  },
  carouselItemCheckbox: {
    position: "absolute",
    top: 6,
    right: 6,
    zIndex: 10,
    backgroundColor: "rgba(0, 0, 0, 0.6)",
    borderRadius: 6,
    padding: 2,
  },
  carouselItemThumb: {
    width: 130,
    height: 130,
    backgroundColor: Colors.backgroundInput,
  },
  carouselItemBadge: {
    position: "absolute",
    top: 6,
    left: 6,
    backgroundColor: "rgba(0,0,0,0.75)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  carouselItemBadgeText: {
    color: Colors.primary,
    fontSize: 10,
    fontWeight: "800",
  },
  carouselItemDownloadBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Colors.backgroundElevated,
    paddingVertical: 8,
  },
  carouselItemDownloadText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
  },

  // ------------------------------------
  // Non-blocking Background Loading UI
  // ------------------------------------
  inlineLoadingStrip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.primaryMuted,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  inlineLoadingText: {
    flex: 1,
    color: Colors.primary,
    fontSize: 13,
    fontWeight: "600",
  },
  inlineCancelBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: "rgba(255, 255, 255, 0.1)",
  },
  inlineCancelText: {
    color: "#CBD5E1",
    fontSize: 12,
    fontWeight: "600",
  },
  backgroundLoadingCard: {
    backgroundColor: Colors.backgroundElevated,
    borderRadius: 14,
    padding: 14,
    marginHorizontal: 16,
    marginTop: 10,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: Colors.borderActive,
    flexDirection: "row",
    alignItems: "center",
  },
  backgroundLoadingTitle: {
    color: "#FFC000",
    fontSize: 13,
    fontWeight: "700",
  },
  backgroundLoadingUrl: {
    color: "#94A3B8",
    fontSize: 11,
    marginTop: 2,
  },
  backgroundCancelBtn: {
    padding: 6,
    marginLeft: 8,
  },
});
