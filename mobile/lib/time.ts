import { dateLocale, tr } from "./i18n";

/** "à l’instant", "il y a 5 min", "hier 14:02", "3 déc." */
export function ago(iso: string | null | undefined) {
  if (!iso) return "";
  const date = new Date(iso);
  const minutes = Math.round((Date.now() - date.getTime()) / 60000);
  if (minutes < 1) return tr("à l’instant", "just now");
  if (minutes < 60) return tr(`il y a ${minutes} min`, `${minutes} min ago`);
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return tr(`il y a ${hours} h`, `${hours} h ago`);
  if (hours < 48) return `${tr("hier", "yesterday")} ${date.toLocaleTimeString(dateLocale(), { hour: "2-digit", minute: "2-digit" })}`;
  return date.toLocaleDateString(dateLocale(), { day: "numeric", month: "short" });
}
export const clock = (iso: string) => new Date(iso).toLocaleTimeString(dateLocale(), { hour: "2-digit", minute: "2-digit" });
export const dayLabel = (iso: string) => {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date(Date.now() - 86400000);
  if (date.toDateString() === today.toDateString()) return tr("Aujourd’hui", "Today");
  if (date.toDateString() === yesterday.toDateString()) return tr("Hier", "Yesterday");
  return date.toLocaleDateString(dateLocale(), { weekday: "long", day: "numeric", month: "long" });
};
