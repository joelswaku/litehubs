/**
 * LiteHubs works online only: nothing new is kept on the phone.
 * This provider only (1) sends entries that older versions of the app had kept
 * before the update, then forgets them, and (2) clears every saved page and
 * file left by those versions. `add` refuses: there is no offline queue any more.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import { ApiError, OfflineError, useAuth } from "./auth";
import { wipeOfflineData } from "./offline-files";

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

  // No offline queue: an action without network is refused on the screen.
  const add = useCallback(async (_item: Omit<OutboxItem, "createdAt">) => {
    throw new OfflineError("offline");
  }, []);
  // Pages and files saved by older versions are removed once.
  useEffect(() => { void wipeOfflineData(); }, []);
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

/** Online only: loads the data, keeps nothing on the phone (name kept for the screens). */
export async function cached<T>(_key: string, load: () => Promise<T>): Promise<{ data: T; offline: boolean; savedAt: string | null }> {
  const data = await load();
  return { data, offline: false, savedAt: null };
}
