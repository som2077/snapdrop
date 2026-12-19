import React, { useRef, useState, useEffect, useMemo } from "react";
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Animated,
  Platform,
  StatusBar,
  BackHandler,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView, WebViewNavigation } from "react-native-webview";
import { Ionicons } from "@expo/vector-icons";
import { Colors } from "../theme/colors";

export interface SocialBrowserModalProps {
  visible: boolean;
  initialUrl: string;
  siteTitle: string;
  siteColor?: string;
  onClose: () => void;
  onDownloadUrl: (url: string) => void;
}

const INJECTED_VIDEO_LISTENER = `
(function() {
  function checkForMedia() {
    var hasVideo = document.querySelector('video') !== null;
    var ogVideo = document.querySelector('meta[property="og:video"]') !== null;
    if (hasVideo || ogVideo) {
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'MEDIA_PRESENT', href: window.location.href }));
      }
    }
  }
  document.addEventListener('play', checkForMedia, true);
  window.addEventListener('load', checkForMedia);
  setTimeout(checkForMedia, 2000);
  setTimeout(checkForMedia, 5000);
})();
true;
`;

export const SocialBrowserModal: React.FC<SocialBrowserModalProps> = ({
  visible,
  initialUrl,
  siteTitle,
  siteColor,
  onClose,
  onDownloadUrl,
}) => {
  const insets = useSafeAreaInsets();
  const webViewRef = useRef<WebView>(null);
  const [currentUrl, setCurrentUrl] = useState(initialUrl);
  const [canGoBack, setCanGoBack] = useState(false);
  const [canGoForward, setCanGoForward] = useState(false);
  const [loadingProgress, setLoadingProgress] = useState(0);
  const [hasMediaDetected, setHasMediaDetected] = useState(false);

  // Pulse animation for floating download button
  const pulseAnim = useState(() => new Animated.Value(1))[0];

  useEffect(() => {
    if (visible) {
      // Opening a different site resets browser navigation state.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCurrentUrl(initialUrl);
      setHasMediaDetected(false);
    }
  }, [visible, initialUrl, siteTitle]);

  // Android hardware back button handler
  useEffect(() => {
    if (!visible) return;
    const backAction = () => {
      if (canGoBack && webViewRef.current) {
        webViewRef.current.goBack();
        return true;
      }
      onClose();
      return true;
    };

    const backHandler = BackHandler.addEventListener(
      "hardwareBackPress",
      backAction,
    );

    return () => backHandler.remove();
  }, [visible, canGoBack, onClose]);

  // Start subtle pulsing when media is detected
  useEffect(() => {
    if (hasMediaDetected) {
      const pulse = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.12,
            duration: 800,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 800,
            useNativeDriver: true,
          }),
        ]),
      );
      pulse.start();
      return () => pulse.stop();
    } else {
      pulseAnim.setValue(1);
    }
  }, [hasMediaDetected, pulseAnim]);

  // Check if current URL matches known downloadable media patterns
  const isDownloadableUrl = useMemo(() => {
    if (!currentUrl) return false;
    return (
      /(?:watch\?v=|shorts\/|youtu\.be\/)/i.test(currentUrl) ||
      /(?:instagram\.com\/(?:p|reel|reels|tv)\/)/i.test(currentUrl) ||
      /(?:tiktok\.com\/.*\/video\/|vt\.tiktok\.com\/)/i.test(currentUrl) ||
      /(?:facebook\.com\/.*(?:videos|reel|watch)|fb\.watch)/i.test(
        currentUrl,
      ) ||
      /(?:(?:twitter|x)\.com\/.*\/status\/)/i.test(currentUrl) ||
      /(?:pin\.it\/|pinterest\.com\/pin\/)/i.test(currentUrl) ||
      /(?:reddit\.com\/r\/.*\/comments\/|v\.redd\.it)/i.test(currentUrl)
    );
  }, [currentUrl]);

  const handleNavigationStateChange = (navState: WebViewNavigation) => {
    setCanGoBack(navState.canGoBack);
    setCanGoForward(navState.canGoForward);
    if (navState.url) {
      setCurrentUrl(navState.url);
    }
  };

  const handleMessage = (event: any) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data && data.type === "MEDIA_PRESENT") {
        setHasMediaDetected(true);
      }
    } catch {
      // Ignore non-json messages
    }
  };

  const domainHost = useMemo(() => {
    try {
      const parsed = new URL(currentUrl || initialUrl);
      return parsed.hostname.replace(/^www\./, "");
    } catch {
      return siteTitle.toLowerCase();
    }
  }, [currentUrl, initialUrl, siteTitle]);

  const handleTriggerDownload = () => {
    const target = currentUrl || initialUrl;
    onDownloadUrl(target);
  };

  const shouldHighlightDownload = isDownloadableUrl || hasMediaDetected;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <View style={styles.container}>
        <StatusBar barStyle="light-content" backgroundColor="#171717" />

        {/* Browser Top Navigation Header matching 1.jpeg / iOS HIG */}
        <View
          style={[styles.header, { paddingTop: Math.max(insets.top, 14) + 6 }]}
        >
          <View style={styles.headerRow}>
            {/* Navigation back/forward */}
            <View style={styles.navButtonGroup}>
              <TouchableOpacity
                style={[
                  styles.headerIconBtn,
                  !canGoBack && styles.headerIconBtnDisabled,
                ]}
                onPress={() => webViewRef.current?.goBack()}
                disabled={!canGoBack}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons
                  name="chevron-back"
                  size={22}
                  color={canGoBack ? Colors.text : Colors.textMuted}
                />
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.headerIconBtn,
                  !canGoForward && styles.headerIconBtnDisabled,
                ]}
                onPress={() => webViewRef.current?.goForward()}
                disabled={!canGoForward}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons
                  name="chevron-forward"
                  size={22}
                  color={canGoForward ? Colors.text : Colors.textMuted}
                />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.headerIconBtn}
                onPress={() => webViewRef.current?.reload()}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="reload" size={18} color={Colors.text} />
              </TouchableOpacity>
            </View>

            {/* SSL & Domain Pill */}
            <View style={styles.urlPill}>
              <Ionicons
                name="lock-closed"
                size={12}
                color={Colors.systemGreen}
                style={{ marginRight: 5 }}
              />
              <Text style={styles.urlPillText} numberOfLines={1}>
                {domainHost}
              </Text>
            </View>

            {/* Close / Done Button */}
            <TouchableOpacity
              style={styles.doneBtn}
              onPress={onClose}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="close" size={22} color={Colors.text} />
            </TouchableOpacity>
          </View>

          {/* Loading Progress Bar */}
          {loadingProgress > 0 && loadingProgress < 1 && (
            <View style={styles.progressBarContainer}>
              <View
                style={[
                  styles.progressBarFill,
                  { width: `${Math.round(loadingProgress * 100)}%` },
                ]}
              />
            </View>
          )}
        </View>

        {/* In-App WebView */}
        <View style={styles.webContainer}>
          <WebView
            ref={webViewRef}
            source={{ uri: initialUrl }}
            onNavigationStateChange={handleNavigationStateChange}
            onLoadProgress={({ nativeEvent }) =>
              setLoadingProgress(nativeEvent.progress)
            }
            injectedJavaScript={INJECTED_VIDEO_LISTENER}
            onMessage={handleMessage}
            allowsInlineMediaPlayback={true}
            mediaPlaybackRequiresUserAction={false}
            javaScriptEnabled={true}
            domStorageEnabled={true}
            startInLoadingState={true}
            renderLoading={() => (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color={Colors.primary} />
                <Text style={styles.loadingText}>Opening {siteTitle}...</Text>
              </View>
            )}
            userAgent={
              Platform.OS === "ios"
                ? "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1"
                : "Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36"
            }
            style={styles.webView}
          />
        </View>

        {/* Floating One-Tap Downloader Button matching 2.jpeg accent */}
        <Animated.View
          style={[
            styles.floatingDownloadContainer,
            {
              bottom: Math.max(insets.bottom, 16) + 16,
              transform: [{ scale: pulseAnim }],
            },
          ]}
        >
          <TouchableOpacity
            style={[
              styles.floatingDownloadBtn,
              shouldHighlightDownload && styles.floatingDownloadBtnActive,
            ]}
            onPress={handleTriggerDownload}
            activeOpacity={0.85}
          >
            <Ionicons name="arrow-down" size={24} color="#000000" />
            {shouldHighlightDownload && (
              <Text style={styles.floatingDownloadLabel}>Download</Text>
            )}
          </TouchableOpacity>
        </Animated.View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#171717",
  },
  header: {
    backgroundColor: "#171717",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(255, 255, 255, 0.08)",
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingBottom: 10,
  },
  navButtonGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  headerIconBtn: {
    padding: 6,
    borderRadius: 8,
  },
  headerIconBtnDisabled: {
    opacity: 0.35,
  },
  urlPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#202022",
    marginHorizontal: 10,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255, 255, 255, 0.10)",
  },
  urlPillText: {
    color: Colors.text,
    fontSize: 12.5,
    fontWeight: "600",
  },
  doneBtn: {
    padding: 6,
    borderRadius: 8,
  },
  progressBarContainer: {
    height: 2.5,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    width: "100%",
  },
  progressBarFill: {
    height: 2.5,
    backgroundColor: Colors.primary,
  },
  webContainer: {
    flex: 1,
    backgroundColor: "#000000",
  },
  webView: {
    flex: 1,
    backgroundColor: "#000000",
  },
  loadingContainer: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "#171717",
    justifyContent: "center",
    alignItems: "center",
  },
  loadingText: {
    color: Colors.textSecondary,
    fontSize: 14,
    marginTop: 12,
    fontWeight: "500",
  },
  floatingDownloadContainer: {
    position: "absolute",
    right: 18,
    zIndex: 999,
  },
  floatingDownloadBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.primary,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderRadius: 30,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.45,
    shadowRadius: 10,
    elevation: 8,
    gap: 6,
  },
  floatingDownloadBtnActive: {
    backgroundColor: "#FFC107",
    borderWidth: 2,
    borderColor: "#FFFFFF",
  },
  floatingDownloadLabel: {
    color: "#000000",
    fontSize: 14,
    fontWeight: "800",
    letterSpacing: 0.2,
  },
});
