export const AD_UNIT_IDS = {
  BANNER: null,
  INTERSTITIAL: null,
  REWARDED_4K: null,
};

class AdServiceWeb {
  public async initialize(): Promise<void> {}
  public preloadInterstitial(): void {}
  public preloadRewarded(): void {}
  public async is4KUnlocked(): Promise<boolean> {
    return true;
  }
  public async grant4KUnlock(): Promise<void> {}
  public showRewardedAd(_onEarned: () => void, _onDismissedOrFailed?: () => void): void {
    // Web has no ad request; 4K is already available without this gate there.
  }
  public showPostDownloadInterstitial(): boolean {
    return false;
  }
}

export const AdService = new AdServiceWeb();
