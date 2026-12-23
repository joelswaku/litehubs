/** Recording a checkpoint scan: online at once, otherwise kept on the phone. */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ApiError, OfflineError } from "./auth";
import { currentPosition, fingerprint, newId } from "./device";
import type { OutboxItem } from "./outbox";

export type Scan = {
  id: string; checkpointId: string; checkpointName: string | null; scannedAt: string;
  method: "nfc" | "link" | "qr" | "manual"; verified: boolean; outOfRange: boolean; outOfOrder: boolean; distanceMeters: number | null;
};
export type RoundPoint = { id: string; name: string; position: number; zone: string | null; scan: Scan | null };
export type Round = { id: string; routeId: string; routeName: string | null; status: "in_progress" | "completed" | "incomplete"; startedAt: string; total: number; done: number; checkpoints: RoundPoint[] };
export type Route = { id: string; name: string; startTime: string; endTime: string; intervalMinutes: number; onDuty?: boolean; checkpoints: Array<{ id: string; name: string; position: number; zone?: string | null }> };
export type Fingerprint = { checkpointId: string; name: string; zone: string | null; tag: string | null; link: string };
export type MyPatrol = { routes: Route[]; round: Round | null; recentRounds: Round[]; fingerprints: Fingerprint[] };
export type ScanResult = { scan: Scan; checkpoint: { id: string; name: string; zone: string | null }; duplicate: boolean; roundStarted: boolean; round: Round | null };

export type ScanOutcome =
  | { kind: "online"; result: ScanResult }
  | { kind: "offline"; checkpoint: Fingerprint | null; at: string }
  | { kind: "error"; message: string };

type Api = <T = any>(method: string, path: string, body?: unknown, options?: { idempotencyKey?: string }) => Promise<T>;

/** Points scanned offline, per round in progress, to show progress without network. */
export const offlineScansKey = (userId: string) => `lh.patrol.offline.${userId}`;
export async function rememberOfflineScan(userId: string, checkpointId: string, at: string) {
  const key = offlineScansKey(userId);
  const list = JSON.parse((await AsyncStorage.getItem(key)) ?? "[]") as Array<{ checkpointId: string; at: string }>;
  list.push({ checkpointId, at });
  await AsyncStorage.setItem(key, JSON.stringify(list.slice(-200)));
}
export async function offlineScans(userId: string) {
  return JSON.parse((await AsyncStorage.getItem(offlineScansKey(userId))) ?? "[]") as Array<{ checkpointId: string; at: string }>;
}
export const clearOfflineScans = (userId: string) => AsyncStorage.removeItem(offlineScansKey(userId));

export async function recordScan(options: {
  api: Api;
  orgPath: (path: string) => string;
  organizationId: string;
  userId: string;
  method: "nfc" | "link" | "qr";
  tagUid?: string | null;
  linkCode?: string | null;
  roundId?: string | null;
  fingerprints: Fingerprint[];
  queue: (item: Omit<OutboxItem, "createdAt">) => Promise<void>;
}): Promise<ScanOutcome> {
  const scannedAt = new Date().toISOString();
  const clientId = newId();
  const position = await currentPosition(5000);
  const body = {
    method: options.method,
    tagUid: options.tagUid || undefined,
    linkCode: options.linkCode || undefined,
    roundId: options.roundId || undefined,
    scannedAt,
    clientId,
    ...(position ?? {}),
  };
  try {
    const result = await options.api<ScanResult>("POST", options.orgPath("patrols/scan"), body, { idempotencyKey: clientId });
    return { kind: "online", result };
  } catch (error) {
    if (!(error instanceof OfflineError)) {
      const reason = error instanceof ApiError ? (error.details as { reason?: string } | undefined)?.reason : undefined;
      return {
        kind: "error",
        message: reason === "unknown_tag" ? "Étiquette inconnue : ce n’est pas un point de contrôle de l’entreprise."
          : reason === "inactive_checkpoint" ? "Ce point de contrôle n’est plus utilisé."
          : error instanceof Error ? error.message : String(error),
      };
    }
    // No network: recognise the point from the saved fingerprints and keep the scan.
    let match: Fingerprint | null = null;
    if (options.tagUid) {
      const hash = await fingerprint(options.organizationId, options.tagUid);
      match = options.fingerprints.find((item) => item.tag === hash) ?? null;
    }
    if (!match && options.linkCode) {
      const hash = await fingerprint(options.organizationId, options.linkCode);
      match = options.fingerprints.find((item) => item.link === hash) ?? null;
    }
    if (!match && options.fingerprints.length)
      return { kind: "error", message: "Étiquette inconnue : ce n’est pas un point de contrôle de l’entreprise." };
    await options.queue({ id: clientId, kind: "scan", label: `Scan — ${match?.name ?? "point"} à ${new Date(scannedAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`, path: options.orgPath("patrols/scan"), body });
    if (match) await rememberOfflineScan(options.userId, match.checkpointId, scannedAt);
    return { kind: "offline", checkpoint: match, at: scannedAt };
  }
}
