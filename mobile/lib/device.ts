/** Phone features: NFC tags, GPS position, vibration, ids. */
import { Platform } from "react-native";
import * as Crypto from "expo-crypto";
import * as Haptics from "expo-haptics";
import * as Location from "expo-location";
import NfcManager, { Ndef, NfcTech, type TagEvent } from "react-native-nfc-manager";

let started: Promise<boolean> | null = null;
/** True when the phone has NFC (it may still be switched off). */
export function nfcAvailable() {
  if (!started)
    started = NfcManager.isSupported()
      .then(async (supported) => { if (supported) await NfcManager.start(); return supported; })
      .catch(() => false);
  return started;
}
export const nfcEnabled = () => NfcManager.isEnabled().catch(() => true);
export const openNfcSettings = () => NfcManager.goToNfcSetting().catch(() => null);

export type TagRead = { serialNumber: string | null; url: string | null };

function urlOf(tag: TagEvent | null) {
  for (const record of tag?.ndefMessage ?? []) {
    try {
      if (Ndef.isType(record, Ndef.TNF_WELL_KNOWN, Ndef.RTD_URI)) return Ndef.uri.decodePayload(new Uint8Array(record.payload as number[]));
      if (record.tnf === Ndef.TNF_ABSOLUTE_URI) return String.fromCharCode(...(record.type as number[]));
    } catch { /* unreadable record */ }
  }
  return null;
}

/**
 * Waits for one tag. On iPhone the system shows its own "Ready to scan" sheet
 * with `prompt`; on Android the phone just needs to touch the tag.
 */
export async function readTag(prompt: string): Promise<TagRead> {
  await nfcAvailable();
  try {
    await NfcManager.requestTechnology([NfcTech.Ndef, NfcTech.NfcA, NfcTech.MifareIOS], { alertMessage: prompt });
    const tag = await NfcManager.getTag();
    if (Platform.OS === "ios") await NfcManager.setAlertMessageIOS("✓");
    return { serialNumber: tag?.id ? String(tag.id).replace(/[^0-9a-fA-F]/g, "").toUpperCase() || null : null, url: urlOf(tag) };
  } finally {
    await NfcManager.cancelTechnologyRequest().catch(() => null);
  }
}

/** Reads the chip serial and writes the checkpoint link in one touch. */
export async function programTag(url: string, prompt: string): Promise<string | null> {
  await nfcAvailable();
  try {
    await NfcManager.requestTechnology(NfcTech.Ndef, { alertMessage: prompt });
    const tag = await NfcManager.getTag();
    const bytes = Ndef.encodeMessage([Ndef.uriRecord(url)]);
    if (!bytes) throw new Error("encode");
    await NfcManager.ndefHandler.writeNdefMessage(bytes);
    if (Platform.OS === "ios") await NfcManager.setAlertMessageIOS("✓");
    return tag?.id ? String(tag.id).replace(/[^0-9a-fA-F]/g, "").toUpperCase() : null;
  } finally {
    await NfcManager.cancelTechnologyRequest().catch(() => null);
  }
}
export const cancelNfc = () => NfcManager.cancelTechnologyRequest().catch(() => null);

/** True when the user cancelled the NFC sheet (iPhone) or the read was stopped. */
export function nfcCancelled(error: unknown) {
  const text = String((error as { message?: string } | null)?.message ?? error ?? "").toLowerCase();
  return text.includes("cancel") || text.includes("user canceled") || text.includes("invalidate");
}

export type Position = { latitude: number; longitude: number; accuracyMeters: number };
/** Best effort, never longer than `timeout` ms; null without permission or fix. */
export async function currentPosition(timeout = 6000): Promise<Position | null> {
  try {
    const permission = await Location.getForegroundPermissionsAsync();
    const granted = permission.granted || (permission.canAskAgain && (await Location.requestForegroundPermissionsAsync()).granted);
    if (!granted) return null;
    const fix = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), timeout)),
    ]);
    const last = fix ?? (await Location.getLastKnownPositionAsync({ maxAge: 120000 }));
    if (!last) return null;
    return { latitude: last.coords.latitude, longitude: last.coords.longitude, accuracyMeters: Math.round(last.coords.accuracy ?? 0) };
  } catch {
    return null;
  }
}

export const buzz = {
  ok: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => null),
  warn: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => null),
  error: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => null),
};

export const newId = () => Crypto.randomUUID().replace(/-/g, "");

/** Same one-way fingerprint as the server (patrols.service tagFingerprint). */
export async function fingerprint(organizationId: string, value: string) {
  const hex = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `${organizationId}:${value}`);
  return hex.slice(0, 32);
}

/** Link code out of a checkpoint link (tag or QR). */
export function linkCodeFrom(url: string | null | undefined) {
  const match = String(url ?? "").match(/\/patrol-scan\/([0-9a-f]{16,64})/i);
  return match ? match[1]!.toLowerCase() : null;
}
export const viaQr = (url: string | null | undefined) => /[?&]via=qr\b/.test(String(url ?? ""));
