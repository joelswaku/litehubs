/** Porcs — saisie terrain par loge, marche sans réseau. */
import { FieldEntryScreen, type FieldModule } from "@/components/farm/field-entry";

const PEN_TYPES: Record<string, string> = { farrowing: "Maternité", gestation: "Gestation", nursery: "Post-sevrage", grower: "Croissance", finisher: "Engraissement", boar: "Verrat", quarantine: "Quarantaine", isolation: "Isolement" };
const s = (value: unknown) => (value == null ? "" : String(value));
const pen = (place: { id: string }) => ({ penId: place.id });

const PIGS: FieldModule = {
  module: "pigs",
  title: "Porcs",
  placeWord: "la loge",
  placesPath: "pigs/pens",
  placeIcon: "paw-outline",
  placeTitle: (place) => s(place.name) || s(place.code),
  placeSubtitle: (place) => [s(place.code), PEN_TYPES[s(place.penType)] ?? s(place.penType), s(place.siteName)].filter(Boolean).join(" · "),
  types: [
    { resource: "daily-records", title: "Comptage du jour", icon: "calculator-outline", permission: "daily_records", dateKey: "recordDate", link: pen, fields: [
      { key: "closingCount", label: "Effectif ce soir", kind: "int", required: true, unit: "porcs" },
      { key: "birthsCount", label: "Naissances", kind: "int" },
      { key: "mortalityCount", label: "Morts", kind: "int" },
      { key: "cullsCount", label: "Réformés", kind: "int" },
      { key: "notes", label: "Remarques", kind: "text" },
    ] },
    { resource: "mortality", title: "Mortalité", icon: "skull-outline", permission: "mortality", dateKey: "mortalityDate", link: pen, fields: [
      { key: "deathCount", label: "Nombre de morts", kind: "int", required: true, initial: "1" },
      { key: "causeCategory", label: "Cause", kind: "choice", initial: "unknown", options: [["unknown", "Inconnue"], ["disease", "Maladie"], ["crushing", "Écrasement"], ["injury", "Blessure"], ["heat_stress", "Chaleur"], ["respiratory", "Respiratoire"], ["digestive", "Digestive"], ["starvation", "Faim"], ["other", "Autre"]] },
      { key: "notes", label: "Remarques", kind: "text" },
    ] },
    { resource: "feed", title: "Aliment", icon: "nutrition-outline", permission: "feed", dateKey: "feedDate", link: pen, fields: [
      { key: "quantityKg", label: "Quantité", kind: "dec", required: true, unit: "kg" },
      { key: "feedName", label: "Nom de l’aliment", kind: "text", required: true, initial: "Aliment" },
      { key: "feedStage", label: "Stade", kind: "choice", initial: "other", options: [["creep", "Pré-démarrage"], ["starter", "Démarrage"], ["weaner", "Sevrage"], ["grower", "Croissance"], ["finisher", "Finition"], ["gestation", "Gestation"], ["lactation", "Lactation"], ["other", "Autre"]] },
      { key: "bagCount", label: "Sacs", kind: "dec" },
    ] },
    { resource: "water", title: "Eau", icon: "water-outline", permission: "water", dateKey: "waterDate", link: pen, fields: [
      { key: "volumeLiters", label: "Volume", kind: "dec", required: true, unit: "L" },
    ] },
    { resource: "weights", title: "Pesée", icon: "barbell-outline", permission: "weights", dateKey: "recordDate", link: pen, fields: [
      { key: "averageWeightKg", label: "Poids moyen", kind: "dec", required: true, unit: "kg" },
      { key: "sampleSize", label: "Porcs pesés", kind: "int", initial: "1" },
    ] },
    { resource: "health", title: "Santé", icon: "medkit-outline", permission: "health", dateKey: "recordDate", link: pen, fields: [
      { key: "eventType", label: "Quoi ?", kind: "choice", required: true, initial: "observation", options: [["observation", "Observation"], ["suspected_disease", "Maladie suspectée"], ["injury", "Blessure"], ["lameness", "Boiterie"], ["reproductive", "Reproduction"], ["other", "Autre"]] },
      { key: "severity", label: "Gravité", kind: "choice", initial: "low", options: [["low", "Faible"], ["medium", "Moyenne"], ["high", "Forte"], ["critical", "Critique"]] },
      { key: "animalsAffected", label: "Porcs touchés", kind: "int" },
      { key: "symptoms", label: "Signes observés", kind: "text" },
      { key: "actionTaken", label: "Ce qui a été fait", kind: "text" },
    ] },
    { resource: "vaccinations", title: "Vaccination", icon: "eyedrop-outline", permission: "vaccinations", dateKey: "vaccinationDate", link: pen, fields: [
      { key: "vaccineName", label: "Vaccin", kind: "text", required: true },
      { key: "dose", label: "Dose", kind: "text" },
      { key: "administeredBy", label: "Fait par", kind: "text" },
    ] },
    { resource: "treatments", title: "Traitement", icon: "bandage-outline", permission: "treatments", dateKey: "treatmentDate", link: pen, fields: [
      { key: "productName", label: "Produit", kind: "text", required: true },
      { key: "reason", label: "Pourquoi", kind: "text", required: true },
      { key: "dosage", label: "Dosage", kind: "text" },
    ] },
    { resource: "losses", title: "Perte", icon: "alert-circle-outline", permission: "losses", dateKey: "lossDate", link: pen, fields: [
      { key: "lossType", label: "Type", kind: "choice", required: true, initial: "other", options: [["pig_missing", "Porc manquant"], ["feed_spoilage", "Aliment gâté"], ["equipment_damage", "Matériel abîmé"], ["theft", "Vol"], ["medication_waste", "Médicament perdu"], ["other", "Autre"]] },
      { key: "quantity", label: "Quantité", kind: "dec", required: true },
      { key: "description", label: "Ce qui s’est passé", kind: "text", required: true },
    ] },
  ],
};

export default function PigsScreen() {
  return <FieldEntryScreen config={PIGS} />;
}
