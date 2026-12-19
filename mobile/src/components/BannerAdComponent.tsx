import React, { useState } from "react";
import { View, StyleSheet, Platform } from "react-native";
import { AD_UNIT_IDS } from "../services/adService";

let BannerAd: any = null;
let BannerAdSize: any = null;

try {
  // The native ads module is absent in Expo Go; defer loading until available.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const gma = require("react-native-google-mobile-ads");
  BannerAd = gma.BannerAd;
  BannerAdSize = gma.BannerAdSize;
} catch {
  // Not available in web or unlinked dev
}

interface BannerAdComponentProps {
  unitId?: string;
}

export const BannerAdComponent: React.FC<BannerAdComponentProps> = ({
  unitId = AD_UNIT_IDS.BANNER_HISTORY,
}) => {
  const [hasError, setHasError] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);

  if (Platform.OS === "web" || !BannerAd || !BannerAdSize || hasError) {
    return null;
  }

  return (
    <View style={[styles.container, !isLoaded && styles.hidden]}>
      <BannerAd
        unitId={unitId}
        size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
        requestOptions={{
          requestNonPersonalizedAdsOnly: false,
        }}
        onAdLoaded={() => {
          setIsLoaded(true);
        }}
        onAdFailedToLoad={(error: any) => {
          console.log("[BannerAdComponent] Failed to load banner:", error);
          setHasError(true);
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    justifyContent: "center",
    marginVertical: 12,
    width: "100%",
  },
  hidden: {
    height: 0,
    opacity: 0,
    overflow: "hidden",
  },
});
