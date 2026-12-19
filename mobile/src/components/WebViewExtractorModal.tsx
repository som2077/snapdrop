import React, { useRef, useState, useEffect, useEffectEvent, useMemo } from "react";
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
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

const buildInjectedScraperJs = (isKnownVideo: boolean) => `
(function() {
  var sent = false;
  var scanCount = 0;
  var isKnownVideo = ${isKnownVideo ? "true" : "false"};

  function reportMedia(payload) {
    if (sent) return;
    sent = true;
    if (window.ReactNativeWebView) {
      window.ReactNativeWebView.postMessage(JSON.stringify(payload));
    }
  }

  function scanMedia() {
    if (sent) return;
    scanCount++;

    // 1. Check ld+json schema (Instagram VideoObject, TikTok, etc.)
    try {
      var ldScripts = document.querySelectorAll('script[type="application/ld+json"]');
      for (var j = 0; j < ldScripts.length; j++) {
        var content = ldScripts[j].innerText || ldScripts[j].textContent;
        if (content) {
          var parsed = JSON.parse(content);
          var videoObj = Array.isArray(parsed)
            ? parsed.find(function(x) { return x && (x['@type'] === 'VideoObject' || x.contentUrl); })
            : (parsed && parsed['@type'] === 'VideoObject' ? parsed : null);
          if (videoObj && videoObj.contentUrl && videoObj.contentUrl.startsWith('http')) {
            reportMedia({
              success: true,
              type: 'video',
              title: videoObj.name || videoObj.description || document.title,
              url: videoObj.contentUrl,
              thumbnail: videoObj.thumbnailUrl
            });
            return;
          }
        }
      }
    } catch(e) {}

    // 2. Check OpenGraph / Twitter meta tags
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

    // 3. Check Reddit shreddit-player
    var shreddit = document.querySelector('shreddit-player');
    if (shreddit) {
      var hls = shreddit.getAttribute('src');
      var pTitle = shreddit.getAttribute('post-title') || title;
      var pPoster = shreddit.getAttribute('poster') || thumbnail;
      if (hls && hls.startsWith('http')) {
        reportMedia({
          success: true,
          type: 'video',
          title: pTitle,
          url: hls,
          thumbnail: pPoster
        });
        return;
      }
    }

    // 4. Check HTML5 Video elements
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

    // 5. Fallback to high-res photo ONLY if URL is NOT a known video and we've waited multiple scans
    if (!isKnownVideo && scanCount >= 4) {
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
  }

  // Hook XHR to capture dynamic JSON/media streaming responses
  var origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function(method, url) {
    try {
      if (typeof url === 'string') {
        if (url.includes('.mp4') || (url.includes('cdninstagram.com') && url.includes('video')) || url.includes('HLSPlaylist.m3u8') || url.includes('v.redd.it')) {
          reportMedia({
            success: true,
            type: 'video',
            title: document.title,
            url: url,
            thumbnail: null
          });
        }
      }
    } catch(e) {}
    this.addEventListener('load', function() {
      scanMedia();
    });
    origOpen.apply(this, arguments);
  };

  // Hook window.fetch for modern web apps
  if (window.fetch) {
    var origFetch = window.fetch;
    window.fetch = function() {
      var args = arguments;
      var fetchUrl = typeof args[0] === 'string' ? args[0] : (args[0] && args[0].url ? args[0].url : '');
      if (fetchUrl && (fetchUrl.includes('.mp4') || (fetchUrl.includes('cdninstagram.com') && fetchUrl.includes('video')) || fetchUrl.includes('HLSPlaylist.m3u8') || fetchUrl.includes('v.redd.it'))) {
        reportMedia({
          success: true,
          type: 'video',
          title: document.title,
          url: fetchUrl,
          thumbnail: null
        });
      }
      return origFetch.apply(this, args).then(function(res) {
        scanMedia();
        return res;
      });
    };
  }

  // Periodic scanner
  var interval = setInterval(function() {
    scanMedia();
  }, 1000);

  setTimeout(function() {
    clearInterval(interval);
  }, 16000);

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
  const [statusMessage, setStatusMessage] = useState(
    "Connecting fallback engine...",
  );
  const timerRef = useRef<any>(null);

  const isKnownVideo = useMemo(() => {
    return /(?:\/reel\/|\/reels\/|\/tv\/|\/shorts\/|\/video\/|watch|\bv\.redd\.it\b|\bvt\.tiktok\.com\b|\/comments\/)/i.test(
      targetUrl,
    );
  }, [targetUrl]);

  const scraperJs = useMemo(() => {
    return buildInjectedScraperJs(isKnownVideo);
  }, [isKnownVideo]);

  const onTimeout = useEffectEvent(() => {
    onError("Fallback extractor timed out. The post may be strictly private or require login.");
    onClose();
  });

  useEffect(() => {
    if (visible) {
      // Each extraction attempt starts with a fresh status message.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStatusMessage(
        isKnownVideo
          ? "Extracting video stream..."
          : "Extracting media stream...",
      );
      timerRef.current = setTimeout(() => {
        onTimeout();
      }, 18000);
    } else {
      if (timerRef.current) clearTimeout(timerRef.current);
    }
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [visible, isKnownVideo]);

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
              : targetUrl.includes("reddit") || targetUrl.includes("redd.it")
                ? "reddit"
                : targetUrl.includes("pin")
                  ? "pinterest"
                  : "generic";

        const isHls =
          typeof data.url === "string" &&
          (data.url.includes(".m3u8") || data.url.includes("HLSPlaylist"));

        const format: ExtractedFormat = {
          format_id: "direct_stream",
          label:
            data.type === "image"
              ? "High Quality Photo"
              : "HD Video (Original)",
          quality: data.type === "image" ? "HD Photo" : "720p",
          ext: data.type === "image" ? "jpg" : "mp4",
          filesize: data.type === "image" ? "HD Image" : "HD Video",
          type: data.type === "image" ? "image" : "video",
          url: data.url,
          direct: !isHls,
          requires_proxy: isHls,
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
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <ActivityIndicator
                size="small"
                color={Colors.primary}
                style={styles.spinner}
              />
              <Text style={styles.title}>SnapTube Fallback Engine</Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="close" size={20} color={Colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <Text style={styles.statusText}>{statusMessage}</Text>
          <Text style={styles.subText}>
            Server encountered an anti-bot challenge. Extracting directly
            through local client engine...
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
            injectedJavaScript={scraperJs}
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
    maxWidth: 340,
    backgroundColor: Colors.backgroundCard,
    borderRadius: 20,
    padding: 22,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.45,
    shadowRadius: 16,
    elevation: 8,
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
    marginRight: 8,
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
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: "600",
    color: Colors.textMuted,
  },
  hiddenWebViewContainer: {
    width: 1,
    height: 1,
    opacity: 0.01,
    overflow: "hidden",
    position: "absolute",
    bottom: -100,
  },
  hiddenWebView: {
    width: 320,
    height: 320,
  },
});
