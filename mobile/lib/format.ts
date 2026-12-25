import { newId } from "./device";
import { dateLocale } from "./i18n";

/** Local calendar day as YYYY-MM-DD. */
export const today = (offsetDays = 0) => {
  const now = new Date(Date.now() + offsetDays * 86400000);
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
export const addDays = (day: string, delta: number) => {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
};
/** Whole days from start to end, both included. */
export const daysBetween = (start: string, end: string) => Math.round((new Date(`${end}T12:00:00Z`).getTime() - new Date(`${start}T12:00:00Z`).getTime()) / 86400000) + 1;
export const uuid = () => {
  const hex = newId().padEnd(32, "0").slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
};
/** "lun. 3 déc." */
export const shortDay = (value?: string | null) => (value ? new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString(dateLocale(), { weekday: "short", day: "numeric", month: "short" }) : "—");
export const longDay = (value?: string | null) => (value ? new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString(dateLocale(), { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : "—");
export const hour = (value?: string | null) => (value ? new Date(value).toLocaleTimeString(dateLocale(), { hour: "2-digit", minute: "2-digit" }) : "—");
export const money = (amount: number | string | null | undefined, currency = "USD") => {
  const value = Number(amount ?? 0);
  return `${value.toLocaleString(dateLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
};
export const num = (value: string) => {
  const parsed = Number(value.replace(",", ".").trim());
  return value.trim() === "" || !Number.isFinite(parsed) ? null : parsed;
};
export const errorText = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));
