/**
 * App language (French / English). Follows the phone's language the first
 * time, then the choice made in Profil. Components read it with useT():
 *   const { t } = useT();  t("Bonjour", "Hello")
 * Code outside React uses tr(), which reads the current language.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

export type Locale = "fr" | "en";
const KEY = "lh.language";

function phoneLocale(): Locale {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale.toLowerCase().startsWith("en") ? "en" : "fr";
  } catch {
    return "fr";
  }
}

let current: Locale = phoneLocale();
export const getLocale = () => current;
/** Text in the current language, for code outside React components. */
export const tr = (fr: string, en: string) => (current === "fr" ? fr : en);
/** Locale tag for dates and numbers. */
export const dateLocale = () => (current === "fr" ? "fr-FR" : "en-US");

type State = { locale: Locale; setLocale: (next: Locale) => Promise<void> };
const Context = createContext<State | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [locale, setState] = useState<Locale>(current);
  useEffect(() => {
    void AsyncStorage.getItem(KEY).then((saved) => {
      if (saved === "fr" || saved === "en") { current = saved; setState(saved); }
    });
  }, []);
  const setLocale = useCallback(async (next: Locale) => {
    current = next;
    setState(next);
    await AsyncStorage.setItem(KEY, next);
  }, []);
  const value = useMemo(() => ({ locale, setLocale }), [locale, setLocale]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useT() {
  const value = useContext(Context);
  const locale = value?.locale ?? current;
  const fr = locale === "fr";
  const t = useCallback((french: string, english: string) => (fr ? french : english), [fr]);
  return { locale, fr, t, setLocale: value?.setLocale ?? (async () => {}), dateLocale: fr ? "fr-FR" : "en-US" };
}
