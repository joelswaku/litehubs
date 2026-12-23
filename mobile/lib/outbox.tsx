/**
 * Work done without network is kept on the phone and sent as soon as the
 * network is back (patrol scans, reports). Each item keeps the moment it was
 * made; the server records it once even if it is sent twice.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import { ApiError, OfflineError, useAuth } from "./auth";
import { getDeviceMode } from "./device-mode";

export type OutboxItem = {
  id: string;
  kind: "scan" | "report" | "record" | "update";
  label: string;
  path: string;
  /** POST unless said otherwise (PATCH for updates). */
  method?: "POST" | "PATCH" | "PUT";
  body: Record<string, unknown>;
  createdAt: string;
  error?: string;
};
type Outbox = {
  online: boolean;
  pending: OutboxItem[];
  failed: OutboxItem[];
  add: (item: Omit<OutboxItem, "createdAt">) => Promise<void>;
  flush: () => Promise<void>;
  dismiss: (id: string) => Promise<void>;
  lastSync: string | null;
};
const Context = createContext<Outbox | null>(null);

export function OutboxProvider({ children }: { children: ReactNode }) {
  const { user, api, status } = useAuth();
  const key = user ? `lh.outbox.${user.id}` : null;
  const [online, setOnline] = useState(true);
  const [items, setItems] = useState<OutboxItem[]>([]);
  const [lastSync, setLastSync] = useState<string | null>(null);
  const flushing = useRef(false);
  const itemsRef = useRef<OutboxItem[]>([]);
  itemsRef.current = items;

  const save = useCallback(async (next: OutboxItem[]) => {
    itemsRef.current = next;
    setItems(next);
    if (key) await AsyncStorage.setItem(key, JSON.stringify(next));
  }, [key]);

  useEffect(() => {
    if (!key) { setItems([]); return; }
    void AsyncStorage.getItem(key).then((value) => { const list = value ? (JSON.parse(value) as OutboxItem[]) : []; itemsRef.current = list; setItems(list); });
  }, [key]);

  const flush = useCallback(async () => {
    if (flushing.current || status !== "signedIn") return;
    flushing.current = true;
    try {
      for (const item of itemsRef.current.filter((entry) => !entry.error)) {
        try {
          await api(item.method ?? "POST", item.path, item.body, { idempotencyKey: item.id });
          await save(itemsRef.current.filter((entry) => entry.id !== item.id));
        } catch (error) {
          if (error instanceof OfflineError) { setOnline(false); break; }
          if (error instanceof ApiError && (error.status === 401 || error.status === 429 || error.status >= 500)) break;
          // Refused by the server (unknown tag, too old…): kept aside so the guard sees why.
          const message = error instanceof Error ? error.message : String(error);
          await save(itemsRef.current.map((entry) => (entry.id === item.id ? { ...entry, error: message } : entry)));
        }
      }
      setLastSync(new Date().toISOString());
    } finally {
      flushing.current = false;
    }
  }, [api, save, status]);

  useEffect(() => NetInfo.addEventListener((state) => {
    const connected = Boolean(state.isConnected && state.isInternetReachable !== false);
    setOnline(connected);
    if (connected) void flush();
  }), [flush]);
  useEffect(() => {
    const timer = setInterval(() => { if (itemsRef.current.some((item) => !item.error)) void flush(); }, 30000);
    return () => clearInterval(timer);
  }, [flush]);

  const add = useCallback(async (item: Omit<OutboxItem, "createdAt">) => {
    await save([...itemsRef.current, { ...item, createdAt: new Date().toISOString() }]);
  }, [save]);
  const dismiss = useCallback(async (id: string) => { await save(itemsRef.current.filter((item) => item.id !== id)); }, [save]);

  const value = useMemo<Outbox>(() => ({
    online,
    pending: items.filter((item) => !item.error),
    failed: items.filter((item) => item.error),
    add,
    flush,
    dismiss,
    lastSync,
  }), [online, items, add, flush, dismiss, lastSync]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useOutbox() {
  const value = useContext(Context);
  if (!value) throw new Error("useOutbox outside OutboxProvider");
  return value;
}

/**
 * Personal pages (pay, contracts, chat, notifications, trainings…) are never
 * kept on a company phone or tablet: they belong on the employee's own phone.
 */
const PERSONAL = ["my-contracts.", "my-performance.", "my-rules.", "my-trainings.", "training.", "leave-form.", "chat.", "chat-thread.", "notifications."];
const isPersonal = (key: string) => PERSONAL.some((prefix) => key.startsWith(prefix));
/** On a company device, only what the work screens need from "my account" (name, number, schedule). */
function forThisDevice(key: string, data: unknown): unknown {
  if (getDeviceMode() !== "service" || !key.startsWith("my-account.")) return data;
  const value = data as { account?: Record<string, unknown> } | null;
  if (!value?.account) return data;
  return { ...value, account: { ...value.account, payslips: [], leave: { balances: [], requests: [] } } };
}

/** Last good answer of a GET, kept on the phone to show without network. */
export async function cached<T>(key: string, load: () => Promise<T>): Promise<{ data: T; offline: boolean; savedAt: string | null }> {
  const keep = !(getDeviceMode() === "service" && isPersonal(key));
  try {
    const data = await load();
    if (keep) await AsyncStorage.setItem(`lh.cache.${key}`, JSON.stringify({ data: forThisDevice(key, data), savedAt: new Date().toISOString() }));
    return { data, offline: false, savedAt: null };
  } catch (error) {
    if (!(error instanceof OfflineError) || !keep) throw error;
    const saved = await AsyncStorage.getItem(`lh.cache.${key}`);
    if (!saved) throw error;
    const parsed = JSON.parse(saved) as { data: T; savedAt: string };
    return { data: parsed.data, offline: true, savedAt: parsed.savedAt };
  }
}

/** Reads what a screen kept on the phone (null if nothing). */
export async function readCache<T>(key: string): Promise<T | null> {
  const saved = await AsyncStorage.getItem(`lh.cache.${key}`);
  return saved ? (JSON.parse(saved) as { data: T }).data : null;
}
/** Writes data made on the phone (e.g. a list started offline) so screens find it. */
export async function writeCache<T>(key: string, data: T) {
  await AsyncStorage.setItem(`lh.cache.${key}`, JSON.stringify({ data, savedAt: new Date().toISOString() }));
}
