/** MIME type for image files saved with their original extension. */
export function imageMimeType(uri: string): string {
  const extension = uri.split(/[?#]/, 1)[0].match(/\.([^.\/]+)$/)?.[1]?.toLowerCase();
  if (extension === "png") return "image/png";
  if (extension === "webp") return "image/webp";
  return "image/jpeg";
}

export function downloadMimeType(uri: string, mediaType: "video" | "audio" | "image"): string {
  if (mediaType === "image") return imageMimeType(uri);
  const extension = uri.split(/[?#]/, 1)[0].match(/\.([^.\/]+)$/)?.[1]?.toLowerCase();
  if (mediaType === "audio") {
    if (extension === "m4a") return "audio/mp4";
    if (extension === "wav") return "audio/wav";
    if (extension === "ogg") return "audio/ogg";
    return "audio/mpeg";
  }
  if (extension === "webm") return "video/webm";
  if (extension === "mov") return "video/quicktime";
  if (extension === "mkv") return "video/x-matroska";
  return "video/mp4";
}
