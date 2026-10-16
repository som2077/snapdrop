import Constants from 'expo-constants';
import { StorageService, defaultSettings } from './storage';

export interface ExtractedFormat {
  format_id: string;
  label: string;
  quality: string;
  ext: string;
  filesize: string;
  type: 'video' | 'audio' | 'video_mux';
  url?: string;
  video_url?: string;
  audio_url?: string;
  direct: boolean;
}

export interface ExtractedMedia {
  type: 'video' | 'carousel';
  platform: string;
  title: string;
  uploader?: string;
  thumbnail?: string;
  duration?: string;
  formats?: ExtractedFormat[];
  items?: Array<{
    id: string;
    type: 'video' | 'image';
    title: string;
    url: string;
    thumbnail?: string;
  }>;
}

export const ApiService = {
  async getBackendUrl(): Promise<string> {
    const settings = await StorageService.getSettings();
    let url = settings.backendUrl;

    // If url points to 127.0.0.1 or localhost on a physical mobile device:
    if (url.includes('127.0.0.1') || url.includes('localhost')) {
      const debuggerHost =
        Constants.expoConfig?.hostUri ||
        (Constants as any).manifest?.debuggerHost ||
        (Constants as any).manifest2?.extra?.expoClient?.hostUri;
      if (debuggerHost) {
        const hostIp = debuggerHost.split(':')[0];
        if (hostIp && hostIp !== 'localhost' && hostIp !== '127.0.0.1') {
          return `http://${hostIp}:8000`;
        }
      }
      // On real device where 127.0.0.1 is unreachable, fall back to live Render backend
      return 'https://snapdrop-yu8c.onrender.com';
    }

    return url.replace(/\/+$/, '');
  },

  async extractInfo(targetUrl: string): Promise<ExtractedMedia> {
    const baseUrl = await this.getBackendUrl();
    const response = await fetch(`${baseUrl}/api/extract`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ url: targetUrl.trim() }),
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.detail || 'Failed to extract media information.');
    }
    return data as ExtractedMedia;
  },

  async getDownloadUrl(format: ExtractedFormat, title: string): Promise<string> {
    const baseUrl = await this.getBackendUrl();
    const safeTitle = (title || 'video').replace(/[^a-zA-Z0-9_-]/g, '_');

    // 1. Video + Audio Muxing (for YouTube 1080p/4K DASH streams)
    if (format.type === 'video_mux' && format.video_url && format.audio_url) {
      const vUrl = encodeURIComponent(format.video_url);
      const aUrl = encodeURIComponent(format.audio_url);
      const fname = `${safeTitle}_${format.quality}.mp4`;
      return `${baseUrl}/api/stream?video_url=${vUrl}&audio_url=${aUrl}&filename=${encodeURIComponent(fname)}&type=video`;
    }

    // 2. Direct Progressive Stream (Instagram Reels, TikTok, Facebook, Audio MP3, YouTube 720p)
    const directUrl = format.url || format.video_url;
    if (directUrl) {
      const mUrl = encodeURIComponent(directUrl);
      const ext = format.ext || (format.type === 'audio' ? 'mp3' : 'mp4');
      const fname = `${safeTitle}_${format.quality}.${ext}`;
      return `${baseUrl}/api/stream?url=${mUrl}&filename=${encodeURIComponent(fname)}&type=${format.type}`;
    }

    throw new Error('Invalid format configuration for download.');
  },
};
