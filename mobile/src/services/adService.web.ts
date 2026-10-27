export const AD_UNIT_IDS = {
  BANNER_HISTORY: "ca-app-pub-3940256099942544/6300978111",
  INTERSTITIAL: "ca-app-pub-3940256099942544/1033173712",
  REWARDED_4K: "ca-app-pub-3940256099942544/5224354917",
};

class AdServiceWeb {
  public async initialize(): Promise<void> {}
  public preloadInterstitial(): void {}
  public preloadRewarded(): void {}
  public async is4KUnlocked(): Promise<boolean> {
    return true;
  }
  public async grant4KUnlock(): Promise<void> {}
  public showRewardedAd(onEarned: () => void, _onDismissedOrFailed?: () => void): void {
    onEarned();
  }
  public showPostDownloadInterstitial(): boolean {
    return false;
  }
}

export const AdService = new AdServiceWeb();
