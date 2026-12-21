import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import type { DownloadItem } from "./storage";
import { downloadMimeType } from "../utils/mediaType";

/** Share the saved media bytes, rather than the source page URL. */
export async function shareDownloadedMedia(item: DownloadItem): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error("Sharing is not available on this device.");
  }
  if (!item.fileUri.startsWith("file://")) {
    throw new Error("This file is not stored in the app. Save it to your device first.");
  }
  const info = await FileSystem.getInfoAsync(item.fileUri);
  if (!info.exists || (typeof info.size === "number" && info.size === 0)) {
    throw new Error("The downloaded file is missing or empty. Download it again to share.");
  }
  await Sharing.shareAsync(item.fileUri, {
    mimeType: downloadMimeType(item.fileUri, item.mediaType),
    dialogTitle: `Share ${item.title}`,
  });
}
