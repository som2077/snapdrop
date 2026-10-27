/**
 * iOS Human Interface Guidelines (HIG) Color Tokens for SnapDrop
 * Refined dark appearance with OLED black surfaces, elevated grouped cards,
 * vibrant Apple System Accents, and accessible Dynamic Type contrast.
 */
export const Colors = {
  // Backgrounds - Apple HIG Layered Surfaces
  background: "#000000", // System Background (OLED True Black)
  backgroundCard: "#1C1C1E", // Secondary System Background (Grouped cards, sheets)
  backgroundElevated: "#2C2C2E", // Tertiary System Background (Elevated cards, modals)
  backgroundInput: "#1C1C1E", // Search & Input Field Fill
  backgroundGlass: "rgba(28, 28, 30, 0.88)", // Frosted Acrylic/Vibrancy
  backgroundSecondary: "#1C1C1E",
  backgroundTertiary: "#2C2C2E",
  backgroundQuaternary: "#3A3A3C",
  systemFill: "rgba(120, 120, 128, 0.20)",
  secondarySystemFill: "rgba(120, 120, 128, 0.16)",
  tertiarySystemFill: "rgba(118, 118, 128, 0.12)",

  // Primary Accent (Signature Amber Gold #FF9F0A - Apple System Orange)
  primary: "#FF9F0A",
  primaryHover: "#F59300",
  primaryActive: "#E08300",
  primaryText: "#000000",
  primaryMuted: "rgba(255, 159, 10, 0.15)",
  primaryGlow: "rgba(255, 159, 10, 0.28)",

  // Apple System Palette
  systemBlue: "#0A84FF",
  systemGreen: "#30D158",
  systemIndigo: "#5E5CE6",
  systemOrange: "#FF9F0A",
  systemPink: "#FF375F",
  systemPurple: "#BF5AF2",
  systemRed: "#FF453A",
  systemTeal: "#64D2FF",
  systemYellow: "#FFD60A",

  // Borders & Hairline Dividers (Apple Separator Standard)
  border: "rgba(255, 255, 255, 0.10)",
  borderLight: "rgba(255, 255, 255, 0.06)",
  borderActive: "#FF9F0A",
  divider: "rgba(255, 255, 255, 0.08)",
  separator: "rgba(84, 84, 88, 0.65)",

  // Typography - Apple Dynamic Type Label Roles
  text: "#FFFFFF", // Label (Primary Text)
  textSecondary: "#8E8E93", // Secondary Label
  textMuted: "#636366", // Tertiary Label
  textDim: "#48484A", // Quaternary Label

  // Semantic
  success: "#30D158",
  warning: "#FF9F0A",
  danger: "#FF453A",
  info: "#0A84FF",

  // Media Categories
  musicAccent: "#BF5AF2",
  musicBg: "rgba(191, 90, 242, 0.15)",
  videoAccent: "#0A84FF",
  videoBg: "rgba(10, 132, 255, 0.15)",
  photoAccent: "#FF375F",
  photoBg: "rgba(255, 55, 95, 0.15)",

  // Tag badges
  tagLowBg: "#2C2C2E",
  tagLowText: "#8E8E93",
  tagSlowBg: "rgba(255, 69, 58, 0.18)",
  tagSlowText: "#FF453A",
  tagHqBg: "rgba(48, 209, 88, 0.18)",
  tagHqText: "#30D158",

  // iOS Navigation Bar & Tab Bar
  tabBarBg: "rgba(18, 18, 20, 0.94)",
  tabBarBorder: "rgba(255, 255, 255, 0.12)",
  tabActivePill: "rgba(255, 159, 10, 0.18)",
  tabActiveIcon: "#FF9F0A",
  tabActiveText: "#FF9F0A",
  tabInactiveIcon: "#8E8E93",
  tabInactiveText: "#8E8E93",
  tabActive: "#FF9F0A",
  tabInactive: "#8E8E93",
};
