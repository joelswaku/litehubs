/**
 * LiteHubs phone app for employees: daily work, security rounds with NFC tags
 * (iPhone and Android), and the employee pages of litehubs.com. Administration
 * stays on the website.
 *
 * Same Expo account as LiteEvent ("okapiapp"), separate app and store listing.
 * Run `eas init` once in this folder to create the EAS project and fill
 * EAS_PROJECT_ID (or extra.eas.projectId below).
 */
// @ts-check
/** EAS project @okapiapp/litehubs (id from `npx eas project:info`). */
const PROJECT_ID = process.env.EAS_PROJECT_ID || "9425b3f5-c529-4b0d-8576-151665c86bcf";

/** @param {import("expo/config").ConfigContext} ctx @returns {import("expo/config").ExpoConfig} */
module.exports = ({ config }) => ({
  ...config,
  owner: "okapiapp",
  name: "LiteHubs",
  slug: "litehubs",
  version: "1.0.0",
  orientation: "portrait",
  scheme: "litehubs",
  userInterfaceStyle: "light",
  icon: "./assets/icon.png",
  splash: { image: "./assets/splash.png", resizeMode: "contain", backgroundColor: "#ffffff" },
  assetBundlePatterns: ["**/*"],
  runtimeVersion: { policy: "appVersion" },
  ...(PROJECT_ID ? { updates: { url: `https://u.expo.dev/${PROJECT_ID}` } } : {}),
  ios: {
    bundleIdentifier: "com.litehubs.app",
    buildNumber: "1",
    supportsTablet: false,
    infoPlist: {
      NFCReaderUsageDescription: "LiteHubs reads the NFC tags at security checkpoints to record your round.",
      NSLocationWhenInUseUsageDescription: "LiteHubs records where each checkpoint scan is made so your supervisor can verify the round.",
      NSCameraUsageDescription: "LiteHubs scans the QR codes at security checkpoints.",
      ITSAppUsesNonExemptEncryption: false,
    },
    entitlements: {
      "com.apple.developer.nfc.readersession.formats": ["NDEF", "TAG"],
    },
    // Opening litehubs.com links from tags and QR codes in the app (needs the
    // apple-app-site-association file on litehubs.com — see mobile/README.md).
    associatedDomains: ["applinks:litehubs.com"],
  },
  android: {
    package: "com.litehubs.app",
    versionCode: 1,
    adaptiveIcon: { foregroundImage: "./assets/adaptive-icon.png", backgroundColor: "#FFFFFF" },
    permissions: ["NFC", "CAMERA", "VIBRATE", "INTERNET", "ACCESS_NETWORK_STATE", "ACCESS_FINE_LOCATION", "ACCESS_COARSE_LOCATION"],
    blockedPermissions: ["com.google.android.gms.permission.AD_ID"],
    intentFilters: [
      {
        action: "VIEW",
        autoVerify: true,
        data: [{ scheme: "https", host: "litehubs.com", pathPattern: "/.*/patrol-scan/.*" }],
        category: ["BROWSABLE", "DEFAULT"],
      },
    ],
  },
  plugins: [
    "expo-router",
    "expo-secure-store",
    [
      "react-native-nfc-manager",
      {
        nfcPermission: "LiteHubs reads the NFC tags at security checkpoints to record your round.",
        selectIdentifiers: [],
        systemCodes: [],
        includeNdefEntitlement: true,
      },
    ],
    ["expo-location", { locationWhenInUsePermission: "LiteHubs records where each checkpoint scan is made so your supervisor can verify the round." }],
    ["expo-camera", { cameraPermission: "LiteHubs scans the QR codes at security checkpoints." }],
  ],
  extra: {
    siteUrl: process.env.EXPO_PUBLIC_SITE_URL ?? "https://litehubs.com",
    ...(PROJECT_ID ? { eas: { projectId: PROJECT_ID } } : {}),
  },
});
