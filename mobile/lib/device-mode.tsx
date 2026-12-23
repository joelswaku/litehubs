/**
 * What this phone/tablet is for, chosen once on the device:
 * - "personal": the employee's own phone → only their own things (profile, pay, leave…)
 * - "service": a company phone or tablet → only the work tools (tasks, daily work, rounds…)
 * Also remembers the company code used to sign in with an employee ID.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

export type DeviceMode = "personal" | "service";
type State = { mode: DeviceMode; company: string; ready: boolean; setMode: (mode: DeviceMode) => Promise<void>; setCompany: (code: string) => Promise<void> };
const Context = createContext<State | null>(null);
// Read outside React (offline cache) to know what may be kept on this device.
let currentMode: DeviceMode = "personal";
export const getDeviceMode = () => currentMode;
const modeListeners = new Set<(mode: DeviceMode) => void>();
/** Called when the device switches between personal and company use. */
export const onDeviceModeChange = (listener: (mode: DeviceMode) => void) => { modeListeners.add(listener); return () => { modeListeners.delete(listener); }; };
const MODE_KEY = "lh.device.mode";
const COMPANY_KEY = "lh.device.company";

export function DeviceModeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<DeviceMode>("personal");
  const [company, setCompanyState] = useState("");
  const [ready, setReady] = useState(false);
  useEffect(() => {
    void Promise.all([AsyncStorage.getItem(MODE_KEY), AsyncStorage.getItem(COMPANY_KEY)]).then(([savedMode, savedCompany]) => {
      if (savedMode === "service" || savedMode === "personal") { setModeState(savedMode); currentMode = savedMode; }
      if (savedCompany) setCompanyState(savedCompany);
      setReady(true);
    });
  }, []);
  const setMode = useCallback(async (next: DeviceMode) => {
    const changed = next !== currentMode;
    currentMode = next;
    setModeState(next);
    await AsyncStorage.setItem(MODE_KEY, next);
    if (changed) modeListeners.forEach((listener) => listener(next));
  }, []);
  const setCompany = useCallback(async (code: string) => { const clean = code.trim().toLowerCase(); setCompanyState(clean); await AsyncStorage.setItem(COMPANY_KEY, clean); }, []);
  const value = useMemo(() => ({ mode, company, ready, setMode, setCompany }), [mode, company, ready, setMode, setCompany]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useDeviceMode() {
  const value = useContext(Context);
  if (!value) throw new Error("useDeviceMode outside DeviceModeProvider");
  return value;
}
