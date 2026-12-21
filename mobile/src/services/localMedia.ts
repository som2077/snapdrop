import { NativeEventEmitter, NativeModules, Platform } from "react-native";
import * as FileSystem from "expo-file-system/legacy";

type LocalMediaNative = {
  clipboardTimestamp?(): Promise<number | null>;
  download(
    url: string,
    uri: string,
    headers: Record<string, string>,
  ): Promise<string>;
  downloadHls(
    url: string,
    uri: string,
    headers: Record<string, string>,
  ): Promise<string>;
  mux(videoUri: string, audioUri: string, outputUri: string): Promise<string>;
  cancel(): void;
};

const native: LocalMediaNative | undefined =
  Platform.OS === "android" ? NativeModules.LocalMedia : undefined;
const emitter = native
  ? new NativeEventEmitter(NativeModules.LocalMedia)
  : null;

function transferUri(url: string): string {
  let hash = 2166136261;
  for (let i = 0; i < url.length; i++) {
    hash = Math.imul(hash ^ url.charCodeAt(i), 16777619);
  }
  return `${FileSystem.documentDirectory}transfer_${(hash >>> 0).toString(16)}.tmp`;
}

export const LocalMedia = {
  available: !!native,
  async clipboardTimestamp(): Promise<number | null> {
    try {
      return (await native?.clipboardTimestamp?.()) ?? null;
    } catch {
      return null;
    }
  },
  cancel() {
    native?.cancel();
  },
  async download(
    url: string,
    destination: string,
    headers: Record<string, string>,
    onProgress?: (progress: number, written: number, total: number) => void,
  ) {
    if (!native || !emitter) throw new Error("Local downloader unavailable");
    const partial = transferUri(url);
    const subscription = emitter.addListener(
      "LocalMediaProgress",
      (event: { uri: string; written: number; total: number }) => {
        if (event.uri === partial)
          onProgress?.(
            event.total > 0 ? event.written / event.total : 0,
            event.written,
            event.total,
          );
      },
    );
    try {
      await native.download(url, partial, headers);
      await FileSystem.deleteAsync(destination, { idempotent: true });
      await FileSystem.moveAsync({ from: partial, to: destination });
      return { uri: destination, status: 200 };
    } catch (error) {
      await this.removePartial(url);
      throw error;
    } finally {
      subscription.remove();
    }
  },
  async hls(
    url: string,
    destination: string,
    headers: Record<string, string>,
    onProgress?: (progress: number, written: number, total: number) => void,
  ) {
    if (!native || !emitter) throw new Error("Local HLS unavailable");
    const subscription = emitter.addListener(
      "LocalMediaProgress",
      (event: { uri: string; written: number; total: number }) => {
        if (event.uri === destination)
          onProgress?.(event.total > 0 ? event.written / event.total : 0, 0, 0);
      },
    );
    try {
      await native.downloadHls(url, destination, headers);
      return { uri: destination, status: 200 };
    } finally {
      subscription.remove();
    }
  },
  async mux(videoUri: string, audioUri: string, outputUri: string) {
    if (!native) throw new Error("Local mux unavailable");
    return native.mux(videoUri, audioUri, outputUri);
  },
  async removePartial(url: string) {
    const path = transferUri(url);
    await Promise.all(
      ["", ".parts", ".part0", ".part1", ".part2", ".part3"].map((suffix) =>
        FileSystem.deleteAsync(path + suffix, { idempotent: true }).catch(
          () => {},
        ),
      ),
    );
  },
};
