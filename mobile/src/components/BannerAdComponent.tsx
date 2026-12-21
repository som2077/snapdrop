import React, { useEffect, useState } from "react";
import { View, StyleSheet, Platform } from "react-native";
import { AD_UNIT_IDS, AdService } from "../services/adService";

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
  unitId?: string | null;
  bottomOffset?: number;
  onVisibilityChange?: (visible: boolean) => void;
}

export const BannerAdComponent: React.FC<BannerAdComponentProps> = ({
  unitId = AD_UNIT_IDS.BANNER,
  bottomOffset = 0,
  onVisibilityChange,
}) => {
  const [hasError, setHasError] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const [adsReady, setAdsReady] = useState(false);

  useEffect(() => {
    let isMounted = true;
    if (!unitId) return () => { isMounted = false; };

    void AdService.initialize().then((ready) => {
      if (isMounted) setAdsReady(ready);
    });

    return () => {
      isMounted = false;
      onVisibilityChange?.(false);
    };
  }, [onVisibilityChange, unitId]);

  if (
    Platform.OS === "web" ||
    !unitId ||
    !adsReady ||
    !BannerAd ||
    !BannerAdSize ||
    hasError
  ) {
    return null;
  }

  return (
    <View
      pointerEvents={isLoaded ? "auto" : "none"}
      style={[styles.container, { bottom: bottomOffset }, !isLoaded && styles.hidden]}
    >
      <BannerAd
        unitId={unitId}
        size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
        onAdLoaded={() => {
          setIsLoaded(true);
          onVisibilityChange?.(true);
        }}
        onAdFailedToLoad={(error: any) => {
          console.log("[BannerAdComponent] Failed to load banner:", error);
          onVisibilityChange?.(false);
          setHasError(true);
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: "absolute",
    left: 0,
    right: 0,
    zIndex: 4,
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
  },
  hidden: {
    opacity: 0,
  },
});
