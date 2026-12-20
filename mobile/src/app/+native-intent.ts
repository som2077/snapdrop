export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    if (new URL(path).hostname === "expo-sharing") {
      return "/share";
    }
  } catch {
    // Let Expo Router handle non-URL paths.
  }
  return path;
}
