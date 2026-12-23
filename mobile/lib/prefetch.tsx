/**
 * "Prêt hors connexion": while there is network, the app downloads by itself
 * what each screen needs (same cache keys as the screens), so a page never
 * opened before still works on the field without network.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import { AppState } from "react-native";
import { useAuth } from "./auth";
import { cached } from "./outbox";
import { today } from "./format";

type Warmup = { warming: boolean; lastWarm: string | null; warmNow: () => Promise<void> };
const Context = createContext<Warmup>({ warming: false, lastWarm: null, warmNow: async () => {} });
const EVERY = 15 * 60 * 1000;

/** Cache keys shared with the screens: change both together. */
export const keys = {
  account: (o: string) => `my-account.${o}`,
  patrol: (o: string) => `patrol.${o}`,
  dailyWork: (o: string, day: string) => `daily-work.${o}.${day}`,
  dailyRun: (o: string, id: string) => `daily-run.${o}.${id}`,
  tasks: (o: string) => `my-tasks.${o}`,
  fleet: (o: string) => `my-fleet.${o}`,
  chat: (o: string) => `chat.${o}`,
  chatThread: (o: string, id: string) => `chat-thread.${o}.${id}`,
  notifications: (o: string, tab: string) => `notifications.${o}.${tab}`,
  contracts: (o: string) => `my-contracts.${o}`,
  performance: (o: string) => `my-performance.${o}`,
  rules: (o: string) => `my-rules.${o}`,
  trainings: (o: string) => `my-trainings.${o}`,
  training: (o: string, id: string) => `training.${o}.${id}`,
  leaveForm: (o: string) => `leave-form.${o}`,
  flocks: (o: string) => `poultry-flocks.${o}`,
  feedAutonomy: (o: string) => `poultry-feed-autonomy.${o}`,
  poultryDay: (o: string, flockId: string, day: string) => `poultry-day.${o}.${flockId}.${day}`,
};

export function WarmupProvider({ children }: { children: ReactNode }) {
  const { api, org, orgSlug, status, can, user } = useAuth();
  const [warming, setWarming] = useState(false);
  const [lastWarm, setLastWarm] = useState<string | null>(null);
  const running = useRef(false);
  const last = useRef(0);
  const storeKey = orgSlug ? `lh.warm.${orgSlug}` : null;

  useEffect(() => { if (storeKey) void AsyncStorage.getItem(storeKey).then(setLastWarm); }, [storeKey]);

  const warmNow = useCallback(async () => {
    if (running.current || status !== "signedIn" || !orgSlug) return;
    const net = await NetInfo.fetch();
    if (!net.isConnected || net.isInternetReachable === false) return;
    running.current = true;
    setWarming(true);
    const o = orgSlug;
    const get = <T,>(path: string) => api<T>("GET", org(path));
    // Each part on its own: a page the member may not open (403) must not stop the others.
    const step = async (work: () => Promise<unknown>) => { try { await work(); } catch { /* not allowed or no network */ } };
    try {
      const day = today();
      let reached = false;
      await Promise.all([
        step(async () => { reached = !(await cached(keys.account(o), () => get("my-account"))).offline; }),
        step(() => cached(keys.patrol(o), () => get("patrols/me"))),
        step(() => cached(keys.tasks(o), () => get("my-tasks"))),
        step(() => cached(keys.fleet(o), () => get("my-fleet"))),
        step(() => cached(keys.contracts(o), () => get("my-contracts"))),
        step(() => cached(keys.performance(o), () => get("my-performance"))),
        step(() => cached(keys.rules(o), () => get("company-rules/my-acknowledgement"))),
        step(() => cached(keys.notifications(o, "all"), () => get("notifications?tab=all&limit=60"))),
        step(() => cached(keys.notifications(o, "unread"), () => get("notifications?tab=unread&limit=60"))),
        step(() => cached(keys.notifications(o, "important"), () => get("notifications?tab=important&limit=60"))),
        step(() => cached(keys.leaveForm(o), async () => {
          const [types, me] = await Promise.all([get<{ leaveTypes: unknown[] }>("leave-types"), get<{ employee: unknown }>("leave-me")]);
          return { leaveTypes: types.leaveTypes, employee: me.employee };
        })),
      ]);

      if (can("daily_operations.read"))
        await step(async () => {
          const result = await cached(keys.dailyWork(o, day), async () => {
            const [overview, runs, templates] = await Promise.all([
              get<{ overview: unknown }>(`daily-work/overview?workDate=${day}`),
              get<{ runs: Array<{ id: string }> }>(`daily-work/runs?workDate=${day}&limit=100`),
              get<{ templates: unknown[] }>("daily-work/templates?limit=200").catch(() => ({ templates: [] })),
            ]);
            return { overview: overview.overview, runs: runs.runs, templates: templates.templates };
          });
          for (const run of result.data.runs.slice(0, 30)) await step(() => cached(keys.dailyRun(o, run.id), () => get(`daily-work/runs/${run.id}`)));
        });

      await step(async () => {
        const result = await cached(keys.trainings(o), () => get<{ assignments: Array<{ id: string; status: string }> }>("my-trainings"));
        for (const item of result.data.assignments.filter((entry) => !["completed", "waived"].includes(entry.status)).slice(0, 10))
          await step(() => cached(keys.training(o, item.id), () => get(`my-trainings/${item.id}/course`)));
      });

      await step(async () => {
        const result = await cached(keys.chat(o), () => get<{ team: { id: string } | null; myDirection: { id: string } | null; threads: Array<{ id: string }> }>("chat"));
        const ids = [result.data.team?.id, result.data.myDirection?.id, ...result.data.threads.slice(0, 40).map((thread) => thread.id)].filter(Boolean) as string[];
        for (const id of ids) await step(() => cached(keys.chatThread(o, id), () => get(`chat/conversations/${id}/messages`)));
      });

      if (can("pigs.pens.read")) await step(() => cached(`pigs-places.${o}`, () => get("pigs/pens")));
      if (can("agriculture.fields.read")) await step(() => cached(`agriculture-places.${o}`, () => get("agriculture/fields?limit=200")));
      if (can("agriculture.plantings.read")) await step(() => cached(`agriculture-plantings.${o}`, () => get("agriculture/plantings?limit=200")));

      if (can("poultry.flocks.read"))
        await step(async () => {
          const result = await cached(keys.flocks(o), () => get<{ records: Array<{ id: string }> }>("poultry/flocks?status=active"));
          await step(() => cached(keys.feedAutonomy(o), () => get("poultry/feed-autonomy")));
          // Yesterday's feed and water per flock, for "Reprendre hier" without network.
          const yesterday = today(-1);
          for (const flock of result.data.records.slice(0, 40))
            await step(() => cached(keys.poultryDay(o, flock.id, yesterday), async () => {
              const [feed, water] = await Promise.all([
                get<{ records: unknown[] }>(`poultry/feed?flockId=${flock.id}&date=${yesterday}`),
                get<{ records: unknown[] }>(`poultry/water?flockId=${flock.id}&date=${yesterday}`),
              ]);
              return { feed: feed.records, water: water.records };
            }));
        });

      last.current = Date.now();
      if (!reached) return;
      const now = new Date().toISOString();
      setLastWarm(now);
      if (storeKey) await AsyncStorage.setItem(storeKey, now);
    } finally {
      running.current = false;
      setWarming(false);
    }
  }, [api, org, orgSlug, status, can, storeKey]);

  // At sign-in, when the network comes back, when the app comes to the front, and every 15 minutes.
  useEffect(() => {
    if (status !== "signedIn") return;
    const maybe = () => { if (Date.now() - last.current > 60_000) void warmNow(); };
    maybe();
    const net = NetInfo.addEventListener((state) => { if (state.isConnected && state.isInternetReachable !== false) maybe(); });
    const app = AppState.addEventListener("change", (next) => { if (next === "active" && Date.now() - last.current > EVERY) void warmNow(); });
    const timer = setInterval(() => void warmNow(), EVERY);
    return () => { net(); app.remove(); clearInterval(timer); };
  }, [status, warmNow, user?.id]);

  const value = useMemo(() => ({ warming, lastWarm, warmNow }), [warming, lastWarm, warmNow]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const useWarmup = () => useContext(Context);
