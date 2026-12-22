"use client";

/**
 * Shared pieces of the guard-tour screens: Web NFC (Chrome on Android), GPS,
 * the checkpoint link written to tags and printed in QR codes, and API types.
 */

export type Scan = {
  id: string;
  checkpointId: string;
  checkpointName: string | null;
  roundId: string | null;
  guard: { userId: string; fullName: string | null };
  scannedAt: string;
  method: "nfc" | "link" | "qr" | "manual";
  verified: boolean;
  distanceMeters: number | null;
  accuracyMeters: number | null;
  outOfRange: boolean;
  outOfOrder: boolean;
  note: string | null;
};
export type RoundPoint = { id: string; name: string; position: number; zone: string | null; scan: Scan | null };
export type Round = {
  id: string;
  routeId: string;
  routeName: string | null;
  guard: { userId: string; fullName: string | null };
  status: "in_progress" | "completed" | "incomplete";
  startedAt: string;
  finishedAt: string | null;
  note: string | null;
  total: number;
  done: number;
  checkpoints: RoundPoint[];
};
export type Checkpoint = {
  id: string;
  name: string;
  locationDetail: string | null;
  zone: string | null;
  hasTag: boolean;
  tagUid?: string | null;
  linkCode?: string;
  latitude: number | null;
  longitude: number | null;
  radiusMeters: number;
  isActive: boolean;
  sortOrder: number;
};
export type Route = {
  id: string;
  name: string;
  description: string | null;
  startTime: string;
  endTime: string;
  intervalMinutes: number;
  graceMinutes: number;
  daysOfWeek: number[];
  timezone: string;
  enforceOrder: boolean;
  isActive: boolean;
  checkpoints: Array<{ id: string; name: string; position: number; zone?: string | null }>;
  onDuty?: boolean;
};
export type Report = {
  id: string;
  checkpointId: string | null;
  checkpointName: string | null;
  roundId: string | null;
  guard: { userId: string; fullName: string | null };
  severity: "info" | "warning" | "urgent";
  description: string;
  status: "open" | "resolved";
  createdAt: string;
  resolvedAt: string | null;
  resolvedByName: string | null;
  resolutionNote: string | null;
};
export type ScanResult = {
  scan: Scan;
  checkpoint: { id: string; name: string; zone: string | null };
  duplicate: boolean;
  roundStarted: boolean;
  round: Round | null;
};

/** The link stored in a tag and in its QR code. `via=qr` tells the two apart. */
export function checkpointLink(orgSlug: string, linkCode: string, via: "tag" | "qr" = "tag") {
  const origin = typeof window === "undefined" ? "https://litehubs.com" : window.location.origin;
  return `${origin}/${orgSlug}/patrol-scan/${linkCode}${via === "qr" ? "?via=qr" : ""}`;
}
/** Link code out of a URL read from a tag (if it is one of ours). */
export function linkCodeFrom(url: string | null | undefined) {
  const match = String(url ?? "").match(/\/patrol-scan\/([0-9a-f]{16,64})/i);
  return match ? match[1]!.toLowerCase() : null;
}

// ------------------------------------------------------------- Web NFC ----
type NdefRecord = { recordType: string; data?: DataView; encoding?: string };
type NdefReadingEvent = Event & { serialNumber: string; message: { records: NdefRecord[] } };
type NdefReaderLike = EventTarget & {
  scan: (options?: { signal?: AbortSignal }) => Promise<void>;
  write: (message: { records: Array<{ recordType: string; data: string }> }, options?: { signal?: AbortSignal; overwrite?: boolean }) => Promise<void>;
};
const Reader = () => (globalThis as unknown as { NDEFReader?: new () => NdefReaderLike }).NDEFReader;

/** Chrome on Android with NFC. iPhones and computers return false. */
export const nfcSupported = () => typeof window !== "undefined" && Boolean(Reader()) && window.isSecureContext;

export type TagRead = { serialNumber: string; url: string | null };

/** Waits for one tag; resolves with its serial number and the link stored in it. */
export function readTag(signal: AbortSignal): Promise<TagRead> {
  return new Promise((resolve, reject) => {
    const Ctor = Reader();
    if (!Ctor) return reject(new Error("nfc_unsupported"));
    const reader = new Ctor();
    const onReading = (event: Event) => {
      const reading = event as NdefReadingEvent;
      let url: string | null = null;
      for (const record of reading.message?.records ?? []) {
        if ((record.recordType === "url" || record.recordType === "absolute-url") && record.data) {
          url = new TextDecoder(record.encoding || "utf-8").decode(record.data);
          break;
        }
      }
      cleanup();
      resolve({ serialNumber: reading.serialNumber ?? "", url });
    };
    const onError = () => { cleanup(); reject(new Error("nfc_read_error")); };
    const cleanup = () => {
      reader.removeEventListener("reading", onReading);
      reader.removeEventListener("readingerror", onError);
    };
    reader.addEventListener("reading", onReading);
    reader.addEventListener("readingerror", onError);
    signal.addEventListener("abort", () => { cleanup(); reject(new DOMException("Aborted", "AbortError")); });
    reader.scan({ signal }).catch((error) => { cleanup(); reject(error); });
  });
}

/** Writes the checkpoint link into the next tag held to the phone. */
export async function writeTag(url: string, signal: AbortSignal) {
  const Ctor = Reader();
  if (!Ctor) throw new Error("nfc_unsupported");
  const reader = new Ctor();
  await reader.write({ records: [{ recordType: "url", data: url }] }, { signal, overwrite: true });
}

/** Human message for a Web NFC failure. */
export function nfcError(error: unknown, fr: boolean) {
  const name = error instanceof DOMException ? error.name : error instanceof Error ? error.message : "";
  if (name === "AbortError") return null;
  if (name === "NotAllowedError")
    return fr ? "Autorisez le NFC pour litehubs.com (icône à gauche de l’adresse), puis réessayez." : "Allow NFC for this site, then try again.";
  if (name === "NotSupportedError" || name === "nfc_unsupported")
    return fr ? "Ce téléphone ne lit pas le NFC depuis le navigateur. Utilisez Chrome sur Android, avec le NFC activé." : "This phone cannot read NFC from the browser. Use Chrome on Android with NFC on.";
  if (name === "NotReadableError")
    return fr ? "Le NFC est désactivé : activez-le dans les réglages du téléphone." : "NFC is off: turn it on in the phone settings.";
  if (name === "NetworkError")
    return fr ? "La lecture a été interrompue : gardez le téléphone immobile sur l’étiquette." : "Reading was interrupted: hold the phone still on the tag.";
  return fr ? "Lecture de l’étiquette impossible. Réessayez." : "Could not read the tag. Try again.";
}

// ----------------------------------------------------------------- GPS ----
export type Position = { latitude: number; longitude: number; accuracyMeters: number };
/** Best effort: never blocks a scan for more than `timeout` ms. */
export function currentPosition(timeout = 8000): Promise<Position | null> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return resolve(null);
    const timer = window.setTimeout(() => resolve(null), timeout + 500);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        window.clearTimeout(timer);
        resolve({ latitude: position.coords.latitude, longitude: position.coords.longitude, accuracyMeters: Math.round(position.coords.accuracy) });
      },
      () => { window.clearTimeout(timer); resolve(null); },
      { enableHighAccuracy: true, timeout, maximumAge: 15000 },
    );
  });
}

/** Short vibration on phones that support it. */
export const buzz = (pattern: number | number[]) => {
  try { navigator.vibrate?.(pattern); } catch { /* not available */ }
};

export const methodLabel = (method: Scan["method"], fr: boolean) =>
  ({ nfc: fr ? "NFC vérifié" : "Verified NFC", link: fr ? "Lien de l’étiquette" : "Tag link", qr: "QR code", manual: fr ? "Saisie manuelle" : "Manual" })[method];

export const timeAgo = (iso: string | null | undefined, fr: boolean) => {
  if (!iso) return fr ? "jamais" : "never";
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return fr ? "à l’instant" : "just now";
  if (minutes < 60) return fr ? `il y a ${minutes} min` : `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return fr ? `il y a ${hours} h ${String(minutes % 60).padStart(2, "0")}` : `${hours} h ${minutes % 60} min ago`;
  return new Date(iso).toLocaleString(fr ? "fr-FR" : "en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
};
export const clock = (iso: string | null | undefined, fr: boolean) =>
  iso ? new Date(iso).toLocaleTimeString(fr ? "fr-FR" : "en-GB", { hour: "2-digit", minute: "2-digit" }) : "—";
