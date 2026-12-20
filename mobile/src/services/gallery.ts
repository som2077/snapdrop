import * as MediaLibrary from "expo-media-library/legacy";
import { Platform } from "react-native";

export interface GallerySaveResult {
  gallerySaved: boolean;
  albumSaved: boolean;
  galleryError?: string;
}

/** Save media to the system library, placing photos and videos in SnapDrop. */
export async function saveMediaToGallery(uri: string): Promise<GallerySaveResult> {
  try {
    const permission = await MediaLibrary.requestPermissionsAsync();
    if (permission.status !== "granted") {
      return { gallerySaved: false, albumSaved: false, galleryError: "Media permission was not granted." };
    }

    if (Platform.OS === "android") {
      // Add the new file directly to its final album. Moving an already saved
      // MediaStore asset triggers Android's per-item "modify this video" prompt.
      const isAudio = /\.(mp3|m4a|aac|wav|ogg|opus|flac)(?:[?#]|$)/i.test(uri);
      if (isAudio) {
        await MediaLibrary.saveToLibraryAsync(uri);
        return { gallerySaved: true, albumSaved: false };
      }

      const album = await MediaLibrary.getAlbumAsync("SnapDrop");
      if (album) {
        await MediaLibrary.createAssetAsync(uri, album);
      } else {
        await MediaLibrary.createAlbumAsync("SnapDrop", undefined, false, uri);
      }
      return { gallerySaved: true, albumSaved: true };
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
