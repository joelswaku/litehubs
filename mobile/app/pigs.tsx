/** Porcs — saisie terrain par loge, marche sans réseau. */
import { useMemo } from "react";
import { FieldEntryScreen, type FieldModule } from "@/components/farm/field-entry";
import { tr, useT } from "@/lib/i18n";

const penTypes = (): Record<string, string> => ({ farrowing: tr("Maternité", "Farrowing"), gestation: tr("Gestation", "Gestation"), nursery: tr("Post-sevrage", "Nursery"), grower: tr("Croissance", "Grower"), finisher: tr("Engraissement", "Finishing"), boar: tr("Verrat", "Boar"), quarantine: tr("Quarantaine", "Quarantine"), isolation: tr("Isolement", "Isolation") });
const s = (value: unknown) => (value == null ? "" : String(value));
const pen = (place: { id: string }) => ({ penId: place.id });

const pigs = (): FieldModule => ({
  module: "pigs",
  title: tr("Porcs", "Pigs"),
  placeWord: tr("la loge", "the pen"),
  placesPath: "pigs/pens",
  placeIcon: "paw-outline",
  placeTitle: (place) => s(place.name) || s(place.code),
  placeSubtitle: (place) => [s(place.code), penTypes()[s(place.penType)] ?? s(place.penType), s(place.siteName)].filter(Boolean).join(" · "),
  types: [
    { resource: "daily-records", title: tr("Comptage du jour", "Daily count"), icon: "calculator-outline", permission: "daily_records", dateKey: "recordDate", link: pen, fields: [
      { key: "closingCount", label: tr("Effectif ce soir", "Head count tonight"), kind: "int", required: true, unit: tr("porcs", "pigs") },
      { key: "birthsCount", label: tr("Naissances", "Births"), kind: "int" },
      { key: "mortalityCount", label: tr("Morts", "Deaths"), kind: "int" },
      { key: "cullsCount", label: tr("Réformés", "Culled"), kind: "int" },
      { key: "notes", label: tr("Remarques", "Notes"), kind: "text" },
    ] },
    { resource: "mortality", title: tr("Mortalité", "Mortality"), icon: "skull-outline", permission: "mortality", dateKey: "mortalityDate", link: pen, fields: [
      { key: "deathCount", label: tr("Nombre de morts", "Number of deaths"), kind: "int", required: true, initial: "1" },
      { key: "causeCategory", label: tr("Cause", "Cause"), kind: "choice", initial: "unknown", options: [["unknown", tr("Inconnue", "Unknown")], ["disease", tr("Maladie", "Disease")], ["crushing", tr("Écrasement", "Crushing")], ["injury", tr("Blessure", "Injury")], ["heat_stress", tr("Chaleur", "Heat")], ["respiratory", tr("Respiratoire", "Respiratory")], ["digestive", tr("Digestive", "Digestive")], ["starvation", tr("Faim", "Starvation")], ["other", tr("Autre", "Other")]] },
      { key: "notes", label: tr("Remarques", "Notes"), kind: "text" },
    ] },
    { resource: "feed", title: tr("Aliment", "Feed"), icon: "nutrition-outline", permission: "feed", dateKey: "feedDate", link: pen, fields: [
      { key: "quantityKg", label: tr("Quantité", "Quantity"), kind: "dec", required: true, unit: "kg" },
      { key: "feedName", label: tr("Nom de l’aliment", "Feed name"), kind: "text", required: true, initial: tr("Aliment", "Feed") },
      { key: "feedStage", label: tr("Stade", "Stage"), kind: "choice", initial: "other", options: [["creep", tr("Pré-démarrage", "Creep")], ["starter", tr("Démarrage", "Starter")], ["weaner", tr("Sevrage", "Weaner")], ["grower", tr("Croissance", "Grower")], ["finisher", tr("Finition", "Finisher")], ["gestation", tr("Gestation", "Gestation")], ["lactation", tr("Lactation", "Lactation")], ["other", tr("Autre", "Other")]] },
      { key: "bagCount", label: tr("Sacs", "Bags"), kind: "dec" },
    ] },
    { resource: "water", title: tr("Eau", "Water"), icon: "water-outline", permission: "water", dateKey: "waterDate", link: pen, fields: [
      { key: "volumeLiters", label: tr("Volume", "Volume"), kind: "dec", required: true, unit: "L" },
    ] },
    { resource: "weights", title: tr("Pesée", "Weighing"), icon: "barbell-outline", permission: "weights", dateKey: "recordDate", link: pen, fields: [
      { key: "averageWeightKg", label: tr("Poids moyen", "Average weight"), kind: "dec", required: true, unit: "kg" },
      { key: "sampleSize", label: tr("Porcs pesés", "Pigs weighed"), kind: "int", initial: "1" },
    ] },
    { resource: "health", title: tr("Santé", "Health"), icon: "medkit-outline", permission: "health", dateKey: "recordDate", link: pen, fields: [
      { key: "eventType", label: tr("Quoi ?", "What?"), kind: "choice", required: true, initial: "observation", options: [["observation", tr("Observation", "Observation")], ["suspected_disease", tr("Maladie suspectée", "Suspected disease")], ["injury", tr("Blessure", "Injury")], ["lameness", tr("Boiterie", "Lameness")], ["reproductive", tr("Reproduction", "Reproduction")], ["other", tr("Autre", "Other")]] },
      { key: "severity", label: tr("Gravité", "Severity"), kind: "choice", initial: "low", options: [["low", tr("Faible", "Low")], ["medium", tr("Moyenne", "Medium")], ["high", tr("Forte", "High")], ["critical", tr("Critique", "Critical")]] },
      { key: "animalsAffected", label: tr("Porcs touchés", "Pigs affected"), kind: "int" },
      { key: "symptoms", label: tr("Signes observés", "Signs observed"), kind: "text" },
      { key: "actionTaken", label: tr("Ce qui a été fait", "What was done"), kind: "text" },
    ] },
    { resource: "vaccinations", title: tr("Vaccination", "Vaccination"), icon: "eyedrop-outline", permission: "vaccinations", dateKey: "vaccinationDate", link: pen, fields: [
      { key: "vaccineName", label: tr("Vaccin", "Vaccine"), kind: "text", required: true },
      { key: "dose", label: tr("Dose", "Dose"), kind: "text" },
      { key: "administeredBy", label: tr("Fait par", "Done by"), kind: "text" },
    ] },
    { resource: "treatments", title: tr("Traitement", "Treatment"), icon: "bandage-outline", permission: "treatments", dateKey: "treatmentDate", link: pen, fields: [
      { key: "productName", label: tr("Produit", "Product"), kind: "text", required: true },
      { key: "reason", label: tr("Pourquoi", "Why"), kind: "text", required: true },
      { key: "dosage", label: tr("Dosage", "Dosage"), kind: "text" },
    ] },
    { resource: "losses", title: tr("Perte", "Loss"), icon: "alert-circle-outline", permission: "losses", dateKey: "lossDate", link: pen, fields: [
      { key: "lossType", label: tr("Type", "Type"), kind: "choice", required: true, initial: "other", options: [["pig_missing", tr("Porc manquant", "Missing pig")], ["feed_spoilage", tr("Aliment gâté", "Spoiled feed")], ["equipment_damage", tr("Matériel abîmé", "Damaged equipment")], ["theft", tr("Vol", "Theft")], ["medication_waste", tr("Médicament perdu", "Lost medicine")], ["other", tr("Autre", "Other")]] },
      { key: "quantity", label: tr("Quantité", "Quantity"), kind: "dec", required: true },
      { key: "description", label: tr("Ce qui s’est passé", "What happened"), kind: "text", required: true },
    ] },
  ],
});

export default function PigsScreen() {
  const { locale } = useT();
  const config = useMemo(() => pigs(), [locale]); // eslint-disable-line react-hooks/exhaustive-deps
  return <FieldEntryScreen key={locale} config={config} />;
}
