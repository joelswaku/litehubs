/**
 * Files kept on the phone (PDFs, training videos, images, documents) so they
 * open without network. An index in memory answers "is it here?" at once,
 * so screens can pick the local copy while rendering.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";

const DIR = `${FileSystem.documentDirectory ?? ""}offline/`;
const INDEX = "lh.files.index";
type Entry = { uri: string; savedAt: string; mime?: string };
let index: Record<string, Entry> = {};
let loaded: Promise<void> | null = null;

export function loadFileIndex() {
  if (!loaded) loaded = AsyncStorage.getItem(INDEX).then((value) => { index = value ? JSON.parse(value) : {}; }).catch(() => {});
  return loaded;
}
void loadFileIndex();
const saveIndex = () => AsyncStorage.setItem(INDEX, JSON.stringify(index));
const safe = (key: string) => key.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(-150);

/** The local copy of a file, if it was downloaded (synchronous). */
export const localFile = (key: string) => index[key]?.uri ?? null;

/** Downloads (or refreshes) a file to the phone; returns its local address. */
export async function keepOnPhone(url: string, key: string, headers: Record<string, string>, mime?: string) {
  await loadFileIndex();
  await FileSystem.makeDirectoryAsync(DIR, { intermediates: true }).catch(() => {});
  const target = `${DIR}${safe(key)}`;
  const temporary = `${target}.part`;
  const result = await FileSystem.downloadAsync(url, temporary, { headers });
  if (result.status < 200 || result.status >= 300) {
    await FileSystem.deleteAsync(temporary, { idempotent: true });
    throw new Error(`Téléchargement impossible (${result.status})`);
  }
  await FileSystem.deleteAsync(target, { idempotent: true });
  await FileSystem.moveAsync({ from: temporary, to: target });
  index[key] = { uri: target, savedAt: new Date().toISOString(), mime: mime ?? result.headers["Content-Type"] ?? result.headers["content-type"] };
  await saveIndex();
  return target;
}

/** Opens a downloaded file with the phone's viewer (PDF reader, etc.). */
export async function openOnPhone(key: string) {
  const entry = index[key];
  if (!entry) return false;
  await Sharing.shareAsync(entry.uri, { mimeType: entry.mime ?? "application/pdf", dialogTitle: "Ouvrir le document" });
  return true;
}

/** Online: fresh copy then open. Offline: the copy already on the phone. */
export async function openDocument(url: string, key: string, headers: Record<string, string>, online: boolean) {
  if (online) {
    try { await keepOnPhone(url, key, headers); } catch (cause) { if (!localFile(key)) throw cause; }
  }
  if (!(await openOnPhone(key))) throw new Error("Pas de réseau, et ce document n’a pas encore été téléchargé sur ce téléphone.");
}

/**
 * Removes everything kept for offline use (saved pages and downloaded files).
 * Called at sign-out and when another person signs in on the same phone, so a
 * shared company phone never shows one employee's pay or messages to the next.
 * Pending entries of the outbox are kept: they belong to their author.
 */
export async function wipeOfflineData() {
  const keys = await AsyncStorage.getAllKeys().catch(() => [] as readonly string[]);
  await AsyncStorage.multiRemove(keys.filter((key) => key.startsWith("lh.cache.") || key.startsWith("lh.warm.") || key === INDEX)).catch(() => {});
  index = {};
  await FileSystem.deleteAsync(DIR, { idempotent: true }).catch(() => {});
}
const LAST_USER = "lh.offline.user";
/** Offline data is for one person: a different person signing in starts clean. */
export async function offlineDataFor(userId: string) {
  const previous = await AsyncStorage.getItem(LAST_USER).catch(() => null);
  if (previous && previous !== userId) await wipeOfflineData();
  if (previous !== userId) await AsyncStorage.setItem(LAST_USER, userId).catch(() => {});
}

/** Space used by downloaded files, for the profile screen. */
export async function offlineFilesSize() {
  await loadFileIndex();
  let total = 0;
  for (const entry of Object.values(index)) {
    const info = await FileSystem.getInfoAsync(entry.uri).catch(() => null);
    if (info?.exists && "size" in info) total += info.size ?? 0;
  }
  return { count: Object.keys(index).length, bytes: total };
}
