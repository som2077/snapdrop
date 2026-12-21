import AsyncStorage from "@react-native-async-storage/async-storage";
import type { ClipboardLinkRecord } from "../utils/clipboardAutoDetect";

export interface DownloadItem {
  id: string;
  title: string;
  thumbnail?: string;
  platform: string;
  quality: string;
  fileUri: string;
  mediaType: "video" | "audio" | "image";
  fileSize?: string;
  duration?: string;
  createdAt: number;
  sourceUrl?: string;
  gallerySaved?: boolean;
  galleryError?: string;
}

const HISTORY_KEY = "@snapdrop_history";
const SETTINGS_KEY = "@snapdrop_settings";
const CLIPBOARD_LINK_KEY = "@snapdrop_last_clipboard_link_v1";
const SITES_KEY = "@snapdrop_sites";
const LEGACY_HISTORY_KEY = "@social_downloader_history";
const LEGACY_SETTINGS_KEY = "@social_downloader_settings";
const LEGACY_SITES_KEY = "@social_downloader_sites";

function isDownloadItem(value: unknown): value is DownloadItem {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<DownloadItem>;
  return (
    typeof item.id === "string" &&
    typeof item.title === "string" &&
    typeof item.platform === "string" &&
    typeof item.quality === "string" &&
    typeof item.fileUri === "string" &&
    (item.mediaType === "video" ||
      item.mediaType === "audio" ||
      item.mediaType === "image") &&
    typeof item.createdAt === "number" &&
    Number.isFinite(item.createdAt)
  );
}

export interface SiteItem {
  id: string;
  name: string;
  url: string;
  icon: string;
  color: string;
  isMci?: boolean;
}

export const defaultSites: SiteItem[] = [
  {
    id: "youtube",
    name: "YouTube",
    url: "https://m.youtube.com/",
    icon: "youtube",
    color: "#FF0000",
  },
  {
    id: "instagram",
    name: "Instagram",
    url: "https://www.instagram.com/",
    icon: "instagram",
    color: "#E1306C",
  },
  {
    id: "facebook",
    name: "Facebook",
    url: "https://m.facebook.com/",
    icon: "facebook",
    color: "#1877F2",
  },
  {
    id: "tiktok",
    name: "TikTok",
    url: "https://www.tiktok.com/",
    icon: "tiktok",
    color: "#000000",
  },
  {
    id: "whatsapp",
    name: "Status Saver",
    url: "intent://whatsapp#status",
    icon: "whatsapp",
    color: "#25D366",
  },
  {
    id: "twitter",
    name: "Twitter/X",
    url: "https://x.com/",
    icon: "twitter",
    color: "#000000",
  },
];

export interface AppSettings {
  backendUrl: string;
  autoDetectClipboard: boolean;
  saveToGallery: boolean;
  notificationsEnabled: boolean;
}

export const defaultSettings: AppSettings = {
  backendUrl: "https://snapdrop-api-production.up.railway.app",
  autoDetectClipboard: true,
  saveToGallery: true,
  notificationsEnabled: true,
};

export const StorageService = {
  defaultSites,
  defaultSettings,

  async getClipboardLinkRecord(): Promise<ClipboardLinkRecord | null> {
    try {
      const data = await AsyncStorage.getItem(CLIPBOARD_LINK_KEY);
      if (!data) return null;
      const record = JSON.parse(data);
      if (
        typeof record.url === "string" &&
        typeof record.observedAt === "number" &&
        typeof record.handled === "boolean"
      ) {
        return record;
      }
    } catch (e) {
      console.warn("Error reading clipboard link state", e);
    }
    return null;
  },

  async saveClipboardLinkRecord(record: ClipboardLinkRecord | null): Promise<void> {
    try {
      if (record) {
        await AsyncStorage.setItem(CLIPBOARD_LINK_KEY, JSON.stringify(record));
      } else {
        await AsyncStorage.removeItem(CLIPBOARD_LINK_KEY);
      }
    } catch (e) {
      console.warn("Error saving clipboard link state", e);
    }
  },

  async getSettings(): Promise<AppSettings> {
    try {
      const data =
        (await AsyncStorage.getItem(SETTINGS_KEY)) ||
        (await AsyncStorage.getItem(LEGACY_SETTINGS_KEY));
      if (data) {
        const parsed = JSON.parse(data);
        // Migrate the previous default and localhost to the current cloud backend.
        if (
          parsed.backendUrl &&
          (parsed.backendUrl.replace(/\/+$/, "") === "https://snapdrop-yu8c.onrender.com" ||
            parsed.backendUrl.includes("127.0.0.1") ||
            parsed.backendUrl.includes("localhost"))
        ) {
          parsed.backendUrl = defaultSettings.backendUrl;
          await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(parsed));
        }
        return { ...defaultSettings, ...parsed };
      }
    } catch (e) {
      console.warn("Error reading settings", e);
    }
    return defaultSettings;
  },

  async saveSettings(settings: Partial<AppSettings>): Promise<void> {
    try {
      const current = await this.getSettings();
      const updated = { ...current, ...settings };
      await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(updated));
    } catch (e) {
      console.warn("Error saving settings", e);
    }
  },

  async getHistory(): Promise<DownloadItem[]> {
    try {
      const data =
        (await AsyncStorage.getItem(HISTORY_KEY)) ||
        (await AsyncStorage.getItem(LEGACY_HISTORY_KEY));
      if (data) {
        const parsed: unknown = JSON.parse(data);
        return Array.isArray(parsed) ? parsed.filter(isDownloadItem) : [];
      }
    } catch (e) {
      console.warn("Error reading history", e);
    }
    return [];
  },

  async addHistoryItem(item: DownloadItem): Promise<void> {
    try {
      const list = await this.getHistory();
      const updated = [item, ...list.filter((x) => x.id !== item.id)];
      await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
    } catch (e) {
      console.warn("Error saving item to history", e);
    }
  },

  async removeHistoryItem(id: string): Promise<void> {
    try {
      const list = await this.getHistory();
      const updated = list.filter((x) => x.id !== id);
      await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
    } catch (e) {
      console.warn("Error removing history item", e);
    }
  },

  async removeHistoryItems(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    try {
      const removedIds = new Set(ids);
      const list = await this.getHistory();
      const updated = list.filter((item) => !removedIds.has(item.id));
      await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
    } catch (e) {
      console.warn("Error removing history items", e);
    }
  },

  async clearHistory(): Promise<void> {
    try {
      await AsyncStorage.removeItem(HISTORY_KEY);
    } catch (e) {
      console.warn("Error clearing history", e);
    }
  },

  async getSites(): Promise<SiteItem[]> {
    try {
      const data =
        (await AsyncStorage.getItem(SITES_KEY)) ||
        (await AsyncStorage.getItem(LEGACY_SITES_KEY));
      if (data) {
        return JSON.parse(data);
      }
    } catch (e) {
      console.warn("Error reading sites", e);
    }
    return defaultSites;
  },

  async saveSites(sites: SiteItem[]): Promise<void> {
    try {
      await AsyncStorage.setItem(SITES_KEY, JSON.stringify(sites));
    } catch (e) {
      console.warn("Error saving sites", e);
    }
  },

  async resetSites(): Promise<SiteItem[]> {
    try {
      await AsyncStorage.setItem(SITES_KEY, JSON.stringify(defaultSites));
    } catch (e) {
      console.warn("Error resetting sites", e);
    }
    return defaultSites;
  },
};
