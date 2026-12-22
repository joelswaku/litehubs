import Constants from "expo-constants";

/** litehubs.com, or a test server through EXPO_PUBLIC_SITE_URL. */
export const SITE_URL = String((Constants.expoConfig?.extra as { siteUrl?: string } | undefined)?.siteUrl ?? "https://litehubs.com").replace(/\/$/, "");
export const API_URL = `${SITE_URL}/api/v1`;

export const COLORS = {
  brand: "#166534",
  brandDark: "#14532d",
  accent: "#eab308",
  ink: "#111827",
  inkSoft: "#4b5563",
  muted: "#9ca3af",
  line: "#e5e7eb",
  page: "#f6f7f5",
  card: "#ffffff",
  good: "#16a34a",
  goodBg: "#dcfce7",
  warn: "#b45309",
  warnBg: "#fef3c7",
  bad: "#dc2626",
  badBg: "#fee2e2",
};
