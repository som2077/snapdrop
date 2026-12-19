/** MIME type for image files saved with their original extension. */
export function imageMimeType(uri: string): string {
  const extension = uri.split(/[?#]/, 1)[0].match(/\.([^.\/]+)$/)?.[1]?.toLowerCase();
  if (extension === "png") return "image/png";
  if (extension === "webp") return "image/webp";
  return "image/jpeg";
}
