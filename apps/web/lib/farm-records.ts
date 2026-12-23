/** Farm records a daily checklist point can ask for (same list as the API). */
export type RecordModule = "poultry" | "pigs" | "agriculture";
export const RECORD_OPTIONS: Record<RecordModule, Array<[string, string, string]>> = {
  poultry: [
    ["daily-records", "Comptage et climat", "Count & climate"],
    ["mortality", "Mortalité", "Mortality"],
    ["feed", "Aliment distribué", "Feed issued"],
    ["water", "Eau", "Water"],
    ["eggs", "Collecte des œufs", "Egg collection"],
    ["weights", "Échantillon de poids", "Weight sample"],
    ["health", "Événement de santé", "Health event"],
    ["vaccinations", "Vaccination", "Vaccination"],
    ["treatments", "Traitement", "Treatment"],
    ["sanitation", "Assainissement", "Sanitation"],
    ["biosecurity", "Contrôle biosécurité", "Biosecurity check"],
    ["losses", "Perte opérationnelle", "Operational loss"],
  ],
  pigs: [
    ["daily-records", "Comptage quotidien", "Daily count"],
    ["mortality", "Mortalité", "Mortality"],
    ["feed", "Aliment", "Feed"],
    ["water", "Eau", "Water"],
    ["weights", "Pesée", "Weighing"],
    ["movements", "Mouvement", "Movement"],
    ["health", "Événement de santé", "Health event"],
    ["vaccinations", "Vaccination", "Vaccination"],
    ["treatments", "Traitement", "Treatment"],
    ["breeding", "Reproduction", "Breeding"],
    ["farrowing", "Mise bas", "Farrowing"],
    ["piglets", "Porcelets", "Piglets"],
    ["quarantine", "Quarantaine", "Quarantine"],
    ["veterinary", "Visite vétérinaire", "Vet visit"],
    ["losses", "Perte", "Loss"],
  ],
  agriculture: [
    ["operations", "Travaux", "Field work"],
    ["irrigation", "Irrigation", "Irrigation"],
    ["fertilizer", "Fertilisation", "Fertilizer"],
    ["pesticides", "Traitement phyto", "Pesticides"],
    ["scouting", "Observation des cultures", "Crop scouting"],
    ["weather", "Météo", "Weather"],
    ["harvest", "Récolte", "Harvest"],
    ["losses", "Perte", "Loss"],
  ],
};
export const MODULE_LABEL: Record<RecordModule, [string, string]> = { poultry: ["Volailles", "Poultry"], pigs: ["Porcs", "Pigs"], agriculture: ["Agriculture", "Agriculture"] };
export const MODULE_PATH: Record<RecordModule, string> = { poultry: "poultry", pigs: "pigs", agriculture: "agriculture" };
export const recordLabel = (module: string | null | undefined, resource: string | null | undefined, fr: boolean) => {
  const row = RECORD_OPTIONS[module as RecordModule]?.find(([key]) => key === resource);
  return row ? (fr ? row[1] : row[2]) : String(resource ?? "");
};
/** The record asked for by a deep link (?record=mortality), opened once. */
export const recordFromUrl = (allowed: readonly string[]) => {
  if (typeof window === "undefined") return null;
  const value = new URLSearchParams(window.location.search).get("record");
  return value && allowed.includes(value) ? value : null;
};
