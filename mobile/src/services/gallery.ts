import * as MediaLibrary from "expo-media-library/legacy";
import { Platform } from "react-native";
import * as FileSystem from "expo-file-system/legacy";

export interface GallerySaveResult {
  gallerySaved: boolean;
  albumSaved: boolean;
  galleryError?: string;
}

/** Save media to the system library, placing photos and videos in SnapDrop. */
export async function saveMediaToGallery(uri: string): Promise<GallerySaveResult> {
  try {
    const info = await FileSystem.getInfoAsync(uri);
    if (!info.exists) {
      return { gallerySaved: false, albumSaved: false, galleryError: "The downloaded file is missing from this device." };
    }

    // Request add-only access; exporting a file must not request broad gallery read access.
    const permission = await MediaLibrary.requestPermissionsAsync(true);
    if (permission.status !== "granted") {
      return { gallerySaved: false, albumSaved: false, galleryError: "Gallery save permission was not granted." };
    }

    if (Platform.OS === "android") {
      await MediaLibrary.saveToLibraryAsync(uri);
      return { gallerySaved: true, albumSaved: false };
    }

    let asset: MediaLibrary.Asset;
    try {
      asset = await MediaLibrary.createAssetAsync(uri);
    } catch {
      // Some device providers allow direct saving but cannot return an asset.
      await MediaLibrary.saveToLibraryAsync(uri);
      return { gallerySaved: true, albumSaved: false };
    }

    if (asset.mediaType === "audio") {
      return { gallerySaved: true, albumSaved: false };
    }

    try {
      const album = await MediaLibrary.getAlbumAsync("SnapDrop");
      if (album) await MediaLibrary.addAssetsToAlbumAsync([asset], album, false);
      else await MediaLibrary.createAlbumAsync("SnapDrop", asset, false);
      return { gallerySaved: true, albumSaved: true };
    } catch (error) {
      return {
        gallerySaved: true,
        albumSaved: false,
        galleryError: error instanceof Error ? error.message : "Could not add media to SnapDrop album.",
      };
    }
  } catch (error) {
    return {
      gallerySaved: false,
      albumSaved: false,
      galleryError: error instanceof Error ? error.message : "Could not save to device media library.",
    };
  }
}
