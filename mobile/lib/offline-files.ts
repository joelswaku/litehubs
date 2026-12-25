/**
 * Documents opened from the app (PDFs) and the clean-up of anything older
 * versions kept on the phone. LiteHubs works online only: no file is kept.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { tr } from "./i18n";

const DIR = `${FileSystem.documentDirectory ?? ""}offline/`;
const INDEX = "lh.files.index";
const safe = (key: string) => key.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(-150);

/** Online only: no file is kept for later use. */
export const localFile = (_key: string): string | null => null;

/**
 * Opens a protected document (PDF…) with the phone's viewer. It is fetched
 * now (network needed) into a temporary file, never kept for offline use.
 */
export async function openDocument(url: string, key: string, headers: Record<string, string>, online: boolean) {
  if (!online) throw new Error(tr("Pas de réseau : le document ne peut pas être ouvert. Réessayez quand le réseau revient.", "No network: the document cannot be opened. Try again when the network is back."));
  const target = `${FileSystem.cacheDirectory ?? ""}${safe(key)}`;
  const result = await FileSystem.downloadAsync(url, target, { headers });
  if (result.status < 200 || result.status >= 300) {
    await FileSystem.deleteAsync(target, { idempotent: true });
    throw new Error(`Ouverture impossible (${result.status})`);
  }
  await Sharing.shareAsync(target, { mimeType: result.headers["Content-Type"] ?? result.headers["content-type"] ?? "application/pdf", dialogTitle: tr("Ouvrir le document", "Open the document") });
}

/**
 * Removes everything kept for offline use (saved pages and downloaded files).
 * Called at sign-out and when another person signs in on the same phone, so a
 * shared company phone never shows one employee's pay or messages to the next.
 * Pending entries of the outbox are kept: they belong to their author.
 */
export async function wipeOfflineData() {
  const keys = await AsyncStorage.getAllKeys().catch(() => [] as readonly string[]);
  await AsyncStorage.multiRemove(keys.filter((key) => key.startsWith("lh.cache.") || key.startsWith("lh.warm.") || key.startsWith("lh.patrol.offline.") || key === INDEX)).catch(() => {});
  await FileSystem.deleteAsync(DIR, { idempotent: true }).catch(() => {});
}
const LAST_USER = "lh.offline.user";
/** Offline data is for one person: a different person signing in starts clean. */
export async function offlineDataFor(userId: string) {
  const previous = await AsyncStorage.getItem(LAST_USER).catch(() => null);
  if (previous && previous !== userId) await wipeOfflineData();
  if (previous !== userId) await AsyncStorage.setItem(LAST_USER, userId).catch(() => {});
}

