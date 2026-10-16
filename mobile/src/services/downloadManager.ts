import * as FileSystem from "expo-file-system/legacy";
import * as MediaLibrary from "expo-media-library/legacy";
import { StorageService, DownloadItem } from "./storage";
import { ExtractedFormat, ApiService } from "./api";

export type ProgressCallback = (
  progress: number,
  receivedBytes: number,
  totalBytes: number,
) => void;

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

export const DownloadManager = {
  async downloadMedia(
    downloadUrl: string,
    title: string,
    format: ExtractedFormat,
    thumbnail?: string,
    platform: string = "generic",
    onProgress?: ProgressCallback,
  ): Promise<DownloadItem> {
    const isAudio = format.type === "audio";
    const ext = isAudio ? "mp3" : format.ext || "mp4";
    const safeTitle = (title || (isAudio ? "audio" : "video"))
      .replace(/[^a-zA-Z0-9_-]/g, "_")
      .substring(0, 30);
    const fileName = `${safeTitle}_${Date.now()}.${ext}`;
    const localUri = `${FileSystem.documentDirectory}${fileName}`;

    const estimatedBytes = parseFileSizeToBytes(format.filesize);

    const downloadResumable = FileSystem.createDownloadResumable(
      downloadUrl,
      localUri,
      {},
      (downloadProgress) => {
        const total = downloadProgress.totalBytesExpectedToWrite;
        const written = downloadProgress.totalBytesWritten;

        let progress = 0;
        if (total > 0) {
          progress = written / total;
        } else if (estimatedBytes > 0) {
          // Chunked stream fallback (streamed muxer): calculate progress against estimated size
          progress = Math.min(0.96, written / estimatedBytes);
        } else {
          progress = Math.min(0.9, written / (15 * 1024 * 1024));
        }

        if (onProgress) {
          onProgress(progress, written, total > 0 ? total : estimatedBytes);
        }
      },
    );

    const result = await downloadResumable.downloadAsync();
    if (!result || !result.uri) {
      throw new Error("Download failed: No file URI received from server.");
    }

    // Complete progress to 100%
    if (onProgress) {
      const info = await FileSystem.getInfoAsync(result.uri).catch(() => null);
      const finalSize =
        info && (info as any).size ? (info as any).size : estimatedBytes;
      onProgress(1.0, finalSize, finalSize);
    }

    // Get exact file size on disk
    let exactSizeStr = format.filesize;
    try {
      const fileInfo = await FileSystem.getInfoAsync(result.uri);
      if (
        fileInfo.exists &&
        typeof fileInfo.size === "number" &&
        fileInfo.size > 0
      ) {
        exactSizeStr = formatBytes(fileInfo.size);
      }
    } catch (e) {
      // fallback to format.filesize
    }

    const settings = await StorageService.getSettings();

    // Save to device photo/video gallery if enabled
    if (settings.saveToGallery) {
      try {
        const { status } = await MediaLibrary.requestPermissionsAsync();
        if (status === "granted") {
          const asset = await MediaLibrary.createAssetAsync(result.uri);
          // Android only permits album grouping for visual assets (videos/photos)
          if (!isAudio) {
            await MediaLibrary.createAlbumAsync(
              "SocialDownloader",
              asset,
              false,
            );
          }
        }
      } catch (err) {
        console.warn("Could not save to MediaLibrary gallery:", err);
      }
    }

    // Save to local download history
    const historyItem: DownloadItem = {
      id: Date.now().toString(),
      title: title || (isAudio ? "Downloaded Audio" : "Downloaded Video"),
      thumbnail: thumbnail,
      platform: platform,
      quality: format.quality || (isAudio ? "MP3 Audio" : format.label),
      fileUri: result.uri,
      mediaType: isAudio ? "audio" : "video",
      fileSize: exactSizeStr,
      createdAt: Date.now(),
    };

    await StorageService.addHistoryItem(historyItem);
    return historyItem;
  },

  async downloadImage(
    imageUrl: string,
    title: string,
    platform: string = "instagram",
    onProgress?: ProgressCallback,
  ): Promise<DownloadItem> {
    const safeTitle = (title || "image")
      .replace(/[^a-zA-Z0-9_-]/g, "_")
      .substring(0, 30);
    const fileName = `${safeTitle}_${Date.now()}.jpg`;
    const localUri = `${FileSystem.documentDirectory}${fileName}`;

    let downloadedUri: string | null = null;

    // 1. Try downloading via backend proxy to bypass CDN anti-hotlinking headers (Referer/User-Agent)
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
          const total = downloadProgress.totalBytesExpectedToWrite;
          const written = downloadProgress.totalBytesWritten;
          const progress = total > 0 ? written / total : 0.8;
          if (onProgress) onProgress(progress, written, total);
        },
      );
      const res = await downloadResumable.downloadAsync();
      if (res && res.uri) {
        downloadedUri = res.uri;
      }
    } catch (e) {
      console.warn("Proxy image download fallback triggered:", e);
    }

    // 2. Fallback to direct download if proxy failed
    if (!downloadedUri) {
      const directRes = await FileSystem.downloadAsync(imageUrl, localUri);
      downloadedUri = directRes.uri;
    }

    if (onProgress) {
      onProgress(1.0, 100, 100);
    }

    let exactSizeStr = "HD Image";
    try {
      const fileInfo = await FileSystem.getInfoAsync(downloadedUri);
      if (
        fileInfo.exists &&
        typeof fileInfo.size === "number" &&
        fileInfo.size > 0
      ) {
        exactSizeStr = formatBytes(fileInfo.size);
      }
    } catch (e) {
      // fallback
    }

    const settings = await StorageService.getSettings();
    if (settings.saveToGallery) {
      try {
        const { status } = await MediaLibrary.requestPermissionsAsync();
        if (status === "granted") {
          const asset = await MediaLibrary.createAssetAsync(downloadedUri);
          await MediaLibrary.createAlbumAsync("SocialDownloader", asset, false);
        }
      } catch (err) {
        console.warn("Could not save image to gallery", err);
      }
    }

    const historyItem: DownloadItem = {
      id: Date.now().toString(),
      title: title || "Downloaded Image",
      thumbnail: downloadedUri,
      platform: platform,
      quality: "HD Image",
      fileUri: downloadedUri,
      mediaType: "image",
      fileSize: exactSizeStr,
      createdAt: Date.now(),
    };

    await StorageService.addHistoryItem(historyItem);
    return historyItem;
  },
};
