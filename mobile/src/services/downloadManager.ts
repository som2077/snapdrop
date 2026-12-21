import * as FileSystem from "expo-file-system/legacy";
import { StorageService, DownloadItem } from "./storage";
import { ExtractedFormat, ApiService } from "./api";
import { NotificationService } from "./notificationService";
import { SecurityValidator } from "./securityValidator";
import { saveMediaToGallery } from "./gallery";
import { LocalMedia } from "./localMedia";

export type ProgressCallback = (
  progress: number,
  receivedBytes: number,
  totalBytes: number,
) => void;

const MIN_VALID_FILE_SIZE = 512; // 512 bytes minimum (guards against empty files or 502 HTML error pages)
const MAX_PERMITTED_FILE_SIZE = 2 * 1024 * 1024 * 1024; // 2.0 GB maximum ceiling

function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 KB";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) {
    return `${(mb / 1024).toFixed(2)} GB`;
  } else if (mb >= 0.1) {
    return `${mb.toFixed(1)} MB`;
  }
  return `${Math.round(bytes / 1024)} KB`;
}

function parseFileSizeToBytes(sizeStr?: string): number {
  if (!sizeStr) return 0;
  const match = sizeStr.match(/([\d.]+)\s*(GB|MB|KB|B)/i);
  if (!match) return 0;
  const num = parseFloat(match[1]);
  const unit = match[2].toUpperCase();
  if (unit === "GB") return num * 1024 * 1024 * 1024;
  if (unit === "MB") return num * 1024 * 1024;
  if (unit === "KB") return num * 1024;
  return num;
}

async function downloadImageWithLimit(
  url: string,
  destination: string,
  onProgress?: ProgressCallback,
): Promise<FileSystem.FileSystemDownloadResult | undefined> {
  let exceededLimit = false;
  let transfer!: FileSystem.DownloadResumable;
  transfer = FileSystem.createDownloadResumable(
    url,
    destination,
    {},
    (event) => {
      if (event.totalBytesWritten > MAX_PERMITTED_FILE_SIZE) {
        exceededLimit = true;
        transfer.cancelAsync().catch(() => {});
        FileSystem.deleteAsync(destination, { idempotent: true }).catch(
          () => {},
        );
        return;
      }
      const total = event.totalBytesExpectedToWrite;
      onProgress?.(
        total > 0 ? event.totalBytesWritten / total : 0.8,
        event.totalBytesWritten,
        total,
      );
    },
  );
  activeDownloadResumable = transfer;
  try {
    const response = await transfer.downloadAsync();
    if (exceededLimit) {
      throw new Error("Image exceeds the 2 GB download limit.");
    }
    return response;
  } catch (error) {
    if (exceededLimit) {
      throw new Error("Image exceeds the 2 GB download limit.");
    }
    throw error;
  } finally {
    if (activeDownloadResumable === transfer) {
      activeDownloadResumable = null;
    }
  }
}

// Active download references for instant cancellation and cleanup
let activeDownloadResumable: FileSystem.DownloadResumable | null = null;
let activeLocalUri: string | null = null;
let isCancelledByUser = false;
let isDownloadInProgress = false;

export const DownloadManager = {
  /**
   * Cancel an in-progress download immediately and remove any partial file from device.
   */
  async cancelCurrentDownload(): Promise<boolean> {
    if (!activeDownloadResumable && !activeLocalUri) {
      return false;
    }
    isCancelledByUser = true;
    LocalMedia.cancel();
    try {
      if (activeDownloadResumable) {
        await activeDownloadResumable.cancelAsync();
      }
    } catch {
      // Ignore cancellation error
    }

    if (activeLocalUri) {
      try {
        await FileSystem.deleteAsync(activeLocalUri, { idempotent: true });
      } catch {
        // Ignore file delete error
      }
    }

    activeDownloadResumable = null;
    activeLocalUri = null;
    return true;
  },

  async downloadMedia(
    downloadUrl: string,
    title: string,
    format: ExtractedFormat,
    thumbnail?: string,
    platform: string = "generic",
    onProgress?: ProgressCallback,
    sourceUrl?: string,
    duration?: string,
  ): Promise<DownloadItem> {
    if (isDownloadInProgress) {
      throw new Error("Another download is already in progress. Please wait for it to finish.");
    }

    const isAudio = format.type === "audio";
    const ext = SecurityValidator.sanitizeExtension(
      format.ext,
      isAudio ? "audio" : "video",
    );
    const safeTitle = SecurityValidator.sanitizeFileName(
      title,
      isAudio ? "audio" : "video",
    );
    const fileName = `${safeTitle}_${Date.now()}.${ext}`;
    const localUri = `${FileSystem.documentDirectory}${fileName}`;

    const estimatedBytes = parseFileSizeToBytes(format.filesize);

    isDownloadInProgress = true;
    isCancelledByUser = false;
    activeLocalUri = localUri;

    const requestHeaders = format.headers || {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    };

    const runDownload = async (url: string) => {
      const resumable = FileSystem.createDownloadResumable(
        url,
        localUri,
        {
          headers: requestHeaders,
        },
        (downloadProgress) => {
          if (isCancelledByUser) return;
          const total = downloadProgress.totalBytesExpectedToWrite;
          const written = downloadProgress.totalBytesWritten;

          // Abort early if stream exceeds global safety quota
          if (written > MAX_PERMITTED_FILE_SIZE) {
            resumable.cancelAsync().catch(() => {});
            FileSystem.deleteAsync(localUri, { idempotent: true }).catch(
              () => {},
            );
            return;
          }

          let progress = 0;
          if (total > 0) {
            progress = written / total;
          } else if (estimatedBytes > 0) {
            progress = Math.min(0.96, written / estimatedBytes);
          } else {
            progress = Math.min(0.9, written / (15 * 1024 * 1024));
          }

          if (onProgress) {
            onProgress(progress, written, total > 0 ? total : estimatedBytes);
          }
        },
      );
      activeDownloadResumable = resumable;
      const response = await resumable.downloadAsync();
      if (response && (response.status < 200 || response.status >= 300)) {
        throw new Error(`Download server returned HTTP ${response.status}.`);
      }
      return response;
    };

    try {
      let result;
      try {
        const direct = format.url || format.video_url;
        // Server-extracted YouTube URLs may be bound to the server's IP.
        const serverTransportRequired = format.requires_proxy === true &&
          (platform === "youtube" || [format.url, format.video_url, format.audio_url].some(url => {
            if (!url) return false;
            try {
              const host = new URL(url).hostname;
              return host === "googlevideo.com" || host.endsWith(".googlevideo.com");
            } catch { return false; }
          }));
        const useLocalTransport = LocalMedia.available && !serverTransportRequired;
        const isManifest = (url: string) => /\.(m3u8|mpd)(?:[?#]|$)/i.test(url);
        if (
          useLocalTransport &&
          format.type === "video_mux" &&
          format.video_url &&
          format.audio_url &&
          !isManifest(format.video_url) &&
          !isManifest(format.audio_url)
        ) {
          const video = localUri + ".video.tmp";
          const audio = localUri + ".audio.tmp";
          try {
            await LocalMedia.download(
              format.video_url,
              video,
              requestHeaders,
              (p, w, t) => onProgress?.(p * 0.75, w, t),
            );
            await LocalMedia.download(
              format.audio_url,
              audio,
              requestHeaders,
              (p, w, t) => onProgress?.(0.75 + p * 0.2, w, t),
            );
            await LocalMedia.mux(video, audio, localUri);
            result = { uri: localUri, status: 200 };
          } finally {
            await FileSystem.deleteAsync(video, { idempotent: true }).catch(
              () => {},
            );
            await FileSystem.deleteAsync(audio, { idempotent: true }).catch(
              () => {},
            );
            if (isCancelledByUser) {
              await LocalMedia.removePartial(format.video_url);
              await LocalMedia.removePartial(format.audio_url);
            }
          }
        } else if (
          useLocalTransport &&
          direct &&
          /\.m3u8(?:[?#]|$)/i.test(direct) &&
          format.type === "video"
        ) {
          result = await LocalMedia.hls(
            direct,
            localUri,
            requestHeaders,
            onProgress,
          );
        } else if (
          useLocalTransport &&
          direct &&
          !isManifest(direct) &&
          (format.type === "video" ||
            (format.type === "audio" &&
              new RegExp(`\\.${ext}(?:[?#]|$)`, "i").test(direct)))
        ) {
          result = await LocalMedia.download(
            direct,
            localUri,
            requestHeaders,
            onProgress,
          );
        } else {
          result = await runDownload(downloadUrl);
        }
      } catch (directErr: any) {
        if (isCancelledByUser || directErr?.message === "DOWNLOAD_CANCELLED") {
          for (const url of [format.url, format.video_url, format.audio_url]) {
            if (url) await LocalMedia.removePartial(url);
          }
          throw directErr;
        }
        if (platform === "youtube" && downloadUrl.includes("/api/youtube/download")) {
          throw directErr;
        }
        // Direct download failed (CDN blocked or expired) -> fallback to server proxy
        const fallbackProxyUrl = await ApiService.getBackendProxyUrl(
          format,
          title,
        );
        if (
          fallbackProxyUrl &&
          (fallbackProxyUrl !== downloadUrl || LocalMedia.available)
        ) {
          result = await runDownload(fallbackProxyUrl);
        } else {
          throw directErr;
        }
      }

      if (isCancelledByUser) {
        throw new Error("DOWNLOAD_CANCELLED");
      }
      if (!result || !result.uri) {
        throw new Error("Download failed: No file URI received from server.");
      }

      // 1. Verify file size and physical existence on disk
      const fileInfo = await FileSystem.getInfoAsync(result.uri);
      if (
        !fileInfo.exists ||
        typeof fileInfo.size !== "number" ||
        fileInfo.size < MIN_VALID_FILE_SIZE
      ) {
        await FileSystem.deleteAsync(result.uri, { idempotent: true }).catch(
          () => {},
        );
        throw new Error("Downloaded file is empty or corrupted (size < 512B).");
      }

      if (fileInfo.size > MAX_PERMITTED_FILE_SIZE) {
        await FileSystem.deleteAsync(result.uri, { idempotent: true }).catch(
          () => {},
        );
        throw new Error(
          "Downloaded file exceeded maximum safe quota (2.0 GB).",
        );
      }

      // 2. Magic byte file integrity verification
      let headerBase64 = "";
      try {
        headerBase64 = await FileSystem.readAsStringAsync(result.uri, {
          encoding: FileSystem.EncodingType.Base64,
          length: 64,
          position: 0,
        });
      } catch {
        // In case slice reading is unsupported, proceed with size verification
      }

      if (headerBase64) {
        const integrity = SecurityValidator.verifyFileIntegrity(
          headerBase64,
          isAudio ? "audio" : "video",
        );
        if (!integrity.isValid) {
          await FileSystem.deleteAsync(result.uri, { idempotent: true }).catch(
            () => {},
          );
          throw new Error(
            integrity.error || "File signature does not match genuine media.",
          );
        }
      }

      // Complete progress to 100%
      if (onProgress) {
        onProgress(1.0, fileInfo.size, fileInfo.size);
      }

      const exactSizeStr = formatBytes(fileInfo.size);
      const settings = await StorageService.getSettings();

      const gallery = settings.saveToGallery
        ? await saveMediaToGallery(result.uri)
        : { gallerySaved: false };

      // Save to local download history with sourceUrl
      const historyItem: DownloadItem = {
        ...gallery,
        id: Date.now().toString(),
        title: title || (isAudio ? "Downloaded Audio" : "Downloaded Video"),
        thumbnail: thumbnail,
        platform: platform,
        quality: format.quality || (isAudio ? "MP3 Audio" : format.label),
        fileUri: result.uri,
        mediaType: isAudio ? "audio" : "video",
        fileSize: exactSizeStr,
        duration: duration && duration !== "00:00" ? duration : undefined,
        createdAt: Date.now(),
        sourceUrl: sourceUrl,
      };

      await StorageService.addHistoryItem(historyItem);

      // Trigger system tray notification
      NotificationService.notifyDownloadComplete(
        historyItem.title,
        result.uri,
        historyItem.gallerySaved,
      ).catch(() => {});

      return historyItem;
    } catch (err: any) {
      await FileSystem.deleteAsync(localUri, { idempotent: true }).catch(
        () => {},
      );
      if (isCancelledByUser || err.message === "DOWNLOAD_CANCELLED") {
        throw new Error("DOWNLOAD_CANCELLED");
      }
      throw err;
    } finally {
      activeDownloadResumable = null;
      activeLocalUri = null;
      isCancelledByUser = false;
      isDownloadInProgress = false;
    }
  },

  async downloadImage(
    imageUrl: string,
    title: string,
    platform: string = "instagram",
    onProgress?: ProgressCallback,
    sourceUrl?: string,
  ): Promise<DownloadItem> {
    if (isDownloadInProgress) {
      throw new Error("Another download is already in progress. Please wait for it to finish.");
    }

    const safeTitle = SecurityValidator.sanitizeFileName(title, "image");
    const sourceExtension = new URL(imageUrl).pathname.match(
      /\.(jpe?g|png|webp)$/i,
    )?.[1];
    const extension = SecurityValidator.sanitizeExtension(
      sourceExtension,
      "image",
    );
    const fileName = `${safeTitle}_${Date.now()}.${extension}`;
    const localUri = `${FileSystem.documentDirectory}${fileName}`;

    isDownloadInProgress = true;
    let downloadedUri: string | null = null;
    isCancelledByUser = false;
    activeLocalUri = localUri;

    try {
      // Prefer a direct device transfer; use the proxy when the CDN rejects it.
      if (LocalMedia.available) {
        try {
          const res = await LocalMedia.download(
            imageUrl,
            localUri,
            {},
            onProgress,
          );
          downloadedUri = res.uri;
        } catch (error) {
          if (isCancelledByUser) {
            await LocalMedia.removePartial(imageUrl);
            throw new Error("DOWNLOAD_CANCELLED");
          }
          if (error instanceof Error && /exceeds the 2 gb/i.test(error.message)) {
            throw error;
          }
        }
      }
      if (!downloadedUri)
        try {
          const proxyUrl = await ApiService.getStreamProxyUrl(
            imageUrl,
            fileName,
            "image",
          );
          const res = await downloadImageWithLimit(
            proxyUrl,
            localUri,
            onProgress,
          );
          if (res && res.status >= 200 && res.status < 300 && res.uri) {
            downloadedUri = res.uri;
            const info = await FileSystem.getInfoAsync(downloadedUri);
            if (
              !info.exists ||
              typeof info.size !== "number" ||
              info.size < MIN_VALID_FILE_SIZE
            ) {
              throw new Error("Image proxy returned an empty file.");
            }
            const header = await FileSystem.readAsStringAsync(downloadedUri, {
              encoding: FileSystem.EncodingType.Base64,
              length: 64,
              position: 0,
            });
            if (
              !SecurityValidator.verifyFileIntegrity(header, "image").isValid
            ) {
              throw new Error("Image proxy did not return an image.");
            }
          } else {
            throw new Error(
              `Image proxy returned HTTP ${res?.status ?? "no response"}.`,
            );
          }
        } catch (e) {
          downloadedUri = null;
          await FileSystem.deleteAsync(localUri, { idempotent: true }).catch(
            () => {},
          );
          if (e instanceof Error && /exceeds the 2 gb/i.test(e.message)) {
            throw e;
          }
          if (__DEV__)
            console.warn("Proxy image download fallback triggered:", e);
        }

      if (isCancelledByUser) {
        throw new Error("DOWNLOAD_CANCELLED");
      }

      // 2. Fallback to direct download if proxy failed
      if (!downloadedUri) {
        const directRes = await downloadImageWithLimit(
          imageUrl,
          localUri,
          onProgress,
        );
        if (isCancelledByUser) throw new Error("DOWNLOAD_CANCELLED");
        if (!directRes) throw new Error("Image download did not complete.");
        if (directRes.status < 200 || directRes.status >= 300) {
          throw new Error(`Image server returned HTTP ${directRes.status}.`);
        }
        downloadedUri = directRes.uri;
      }

      if (isCancelledByUser) {
        throw new Error("DOWNLOAD_CANCELLED");
      }

      // 3. Verify file size and physical existence on disk
      const fileInfo = await FileSystem.getInfoAsync(downloadedUri);
      if (
        fileInfo.exists &&
        typeof fileInfo.size === "number" &&
        fileInfo.size > MAX_PERMITTED_FILE_SIZE
      ) {
        await FileSystem.deleteAsync(downloadedUri, { idempotent: true }).catch(
          () => {},
        );
        throw new Error("Image exceeds the 2 GB download limit.");
      }
      if (
        !fileInfo.exists ||
        typeof fileInfo.size !== "number" ||
        fileInfo.size < MIN_VALID_FILE_SIZE
      ) {
        await FileSystem.deleteAsync(downloadedUri, { idempotent: true }).catch(
          () => {},
        );
        throw new Error(
          "Downloaded image is empty or corrupted (size < 512B).",
        );
      }

      // 4. Magic byte file integrity verification
      let headerBase64 = "";
      try {
        headerBase64 = await FileSystem.readAsStringAsync(downloadedUri, {
          encoding: FileSystem.EncodingType.Base64,
          length: 64,
          position: 0,
        });
      } catch {
        // Fallback
      }

      if (headerBase64) {
        const integrity = SecurityValidator.verifyFileIntegrity(
          headerBase64,
          "image",
        );
        if (!integrity.isValid) {
          await FileSystem.deleteAsync(downloadedUri, {
            idempotent: true,
          }).catch(() => {});
          throw new Error(
            integrity.error || "File signature does not match genuine image.",
          );
        }
      }

      if (onProgress) {
        onProgress(1.0, fileInfo.size, fileInfo.size);
      }

      const exactSizeStr = formatBytes(fileInfo.size);
      const settings = await StorageService.getSettings();
      const gallery = settings.saveToGallery
        ? await saveMediaToGallery(downloadedUri)
        : { gallerySaved: false };

      const historyItem: DownloadItem = {
        ...gallery,
        id: Date.now().toString(),
        title: title || "Downloaded Image",
        thumbnail: downloadedUri,
        platform: platform,
        quality: "HD Image",
        fileUri: downloadedUri,
        mediaType: "image",
        fileSize: exactSizeStr,
        createdAt: Date.now(),
        sourceUrl: sourceUrl,
      };

      await StorageService.addHistoryItem(historyItem);

      // Trigger system tray notification
      NotificationService.notifyDownloadComplete(
        historyItem.title,
        downloadedUri,
        historyItem.gallerySaved,
      ).catch(() => {});

      return historyItem;
    } catch (err: any) {
      await FileSystem.deleteAsync(localUri, { idempotent: true }).catch(
        () => {},
      );
      if (isCancelledByUser || err.message === "DOWNLOAD_CANCELLED") {
        throw new Error("DOWNLOAD_CANCELLED");
      }
      throw err;
    } finally {
      activeDownloadResumable = null;
      activeLocalUri = null;
      isCancelledByUser = false;
      isDownloadInProgress = false;
    }
  },
};
