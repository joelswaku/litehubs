/**
 * Offline download was removed: LiteHubs works online only, nothing is kept
 * on the phone. The provider stays so the app layout does not change.
 */
import { createContext, useContext, type ReactNode } from "react";

type Warmup = { warming: boolean; lastWarm: string | null; warmNow: () => Promise<void> };
const Context = createContext<Warmup>({ warming: false, lastWarm: null, warmNow: async () => {} });

/** Keys still used by screens as names for their data (nothing is stored). */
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
export const trainingMediaKey = (o: string, assignmentId: string, blockId: string, documentId: string | null) =>
  `${o}.training.${assignmentId}.${blockId}.${documentId ?? "main"}`;

export function WarmupProvider({ children }: { children: ReactNode }) {
  return <Context.Provider value={{ warming: false, lastWarm: null, warmNow: async () => {} }}>{children}</Context.Provider>;
}
export const useWarmup = () => useContext(Context);
