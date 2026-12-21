const isProductionBuild =
  process.env.EAS_BUILD_PROFILE === "production" ||
  process.env.APP_ENV === "production";

const productionAdmobIds = {
  androidAppId:
    process.env.ADMOB_ANDROID_APP_ID ||
    "ca-app-pub-6128782678213076~6370707779",
  androidBannerId:
    process.env.ADMOB_ANDROID_BANNER_ID ||
    "ca-app-pub-6128782678213076/6667734017",
  androidInterstitialId:
    process.env.ADMOB_ANDROID_INTERSTITIAL_ID ||
    "ca-app-pub-6128782678213076/8122773146",
  androidRewardedId:
    process.env.ADMOB_ANDROID_REWARDED_ID ||
    "ca-app-pub-6128782678213076/7789243996",
};

const productionAdmobValues = {
  ADMOB_ANDROID_APP_ID: productionAdmobIds.androidAppId,
  ADMOB_ANDROID_BANNER_ID: productionAdmobIds.androidBannerId,
  ADMOB_ANDROID_INTERSTITIAL_ID: productionAdmobIds.androidInterstitialId,
  ADMOB_ANDROID_REWARDED_ID: productionAdmobIds.androidRewardedId,
};

if (isProductionBuild) {
  const missing = Object.entries(productionAdmobValues)
    .filter(([, value]) => !value)
    .map(([name]) => name);

  if (missing.length > 0) {
    throw new Error(
      `Production AdMob configuration is incomplete. Set these environment variables before building: ${missing.join(", ")}`,
    );
  }
}

module.exports = ({ config }) => {
  const deviceTestBuild = process.env.SNAPDROP_DEVICE_TEST === "1";
  const androidAppId =
    isProductionBuild
      ? productionAdmobIds.androidAppId
      : "ca-app-pub-3940256099942544~3347511713";
  const iosAppId =
    process.env.ADMOB_IOS_APP_ID || "ca-app-pub-3940256099942544~1458002511";
  const adUnitConfig = [
    [
      "androidBannerId",
      isProductionBuild ? productionAdmobIds.androidBannerId : undefined,
    ],
    ["iosBannerId", process.env.ADMOB_IOS_BANNER_ID],
    [
      "androidInterstitialId",
      isProductionBuild ? productionAdmobIds.androidInterstitialId : undefined,
    ],
    ["iosInterstitialId", process.env.ADMOB_IOS_INTERSTITIAL_ID],
    [
      "androidRewardedId",
      isProductionBuild ? productionAdmobIds.androidRewardedId : undefined,
    ],
    ["iosRewardedId", process.env.ADMOB_IOS_REWARDED_ID],
  ].reduce((values, [configKey, value]) => {
    if (value) values[configKey] = value;
    return values;
  }, {});

  const plugins = (config.plugins || []).map((plugin) => {
    if (
      Array.isArray(plugin) &&
      plugin[0] === "react-native-google-mobile-ads"
    ) {
      return [
        plugin[0],
        {
          ...plugin[1],
          androidAppId,
          iosAppId,
          delayAppMeasurementInit: true,
          optimizeInitialization: true,
          optimizeAdLoading: true,
        },
      ];
    }

    return plugin;
  });

  return {
    ...config,
    ...(deviceTestBuild ? {
      name: "SnapDrop QA",
      scheme: "snapdrop-qa",
      android: { ...config.android, package: "com.social_downloader.app.qa" },
    } : {}),
    plugins,
    extra: {
      ...config.extra,
      admob: {
        enabled: isProductionBuild && !deviceTestBuild,
        useTestAds: !isProductionBuild || deviceTestBuild,
        ...adUnitConfig,
      },
    },
  };
};
