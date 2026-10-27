/**
 * iOS Human Interface Guidelines (HIG) Color Tokens for SnapDrop
 * Matched with refence/1.jpeg and refence/2.jpeg:
 * Dark Charcoal (#171717) surfaces, elevated grouped cards (#1F1F21),
 * Signature Gold/Yellow (#FFC107) accent, and crisp contrast.
 */
export const Colors = {
  // Backgrounds - Matched from refence/1.jpeg & 2.jpeg (RGB 23, 23, 23 = #171717)
  background: "#171717",
  backgroundCard: "#1F1F21",
  backgroundElevated: "#28282B",
  backgroundInput: "#141416",
  backgroundGlass: "rgba(23, 23, 23, 0.92)",
  backgroundSecondary: "#1F1F21",
  backgroundTertiary: "#28282B",
  backgroundQuaternary: "#343438",
  systemFill: "rgba(255, 255, 255, 0.08)",
  secondarySystemFill: "rgba(255, 255, 255, 0.06)",
  tertiarySystemFill: "rgba(255, 255, 255, 0.04)",

  // Primary Accent: Warm Amber Gold / Yellow (#FFC107 / #FFCC00 from 1.jpeg & 2.jpeg)
  primary: "#FFC107",
  primaryHover: "#FFB300",
  primaryActive: "#FFA000",
  primaryText: "#000000",
  primaryMuted: "rgba(255, 193, 7, 0.15)",
  primaryGlow: "rgba(255, 193, 7, 0.28)",

  // Apple System Palette
  systemBlue: "#0A84FF",
  systemGreen: "#30D158",
  systemIndigo: "#5E5CE6",
  systemOrange: "#FF9F0A",
  systemPink: "#FF375F",
  systemPurple: "#BF5AF2",
  systemRed: "#FF453A",
  systemTeal: "#64D2FF",
  systemYellow: "#FFC107",

  // Borders & Hairline Dividers
  border: "rgba(255, 255, 255, 0.10)",
  borderLight: "rgba(255, 255, 255, 0.06)",
  borderActive: "#FFC107",
  divider: "rgba(255, 255, 255, 0.08)",
  separator: "rgba(84, 84, 88, 0.50)",

  // Typography - Apple Dynamic Type Label Roles
  text: "#FFFFFF",
  textSecondary: "#8E8E93",
  textMuted: "#636366",
  textDim: "#48484A",

  // Semantic
  success: "#30D158",
  warning: "#FFC107",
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
  tagLowBg: "#28282B",
  tagLowText: "#8E8E93",
  tagSlowBg: "rgba(255, 69, 58, 0.18)",
  tagSlowText: "#FF453A",
  tagHqBg: "rgba(48, 209, 88, 0.18)",
  tagHqText: "#30D158",

  // iOS Navigation Bar & Tab Bar (Navbar) matching refence/1.jpeg & 2.jpeg
  tabBarBg: "#171717",
  tabBarBorder: "rgba(255, 255, 255, 0.08)",
  tabActivePill: "rgba(255, 255, 255, 0.10)",
  tabActiveIcon: "#FFFFFF",
  tabActiveText: "#FFFFFF",
  tabInactiveIcon: "#8E8E93",
  tabInactiveText: "#8E8E93",
  tabActive: "#FFFFFF",
  tabInactive: "#8E8E93",
};
