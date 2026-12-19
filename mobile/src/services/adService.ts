import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

// Lazy / safe import of react-native-google-mobile-ads
let MobileAdsModule: any = null;
let InterstitialAd: any = null;
let RewardedAd: any = null;
let AdEventType: any = null;
let RewardedAdEventType: any = null;
let TestIds: any = null;

try {
  // Expo Go cannot load this optional native module.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const gma = require("react-native-google-mobile-ads");
  MobileAdsModule = gma.default || gma.MobileAds;
  InterstitialAd = gma.InterstitialAd;
  RewardedAd = gma.RewardedAd;
  AdEventType = gma.AdEventType;
  RewardedAdEventType = gma.RewardedAdEventType;
  TestIds = gma.TestIds;
} catch (e) {
  console.log("[AdService] Native Google Mobile Ads module not linked in current runtime:", e);
}

// Storage keys
const STORAGE_KEYS = {
  LAST_INTERSTITIAL: "@snapdrop_last_interstitial_time",
  UNLOCKED_4K_EXPIRE: "@snapdrop_unlocked_4k_expiry",
};

// Cooldown settings
const INTERSTITIAL_COOLDOWN_MS = 4 * 60 * 1000; // 4 minutes
const UNLOCKED_4K_DURATION_MS = 2 * 60 * 60 * 1000; // 2 hours unlock on watching rewarded ad

// Ad Unit IDs (Use official Google Test IDs during development & fallback)
export const AD_UNIT_IDS = {
  BANNER_HISTORY: __DEV__ || !TestIds ? TestIds?.BANNER ?? "ca-app-pub-3940256099942544/6300978111" : "ca-app-pub-3940256099942544/6300978111",
  INTERSTITIAL: __DEV__ || !TestIds ? TestIds?.INTERSTITIAL ?? "ca-app-pub-3940256099942544/1033173712" : "ca-app-pub-3940256099942544/1033173712",
  REWARDED_4K: __DEV__ || !TestIds ? TestIds?.REWARDED ?? "ca-app-pub-3940256099942544/5224354917" : "ca-app-pub-3940256099942544/5224354917",
};

class AdServiceClass {
  private isInitialized = false;
  private interstitial: any = null;
  private rewarded: any = null;
  private isInterstitialLoaded = false;
  private isRewardedLoaded = false;
  private lastInterstitialTimestamp = 0;

  constructor() {
    this.loadLastInterstitialTime();
  }

  private async loadLastInterstitialTime() {
    try {
      const stored = await AsyncStorage.getItem(STORAGE_KEYS.LAST_INTERSTITIAL);
      if (stored) {
        this.lastInterstitialTimestamp = parseInt(stored, 10) || 0;
      }
    } catch {
      // ignore
    }
  }

  /**
   * Initialize Google Mobile Ads SDK
   */
  public async initialize(): Promise<void> {
    if (this.isInitialized) return;

    if (Platform.OS === "web" || !MobileAdsModule) {
      console.log("[AdService] Skipping ad init on web/unsupported runtime");
      return;
    }

    try {
      await MobileAdsModule().initialize();
      this.isInitialized = true;
      console.log("[AdService] Google Mobile Ads SDK initialized successfully");

      // Preload ads immediately for zero-lag display
      this.preloadInterstitial();
      this.preloadRewarded();
    } catch (error) {
      console.log("[AdService] Init error:", error);
    }
  }

  /**
   * Preload an Interstitial Ad in background
   */
  public preloadInterstitial(): void {
    if (!InterstitialAd || Platform.OS === "web") return;

    try {
      this.interstitial = InterstitialAd.createForAdRequest(AD_UNIT_IDS.INTERSTITIAL, {
        requestNonPersonalizedAdsOnly: false,
      });

      this.interstitial.addAdEventListener(AdEventType.LOADED, () => {
        this.isInterstitialLoaded = true;
        console.log("[AdService] Interstitial ad preloaded and ready");
      });

      this.interstitial.addAdEventListener(AdEventType.CLOSED, () => {
        this.isInterstitialLoaded = false;
        this.lastInterstitialTimestamp = Date.now();
        AsyncStorage.setItem(STORAGE_KEYS.LAST_INTERSTITIAL, this.lastInterstitialTimestamp.toString()).catch(() => {});
        // Preload next one
        setTimeout(() => this.preloadInterstitial(), 15000);
      });

      this.interstitial.addAdEventListener(AdEventType.ERROR, (err: any) => {
        this.isInterstitialLoaded = false;
        console.log("[AdService] Interstitial load error:", err);
        // Retry preload after 30s
        setTimeout(() => this.preloadInterstitial(), 30000);
      });

      this.interstitial.load();
    } catch (err) {
      console.log("[AdService] Failed to create interstitial:", err);
    }
  }

  /**
   * Preload a Rewarded Ad in background
   */
  public preloadRewarded(): void {
    if (!RewardedAd || Platform.OS === "web") return;

    try {
      this.rewarded = RewardedAd.createForAdRequest(AD_UNIT_IDS.REWARDED_4K, {
        requestNonPersonalizedAdsOnly: false,
      });

      this.rewarded.addAdEventListener(RewardedAdEventType.LOADED, () => {
        this.isRewardedLoaded = true;
        console.log("[AdService] Rewarded 4K ad preloaded and ready");
      });

      this.rewarded.addAdEventListener(AdEventType.CLOSED, () => {
        this.isRewardedLoaded = false;
        // Preload next one
        setTimeout(() => this.preloadRewarded(), 5000);
      });

      this.rewarded.addAdEventListener(AdEventType.ERROR, (err: any) => {
        this.isRewardedLoaded = false;
        console.log("[AdService] Rewarded load error:", err);
        setTimeout(() => this.preloadRewarded(), 30000);
      });

      this.rewarded.load();
    } catch (err) {
      console.log("[AdService] Failed to create rewarded ad:", err);
    }
  }

  /**
   * Check if 4K / 2K is currently unlocked via temporary session reward
   */
  public async is4KUnlocked(): Promise<boolean> {
    try {
      const expiry = await AsyncStorage.getItem(STORAGE_KEYS.UNLOCKED_4K_EXPIRE);
      if (expiry) {
        const expiryTime = parseInt(expiry, 10);
        if (Date.now() < expiryTime) {
          return true;
        }
      }
    } catch {
      // ignore
    }
    return false;
  }

  /**
   * Grant 4K unlock reward
   */
  public async grant4KUnlock(): Promise<void> {
    const expireTime = Date.now() + UNLOCKED_4K_DURATION_MS;
    await AsyncStorage.setItem(STORAGE_KEYS.UNLOCKED_4K_EXPIRE, expireTime.toString()).catch(() => {});
  }

  /**
   * Show Rewarded Ad to unlock 4K / 2K format
   * Returns true if reward was earned, false otherwise
   */
  public showRewardedAd(onEarned: () => void, onDismissedOrFailed?: () => void): void {
    if (!this.rewarded || !this.isRewardedLoaded) {
      console.log("[AdService] Rewarded ad not ready, granting pass-through or retrying");
      // If ad failed to load, don't block user from downloading!
      this.grant4KUnlock().then(() => onEarned());
      this.preloadRewarded();
      return;
    }

    let rewardEarned = false;

    const rewardListener = this.rewarded.addAdEventListener(
      RewardedAdEventType.EARNED_REWARD,
      () => {
        rewardEarned = true;
        this.grant4KUnlock();
        onEarned();
      }
    );

    const closeListener = this.rewarded.addAdEventListener(AdEventType.CLOSED, () => {
      rewardListener();
      closeListener();
      if (!rewardEarned && onDismissedOrFailed) {
        onDismissedOrFailed();
      }
    });

    try {
      this.rewarded.show();
    } catch (e) {
      console.log("[AdService] Error showing rewarded ad:", e);
      this.grant4KUnlock().then(() => onEarned());
    }
  }

  /**
   * Show post-download interstitial ad with strict cooldown check (Max 1 per 4 minutes)
   */
  public showPostDownloadInterstitial(): boolean {
    const now = Date.now();
    const elapsed = now - this.lastInterstitialTimestamp;

    if (elapsed < INTERSTITIAL_COOLDOWN_MS) {
      console.log(`[AdService] Interstitial on cooldown (${Math.round((INTERSTITIAL_COOLDOWN_MS - elapsed) / 1000)}s left)`);
      return false;
    }

    if (!this.interstitial || !this.isInterstitialLoaded) {
      console.log("[AdService] Interstitial ad not ready");
      this.preloadInterstitial();
      return false;
    }

    try {
      this.interstitial.show();
      this.lastInterstitialTimestamp = now;
      AsyncStorage.setItem(STORAGE_KEYS.LAST_INTERSTITIAL, now.toString()).catch(() => {});
      return true;
    } catch (e) {
      console.log("[AdService] Error showing interstitial:", e);
      return false;
    }
  }
}

export const AdService = new AdServiceClass();
