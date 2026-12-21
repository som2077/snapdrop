import { Colors } from "./colors";

/** Shared dimensions are density-independent React Native points. */
export const Design = {
  color: {
    canvas: Colors.background,
    homeCanvas: Colors.background,
    card: Colors.backgroundCard,
    raised: Colors.backgroundElevated,
    input: "#191919",
    sheet: Colors.backgroundElevated,
    text: Colors.text,
    secondaryText: Colors.textSecondary,
    mutedText: Colors.textMuted,
    accent: Colors.primary,
    accentText: Colors.primaryText,
    hairline: Colors.border,
    glassTint: "rgba(0,0,0,0.88)",
    modalDim: "rgba(0,0,0,0.62)",
  },
  space: { xs: 4, sm: 8, md: 12, base: 16, lg: 20, xl: 24, xxl: 32 },
  radius: { menu: 10, thumbnail: 12, card: 14, sheet: 24, pill: 999 },
  size: { touch: 44, input: 44, button: 50, nav: 46 },
  type: { screen: 19, sheet: 18, section: 16, row: 15, body: 16, meta: 13 },
} as const;
