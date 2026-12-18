import * as FileSystem from "expo-file-system/legacy";
import * as MediaLibrary from "expo-media-library/legacy";
import { StorageService, DownloadItem } from "./storage";
import { ExtractedFormat, ApiService } from "./api";
import { NotificationService } from "./notificationService";
import { SecurityValidator } from "./securityValidator";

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

// Active download references for instant cancellation and cleanup
let activeDownloadResumable: FileSystem.DownloadResumable | null = null;
let activeLocalUri: string | null = null;
let isCancelledByUser = false;

async function saveToGallery(uri: string): Promise<{ gallerySaved: boolean; galleryError?: string }> {
  try {
    const { status } = await MediaLibrary.requestPermissionsAsync();
    if (status !== "granted") {
      return { gallerySaved: false, galleryError: "Media permission was not granted." };
    }
    const asset = await MediaLibrary.createAssetAsync(uri);
    // Audio is indexed in the device's audio library rather than a photo album.
    if (asset.mediaType !== "audio") {
      const album = await MediaLibrary.getAlbumAsync("SnapDrop");
      if (album) await MediaLibrary.addAssetsToAlbumAsync([asset], album, false);
      else await MediaLibrary.createAlbumAsync("SnapDrop", asset, false);
    }
    return { gallerySaved: true };
  } catch (error) {
    return { gallerySaved: false, galleryError: error instanceof Error ? error.message : "Could not save to device media library." };
  }
}

export const DownloadManager = {
  /**
   * Cancel an in-progress download immediately and remove any partial file from device.
   */
  async cancelCurrentDownload(): Promise<boolean> {
    if (!activeDownloadResumable && !activeLocalUri) {
      return false;
    }
    isCancelledByUser = true;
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
  ): Promise<DownloadItem> {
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
        result = await runDownload(downloadUrl);
      } catch (directErr: any) {
        if (isCancelledByUser || directErr?.message === "DOWNLOAD_CANCELLED") {
          throw directErr;
        }
        // Direct download failed (CDN blocked or expired) -> fallback to server proxy
        const fallbackProxyUrl = await ApiService.getBackendProxyUrl(
          format,
          title,
        );
        if (fallbackProxyUrl && fallbackProxyUrl !== downloadUrl) {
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
        ? await saveToGallery(result.uri)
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
        createdAt: Date.now(),
        sourceUrl: sourceUrl,
      };

      await StorageService.addHistoryItem(historyItem);

      // Trigger system tray notification
      NotificationService.notifyDownloadComplete(
        historyItem.title,
        result.uri,
      ).catch(() => {});

      return historyItem;
    } catch (err: any) {
      if (isCancelledByUser || err.message === "DOWNLOAD_CANCELLED") {
        throw new Error("DOWNLOAD_CANCELLED");
      }
      throw err;
    } finally {
      activeDownloadResumable = null;
      activeLocalUri = null;
      isCancelledByUser = false;
    }
  },

  async downloadImage(
    imageUrl: string,
    title: string,
    platform: string = "instagram",
    onProgress?: ProgressCallback,
    sourceUrl?: string,
  ): Promise<DownloadItem> {
    const safeTitle = SecurityValidator.sanitizeFileName(title, "image");
    const fileName = `${safeTitle}_${Date.now()}.jpg`;
    const localUri = `${FileSystem.documentDirectory}${fileName}`;

    let downloadedUri: string | null = null;
    isCancelledByUser = false;
    activeLocalUri = localUri;

    try {
      // 1. Try downloading via backend proxy to bypass CDN anti-hotlinking headers
      try {
        const proxyUrl = await ApiService.getStreamProxyUrl(
          imageUrl,
          fileName,
          "image",
        );
        const downloadResumable = FileSystem.createDownloadResumable(
          proxyUrl,
          localUri,
          {},
          (downloadProgress) => {
            if (isCancelledByUser) return;
            const total = downloadProgress.totalBytesExpectedToWrite;
            const written = downloadProgress.totalBytesWritten;
            const progress = total > 0 ? written / total : 0.8;
            if (onProgress) onProgress(progress, written, total);
          },
        );
        activeDownloadResumable = downloadResumable;
        const res = await downloadResumable.downloadAsync();
        if (res && res.uri) {
          downloadedUri = res.uri;
        }
      } catch (e) {
        if (__DEV__)
          console.warn("Proxy image download fallback triggered:", e);
      }

      if (isCancelledByUser) {
        throw new Error("DOWNLOAD_CANCELLED");
      }

      // 2. Fallback to direct download if proxy failed
      if (!downloadedUri) {
        const directRes = await FileSystem.downloadAsync(imageUrl, localUri);
        downloadedUri = directRes.uri;
      }

      if (isCancelledByUser) {
        throw new Error("DOWNLOAD_CANCELLED");
      }

      // 3. Verify file size and physical existence on disk
      const fileInfo = await FileSystem.getInfoAsync(downloadedUri);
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
        ? await saveToGallery(downloadedUri)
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
      ).catch(() => {});

      return historyItem;
    } catch (err: any) {
      if (isCancelledByUser || err.message === "DOWNLOAD_CANCELLED") {
        throw new Error("DOWNLOAD_CANCELLED");
      }
      throw err;
    } finally {
      activeDownloadResumable = null;
      activeLocalUri = null;
      isCancelledByUser = false;
    }
  },
};
