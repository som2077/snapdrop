import * as MediaLibrary from "expo-media-library/legacy";

export interface GallerySaveResult {
  gallerySaved: boolean;
  albumSaved: boolean;
  galleryError?: string;
}

/** Save once to the system library, then place photos and videos in SnapDrop. */
export async function saveMediaToGallery(uri: string): Promise<GallerySaveResult> {
  try {
    const permission = await MediaLibrary.requestPermissionsAsync();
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
