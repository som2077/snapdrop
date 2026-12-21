import React, { useRef, useEffect, useEffectEvent, useMemo } from "react";
import { View, StyleSheet } from "react-native";
import { WebView } from "react-native-webview";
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
    if (payload.type === 'video' && !payload.durationSeconds) {
      var video = document.querySelector('video');
      if (video && Number.isFinite(video.duration) && video.duration > 0) {
        payload.durationSeconds = video.duration;
      }
    }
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
              thumbnail: videoObj.thumbnailUrl,
              durationSeconds: typeof videoObj.duration === 'string' && /^PT(?:(\\d+)H)?(?:(\\d+)M)?(?:(\\d+(?:\\.\\d+)?)S)?$/.test(videoObj.duration)
                ? (function(parts) { return Number(parts[1] || 0) * 3600 + Number(parts[2] || 0) * 60 + Number(parts[3] || 0); })(videoObj.duration.match(/^PT(?:(\\d+)H)?(?:(\\d+)M)?(?:(\\d+(?:\\.\\d+)?)S)?$/))
                : undefined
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

/** Runs the fallback extractor without adding a second visible loading dialog. */
export const WebViewExtractorModal: React.FC<WebViewExtractorModalProps> = ({
  visible,
  targetUrl,
  onClose,
  onExtracted,
  onError,
}) => {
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

        const durationSeconds = Number(data.durationSeconds);
        const duration = Number.isFinite(durationSeconds) && durationSeconds > 0
          ? Math.floor(durationSeconds / 3600) > 0
            ? `${String(Math.floor(durationSeconds / 3600)).padStart(2, "0")}:${String(Math.floor(durationSeconds / 60) % 60).padStart(2, "0")}:${String(Math.floor(durationSeconds) % 60).padStart(2, "0")}`
            : `${String(Math.floor(durationSeconds / 60)).padStart(2, "0")}:${String(Math.floor(durationSeconds) % 60).padStart(2, "0")}`
          : undefined;
        const mediaResult: ExtractedMedia = {
          type: data.type === "image" ? "image" : "video",
          platform: platform,
          title: data.title || "Social Media Post",
          thumbnail: data.thumbnail || data.url,
          duration,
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
    <View pointerEvents="none" style={styles.hiddenWebViewContainer}>
      <WebView
        source={{ uri: targetUrl }}
        userAgent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
        injectedJavaScript={scraperJs}
        onMessage={handleMessage}
        javaScriptEnabled
        domStorageEnabled
        mediaPlaybackRequiresUserAction={false}
        allowsInlineMediaPlayback
        style={styles.hiddenWebView}
      />
    </View>
  );
};

const styles = StyleSheet.create({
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
