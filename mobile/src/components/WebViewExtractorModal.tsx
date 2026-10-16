import React, { useRef, useState, useEffect } from "react";
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Animated,
} from "react-native";
import { WebView } from "react-native-webview";
import { Ionicons } from "@expo/vector-icons";
import { Colors } from "../theme/colors";
import { ExtractedMedia, ExtractedFormat } from "../services/api";

interface WebViewExtractorModalProps {
  visible: boolean;
  targetUrl: string;
  onClose: () => void;
  onExtracted: (media: ExtractedMedia) => void;
  onError: (errorMessage: string) => void;
}

const INJECTED_SCRAPER_JS = `
(function() {
  var sent = false;

  function reportMedia(payload) {
    if (sent) return;
    sent = true;
    if (window.ReactNativeWebView) {
      window.ReactNativeWebView.postMessage(JSON.stringify(payload));
    }
  }

  function scanMedia() {
    if (sent) return;

    // 1. Check OpenGraph / Twitter meta tags
    var ogVideo = document.querySelector('meta[property="og:video"]') ||
                  document.querySelector('meta[property="og:video:secure_url"]') ||
                  document.querySelector('meta[name="twitter:player:stream"]');
    var ogImage = document.querySelector('meta[property="og:image"]') ||
                  document.querySelector('meta[name="twitter:image"]');
    var ogTitle = document.querySelector('meta[property="og:title"]') ||
                  document.querySelector('title');

    var title = ogTitle ? (ogTitle.content || ogTitle.innerText || "Media Post") : document.title;
    var thumbnail = ogImage ? ogImage.content : null;

    if (ogVideo && ogVideo.content && ogVideo.content.startsWith('http')) {
      reportMedia({
        success: true,
        type: 'video',
        title: title,
        url: ogVideo.content,
        thumbnail: thumbnail
      });
      return;
    }

    // 2. Check HTML5 Video elements
    var videos = document.querySelectorAll('video');
    for (var i = 0; i < videos.length; i++) {
      var v = videos[i];
      var src = v.currentSrc || v.src;
      if (!src) {
        var sourceTag = v.querySelector('source');
        if (sourceTag && sourceTag.src) src = sourceTag.src;
      }
      if (src && src.startsWith('http') && !src.startsWith('blob:')) {
        reportMedia({
          success: true,
          type: 'video',
          title: title,
          url: src,
          thumbnail: thumbnail
        });
        return;
      }
    }

    // 3. Fallback to high-res photo if no video
    if (ogImage && ogImage.content && ogImage.content.startsWith('http')) {
      reportMedia({
        success: true,
        type: 'image',
        title: title,
        url: ogImage.content,
        thumbnail: thumbnail
      });
      return;
    }
  }

  // Hook XHR to capture dynamic JSON/media responses
  var origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function(method, url) {
    this.addEventListener('load', function() {
      try {
        if (typeof url === 'string' && (url.includes('.mp4') || url.includes('/video/'))) {
          scanMedia();
        }
      } catch(e) {}
    });
    origOpen.apply(this, arguments);
  };

  // Run scanner periodically as page renders
  var interval = setInterval(function() {
    scanMedia();
  }, 1000);

  setTimeout(function() {
    clearInterval(interval);
  }, 15000);

  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    scanMedia();
  } else {
    document.addEventListener('DOMContentLoaded', scanMedia);
  }
})();
true;
`;

export const WebViewExtractorModal: React.FC<WebViewExtractorModalProps> = ({
  visible,
  targetUrl,
  onClose,
  onExtracted,
  onError,
}) => {
  const [statusMessage, setStatusMessage] = useState("Connecting fallback engine...");
  const timerRef = useRef<any>(null);

  useEffect(() => {
    if (visible) {
      setStatusMessage("Extracting media stream...");
      timerRef.current = setTimeout(() => {
        onError("Fallback extractor timed out. The post may be strictly private or require login.");
        onClose();
      }, 18000);
    } else {
      if (timerRef.current) clearTimeout(timerRef.current);
    }
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [visible]);

  const handleMessage = (event: any) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data && data.success && data.url) {
        if (timerRef.current) clearTimeout(timerRef.current);
        onClose();

        const platform = targetUrl.includes("instagram")
          ? "instagram"
          : targetUrl.includes("facebook")
          ? "facebook"
          : targetUrl.includes("tiktok")
          ? "tiktok"
          : "generic";

        const format: ExtractedFormat = {
          format_id: "direct_stream",
          label: data.type === "image" ? "High Quality Photo" : "HD Video (Original)",
          quality: data.type === "image" ? "HD Photo" : "720p",
          ext: data.type === "image" ? "jpg" : "mp4",
          filesize: data.type === "image" ? "HD Image" : "HD Video",
          type: data.type === "image" ? "image" : "video",
          url: data.url,
          direct: true,
          requires_proxy: false,
          headers: {
            Referer: targetUrl,
            "User-Agent":
              "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
          },
        };

        const mediaResult: ExtractedMedia = {
          type: data.type === "image" ? "image" : "video",
          platform: platform,
          title: data.title || "Social Media Post",
          thumbnail: data.thumbnail || data.url,
          duration: data.type === "image" ? "Photo" : "Video",
          formats: [format],
        };

        onExtracted(mediaResult);
      }
    } catch {
      // Ignored
    }
  };

  if (!visible) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <ActivityIndicator size="small" color={Colors.primary} style={styles.spinner} />
              <Text style={styles.title}>SnapTube Fallback Engine</Text>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Ionicons name="close" size={20} color={Colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <Text style={styles.statusText}>{statusMessage}</Text>
          <Text style={styles.subText}>
            Server encountered an anti-bot challenge. Extracting directly through local client engine...
          </Text>

          <TouchableOpacity style={styles.cancelBtn} onPress={onClose}>
            <Text style={styles.cancelBtnText}>Cancel</Text>
          </TouchableOpacity>
        </View>

        {/* Hidden WebView running the scraper script */}
        <View style={styles.hiddenWebViewContainer}>
          <WebView
            source={{ uri: targetUrl }}
            userAgent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
            injectedJavaScript={INJECTED_SCRAPER_JS}
            onMessage={handleMessage}
            javaScriptEnabled={true}
            domStorageEnabled={true}
            mediaPlaybackRequiresUserAction={false}
            allowsInlineMediaPlayback={true}
            style={styles.hiddenWebView}
          />
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.75)",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  card: {
    width: "100%",
    backgroundColor: Colors.backgroundCard,
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: Colors.border,
    zIndex: 10,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  spinner: {
    marginRight: 10,
  },
  title: {
    fontSize: 16,
    fontWeight: "700",
    color: Colors.text,
  },
  statusText: {
    fontSize: 14,
    fontWeight: "600",
    color: Colors.primary,
    marginBottom: 6,
  },
  subText: {
    fontSize: 12,
    color: Colors.textSecondary,
    lineHeight: 18,
    marginBottom: 16,
  },
  cancelBtn: {
    alignSelf: "flex-end",
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: Colors.backgroundElevated,
  },
  cancelBtnText: {
    color: Colors.textSecondary,
    fontSize: 13,
    fontWeight: "600",
  },
  hiddenWebViewContainer: {
    width: 1,
    height: 1,
    opacity: 0,
    position: "absolute",
    bottom: -100,
  },
  hiddenWebView: {
    width: 1,
    height: 1,
  },
});
