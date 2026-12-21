import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { Platform } from "react-native";

type AdmobRuntimeConfig = {
  useTestAds?: boolean;
  androidBannerId?: string | null;
  iosBannerId?: string | null;
  androidInterstitialId?: string | null;
  iosInterstitialId?: string | null;
  androidRewardedId?: string | null;
  iosRewardedId?: string | null;
};

const runtimeAdmobConfig = Constants.expoConfig?.extra?.admob as
  | AdmobRuntimeConfig
  | undefined;

// The native package is optional in Expo Go and absent on web. Load it lazily
// so those runtimes continue to render the rest of the app normally.
let MobileAdsModule: any = null;
let AdsConsent: any = null;
let InterstitialAd: any = null;
let RewardedAd: any = null;
let AdEventType: any = null;
let RewardedAdEventType: any = null;
let TestIds: any = null;

try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const gma = require("react-native-google-mobile-ads");
  MobileAdsModule = gma.default || gma.MobileAds;
  AdsConsent = gma.AdsConsent;
  InterstitialAd = gma.InterstitialAd;
  RewardedAd = gma.RewardedAd;
  AdEventType = gma.AdEventType;
  RewardedAdEventType = gma.RewardedAdEventType;
  TestIds = gma.TestIds;
} catch {
  // Expo Go and web builds do not have the native AdMob module linked.
}

const GOOGLE_TEST_AD_UNITS = {
  banner: "ca-app-pub-3940256099942544/6300978111",
  interstitial: "ca-app-pub-3940256099942544/1033173712",
  rewarded: "ca-app-pub-3940256099942544/5224354917",
};

const android = Platform.OS === "android";
const ios = Platform.OS === "ios";
const useTestAds = __DEV__ || runtimeAdmobConfig?.useTestAds === true;

export const AD_UNIT_IDS = {
  BANNER: useTestAds
    ? TestIds?.BANNER ?? GOOGLE_TEST_AD_UNITS.banner
    : android
      ? runtimeAdmobConfig?.androidBannerId ?? null
      : ios
        ? runtimeAdmobConfig?.iosBannerId ?? null
        : null,
  INTERSTITIAL: useTestAds
    ? TestIds?.INTERSTITIAL ?? GOOGLE_TEST_AD_UNITS.interstitial
    : android
      ? runtimeAdmobConfig?.androidInterstitialId ?? null
      : ios
        ? runtimeAdmobConfig?.iosInterstitialId ?? null
        : null,
  REWARDED_4K: useTestAds
    ? TestIds?.REWARDED ?? GOOGLE_TEST_AD_UNITS.rewarded
    : android
      ? runtimeAdmobConfig?.androidRewardedId ?? null
      : ios
        ? runtimeAdmobConfig?.iosRewardedId ?? null
        : null,
};

const STORAGE_KEYS = {
  LAST_INTERSTITIAL: "@snapdrop_last_interstitial_time",
  UNLOCKED_4K_EXPIRE: "@snapdrop_unlocked_4k_expiry",
};

const INTERSTITIAL_COOLDOWN_MS = 4 * 60 * 1000;
const UNLOCKED_4K_DURATION_MS = 2 * 60 * 60 * 1000;

class AdServiceClass {
  private isInitialized = false;
  private initializationPromise: Promise<boolean> | null = null;
  private interstitial: any = null;
  private rewarded: any = null;
  private isInterstitialLoaded = false;
  private isRewardedLoaded = false;
  private lastInterstitialTimestamp = 0;

  constructor() {
    void this.loadLastInterstitialTime();
  }

  private async loadLastInterstitialTime() {
    try {
      const stored = await AsyncStorage.getItem(STORAGE_KEYS.LAST_INTERSTITIAL);
      if (stored) this.lastInterstitialTimestamp = parseInt(stored, 10) || 0;
    } catch {
      // A storage failure should not prevent ads from loading.
    }
  }

  /** Request UMP consent before initializing or requesting any ads. */
  public initialize(): Promise<boolean> {
    if (this.isInitialized) return Promise.resolve(true);
    if (
      Platform.OS === "web" ||
      !MobileAdsModule ||
      !AdsConsent ||
      (!AD_UNIT_IDS.BANNER &&
        !AD_UNIT_IDS.INTERSTITIAL &&
        !AD_UNIT_IDS.REWARDED_4K)
    ) {
      return Promise.resolve(false);
    }
    if (this.initializationPromise) return this.initializationPromise;

    this.initializationPromise = (async () => {
      try {
        let consentInfo;
        try {
          consentInfo = await AdsConsent.gatherConsent();
        } catch (consentError) {
          console.warn(
            "[AdService] Could not refresh consent; checking the saved UMP decision:",
            consentError,
          );
          consentInfo = await AdsConsent.getConsentInfo();
        }
        if (!consentInfo?.canRequestAds) {
          console.info("[AdService] Ads are waiting for user consent.");
          return false;
        }

        await MobileAdsModule().initialize();
        this.isInitialized = true;
        await this.loadLastInterstitialTime();
        this.preloadInterstitial();
        this.preloadRewarded();
        console.info("[AdService] Google Mobile Ads SDK initialized.");
        return true;
      } catch (error) {
        // Fail closed if consent cannot be resolved or the SDK cannot start.
        console.warn("[AdService] Ads could not be initialized:", error);
        return false;
      }
    })().finally(() => {
      this.initializationPromise = null;
    });

    return this.initializationPromise;
  }

  public preloadInterstitial(): void {
    if (
      !this.isInitialized ||
      !InterstitialAd ||
      !AD_UNIT_IDS.INTERSTITIAL ||
      Platform.OS === "web"
    ) {
      return;
    }

    try {
      const ad = InterstitialAd.createForAdRequest(AD_UNIT_IDS.INTERSTITIAL);
      this.interstitial = ad;
      this.isInterstitialLoaded = false;

      ad.addAdEventListener(AdEventType.LOADED, () => {
        if (this.interstitial === ad) this.isInterstitialLoaded = true;
      });
      ad.addAdEventListener(AdEventType.CLOSED, () => {
        if (this.interstitial === ad) {
          this.isInterstitialLoaded = false;
          setTimeout(() => this.preloadInterstitial(), 15000);
        }
      });
      ad.addAdEventListener(AdEventType.ERROR, (error: unknown) => {
        if (this.interstitial === ad) {
          this.isInterstitialLoaded = false;
          console.warn("[AdService] Interstitial ad failed:", error);
          setTimeout(() => this.preloadInterstitial(), 30000);
        }
      });
      ad.load();
    } catch (error) {
      console.warn("[AdService] Could not prepare interstitial ad:", error);
    }
  }

  public preloadRewarded(): void {
    if (
      !this.isInitialized ||
      !RewardedAd ||
      !AD_UNIT_IDS.REWARDED_4K ||
      Platform.OS === "web"
    ) {
      return;
    }

    try {
      const ad = RewardedAd.createForAdRequest(AD_UNIT_IDS.REWARDED_4K);
      this.rewarded = ad;
      this.isRewardedLoaded = false;

      ad.addAdEventListener(RewardedAdEventType.LOADED, () => {
        if (this.rewarded === ad) this.isRewardedLoaded = true;
      });
      ad.addAdEventListener(AdEventType.CLOSED, () => {
        if (this.rewarded === ad) {
          this.isRewardedLoaded = false;
          setTimeout(() => this.preloadRewarded(), 5000);
        }
      });
      ad.addAdEventListener(AdEventType.ERROR, (error: unknown) => {
        if (this.rewarded === ad) {
          this.isRewardedLoaded = false;
          console.warn("[AdService] Rewarded ad failed:", error);
          setTimeout(() => this.preloadRewarded(), 30000);
        }
      });
      ad.load();
    } catch (error) {
      console.warn("[AdService] Could not prepare rewarded ad:", error);
    }
  }

  public async is4KUnlocked(): Promise<boolean> {
    try {
      const expiry = await AsyncStorage.getItem(STORAGE_KEYS.UNLOCKED_4K_EXPIRE);
      return !!expiry && Date.now() < (parseInt(expiry, 10) || 0);
    } catch {
      return false;
    }
  }

  public async grant4KUnlock(): Promise<void> {
    const expireTime = Date.now() + UNLOCKED_4K_DURATION_MS;
    await AsyncStorage.setItem(
      STORAGE_KEYS.UNLOCKED_4K_EXPIRE,
      expireTime.toString(),
    ).catch(() => {});
  }

  /** Open the UMP privacy controls when Google marks them as required. */
  public async showPrivacyOptionsForm(): Promise<boolean> {
    if (!AdsConsent || Platform.OS === "web") return false;

    try {
      const consentInfo = await AdsConsent.getConsentInfo();
      if (consentInfo?.privacyOptionsRequirementStatus !== "REQUIRED") {
        return false;
      }
      const updatedConsentInfo = await AdsConsent.showPrivacyOptionsForm();
      if (updatedConsentInfo?.canRequestAds && !this.isInitialized) {
        await this.initialize();
      }
      return true;
    } catch (error) {
      console.warn("[AdService] Could not open ad privacy options:", error);
      return false;
    }
  }

  /** Grant the 4K unlock only after Google reports EARNED_REWARD. */
  public showRewardedAd(
    onEarned: () => void,
    onDismissedOrFailed?: () => void,
  ): void {
    const ad = this.rewarded;
    if (!ad || !this.isRewardedLoaded) {
      console.info("[AdService] Rewarded ad is not ready; no reward was granted.");
      onDismissedOrFailed?.();
      if (this.isInitialized) this.preloadRewarded();
      return;
    }

    let rewardEarned = false;
    let settled = false;
    let rewardListener = () => {};
    let closeListener = () => {};
    const cleanup = () => {
      rewardListener();
      closeListener();
    };
    const failed = () => {
      if (settled) return;
      settled = true;
      cleanup();
      this.isRewardedLoaded = false;
      onDismissedOrFailed?.();
      if (this.isInitialized) this.preloadRewarded();
    };

    rewardListener = ad.addAdEventListener(
      RewardedAdEventType.EARNED_REWARD,
      () => {
        if (rewardEarned) return;
        rewardEarned = true;
        void this.grant4KUnlock().finally(() => onEarned());
      },
    );
    closeListener = ad.addAdEventListener(AdEventType.CLOSED, () => {
      if (settled) return;
      settled = true;
      cleanup();
      this.isRewardedLoaded = false;
      if (!rewardEarned) onDismissedOrFailed?.();
    });

    this.isRewardedLoaded = false;
    try {
      ad.show().catch((error: unknown) => {
        console.warn("[AdService] Could not show rewarded ad:", error);
        failed();
      });
    } catch (error) {
      console.warn("[AdService] Could not show rewarded ad:", error);
      failed();
    }
  }

  /** Only called after the user finishes a download and chooses to view it. */
  public showPostDownloadInterstitial(): boolean {
    if (!this.isInitialized || !AD_UNIT_IDS.INTERSTITIAL) return false;

    const now = Date.now();
    if (now - this.lastInterstitialTimestamp < INTERSTITIAL_COOLDOWN_MS) {
      return false;
    }
    if (!this.interstitial || !this.isInterstitialLoaded) {
      this.preloadInterstitial();
      return false;
    }

    try {
      const showPromise = this.interstitial.show();
      this.lastInterstitialTimestamp = now;
      void AsyncStorage.setItem(
        STORAGE_KEYS.LAST_INTERSTITIAL,
        now.toString(),
      ).catch(() => {});
      showPromise.catch((error: unknown) => {
        this.isInterstitialLoaded = false;
        console.warn("[AdService] Could not show interstitial ad:", error);
        setTimeout(() => this.preloadInterstitial(), 30000);
      });
      return true;
    } catch (error) {
      console.warn("[AdService] Could not show interstitial ad:", error);
      return false;
    }
  }
}

export const AdService = new AdServiceClass();
