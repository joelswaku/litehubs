/**
 * Farm records behind checklist points: which register entries a daily
 * checklist can ask for, ready-made checklists per farm activity, and the
 * check that a record already exists for a site and day.
 */
import { listAgricultureRecords } from "../agriculture/agriculture.service";
import { listPigRecords } from "../pigs/pig.service";
import { listPoultryRecords } from "../poultry/poultry.service";

export type RecordModule = "poultry" | "pigs" | "agriculture";
export const RECORD_RESOURCES: Record<RecordModule, readonly string[]> = {
  poultry: ["daily-records", "mortality", "feed", "water", "weights", "eggs", "health", "vaccinations", "treatments", "sanitation", "biosecurity", "losses"],
  pigs: ["daily-records", "feed", "water", "weights", "movements", "mortality", "losses", "breeding", "farrowing", "piglets", "health", "vaccinations", "treatments", "quarantine", "veterinary"],
  agriculture: ["operations", "irrigation", "fertilizer", "pesticides", "scouting", "weather", "harvest", "losses"],
};

type Context = { organizationId: string; userId: string; memberId: string; isOwner: boolean };

/** How many register entries of this kind exist for the site on that day (0 if not allowed to see them). */
export async function recordsOn(context: Context, module: RecordModule, resource: string, siteId: string, day: string): Promise<number> {
  try {
    if (module === "poultry") return (await listPoultryRecords(context, resource as never, { siteId, date: day } as never)).length;
    if (module === "pigs") return (await listPigRecords(context, resource as never, { siteId, date: day } as never)).length;
    return (await listAgricultureRecords(context, resource as never, { siteId, fromDate: day, toDate: day, limit: 5 } as never)).length;
  } catch {
    return 0;
  }
}

type PresetItem = { prompt: string; responseType: "boolean" | "record"; module?: RecordModule; resource?: string; required: boolean; guidance?: string };
export type PresetKey = "poultry_morning" | "pigs_morning" | "agriculture_day";
export const PRESETS: Record<PresetKey, { name: string; domain: string; items: PresetItem[] }> = {
  poultry_morning: {
    name: "Tournée du matin — volailles",
    domain: "poultry",
    items: [
      { prompt: "Comptage des oiseaux et climat du bâtiment", responseType: "record", module: "poultry", resource: "daily-records", required: true },
      { prompt: "Mortalité du jour", responseType: "record", module: "poultry", resource: "mortality", required: true, guidance: "Aucun mort ? Touchez « Rien à signaler »." },
      { prompt: "Aliment distribué", responseType: "record", module: "poultry", resource: "feed", required: true },
      { prompt: "Eau consommée", responseType: "record", module: "poultry", resource: "water", required: true },
      { prompt: "Collecte des œufs (pondeuses)", responseType: "record", module: "poultry", resource: "eggs", required: false },
      { prompt: "Abreuvoirs propres et fonctionnels", responseType: "boolean", required: true },
      { prompt: "Litière sèche, pas d’odeur d’ammoniac", responseType: "boolean", required: true },
      { prompt: "Pédiluve et tenue à l’entrée", responseType: "record", module: "poultry", resource: "biosecurity", required: false },
    ],
  },
  pigs_morning: {
    name: "Tournée du matin — porcs",
    domain: "pigs",
    items: [
      { prompt: "Comptage des animaux par enclos", responseType: "record", module: "pigs", resource: "daily-records", required: true },
      { prompt: "Mortalité du jour", responseType: "record", module: "pigs", resource: "mortality", required: true, guidance: "Aucun mort ? Touchez « Rien à signaler »." },
      { prompt: "Aliment distribué", responseType: "record", module: "pigs", resource: "feed", required: true },
      { prompt: "Eau consommée", responseType: "record", module: "pigs", resource: "water", required: true },
      { prompt: "Animal malade ou blessé", responseType: "record", module: "pigs", resource: "health", required: false },
      { prompt: "Enclos nettoyés", responseType: "boolean", required: true },
      { prompt: "Abreuvoirs fonctionnels", responseType: "boolean", required: true },
    ],
  },
  agriculture_day: {
    name: "Journée aux champs — agriculture",
    domain: "agriculture",
    items: [
      { prompt: "Travaux faits aujourd’hui", responseType: "record", module: "agriculture", resource: "operations", required: true },
      { prompt: "Irrigation", responseType: "record", module: "agriculture", resource: "irrigation", required: false },
      { prompt: "Observation des cultures (maladies, ravageurs)", responseType: "record", module: "agriculture", resource: "scouting", required: false },
      { prompt: "Météo du jour", responseType: "record", module: "agriculture", resource: "weather", required: false },
      { prompt: "Outils rangés et propres", responseType: "boolean", required: true },
    ],
  },
};
