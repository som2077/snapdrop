import * as MediaLibrary from "expo-media-library/legacy";
import { Platform, PermissionsAndroid } from "react-native";

export interface GallerySaveResult {
  gallerySaved: boolean;
  albumSaved: boolean;
  galleryError?: string;
}

/** Save media to the system library, placing photos and videos in SnapDrop. */
export async function saveMediaToGallery(uri: string): Promise<GallerySaveResult> {
  try {
    if (Platform.OS === "android") {
      if (Number(Platform.Version) < 29) {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE,
        );
        if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
          return { gallerySaved: false, albumSaved: false, galleryError: "Storage permission was not granted." };
        }
      }
      await MediaLibrary.saveToLibraryAsync(uri);
      return { gallerySaved: true, albumSaved: false };
    }

    const permission = await MediaLibrary.requestPermissionsAsync(true);
    if (permission.status !== "granted") {
      return { gallerySaved: false, albumSaved: false, galleryError: "Media permission was not granted." };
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
