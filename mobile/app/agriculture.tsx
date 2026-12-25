/** Agriculture — saisie terrain par champ, marche sans réseau. */
import { useMemo } from "react";
import { FieldEntryScreen, type FieldModule } from "@/components/farm/field-entry";
import { tr, useT } from "@/lib/i18n";

const s = (value: unknown) => (value == null ? "" : String(value));
const field = (place: { id: string }) => ({ fieldId: place.id });
const severity = (): Array<[string, string]> => [["low", tr("Faible", "Low")], ["medium", tr("Moyenne", "Medium")], ["high", tr("Forte", "High")], ["critical", tr("Critique", "Critical")]];

const agriculture = (): FieldModule => ({
  module: "agriculture",
  title: tr("Agriculture", "Crops"),
  placeWord: tr("le champ", "the field"),
  placesPath: "agriculture/fields?limit=200",
  plantingsPath: "agriculture/plantings?limit=200",
  placeIcon: "leaf-outline",
  placeTitle: (place) => s(place.name) || s(place.code),
  placeSubtitle: (place) => [s(place.farmName), s(place.siteName), place.areaHa ? `${s(place.areaHa)} ha` : ""].filter(Boolean).join(" · "),
  types: [
    { resource: "operations", title: tr("Travaux", "Field work"), icon: "hammer-outline", permission: "operations", dateKey: "operationDate", link: field, fields: [
      { key: "operationType", label: tr("Quel travail ?", "Which work?"), kind: "choice", required: true, initial: "weeding", options: [["land_preparation", tr("Préparation du sol", "Land preparation")], ["planting", tr("Semis / plantation", "Sowing / planting")], ["weeding", tr("Désherbage", "Weeding")], ["pruning", tr("Taille", "Pruning")], ["staking", tr("Tuteurage", "Staking")], ["mulching", tr("Paillage", "Mulching")], ["harvesting", tr("Récolte", "Harvest")], ["inspection", tr("Inspection", "Inspection")], ["maintenance", tr("Entretien", "Maintenance")], ["other", tr("Autre", "Other")]] },
      { key: "labourHours", label: tr("Heures de travail", "Labour hours"), kind: "dec", unit: "h" },
      { key: "quantity", label: tr("Quantité faite", "Quantity done"), kind: "dec" },
      { key: "unit", label: tr("Unité (ha, rangs…)", "Unit (ha, rows…)"), kind: "text" },
      { key: "notes", label: tr("Remarques", "Notes"), kind: "text" },
    ] },
    { resource: "irrigation", title: tr("Irrigation", "Irrigation"), icon: "water-outline", permission: "irrigation", dateKey: "irrigationDate", link: field, fields: [
      { key: "method", label: tr("Méthode", "Method"), kind: "choice", initial: "manual", options: [["drip", tr("Goutte-à-goutte", "Drip")], ["sprinkler", tr("Aspersion", "Sprinkler")], ["furrow", tr("Sillons", "Furrow")], ["flood", tr("Submersion", "Flood")], ["manual", tr("Manuelle", "Manual")], ["other", tr("Autre", "Other")]] },
      { key: "volumeLiters", label: tr("Volume", "Volume"), kind: "dec", unit: "L" },
      { key: "durationMinutes", label: tr("Durée", "Duration"), kind: "int", unit: "min" },
    ] },
    { resource: "fertilizer", title: tr("Engrais", "Fertilizer"), icon: "flask-outline", permission: "fertilizer", dateKey: "applicationDate", link: field, fields: [
      { key: "productName", label: tr("Produit", "Product"), kind: "text", required: true },
      { key: "quantityKg", label: tr("Quantité", "Quantity"), kind: "dec", required: true, unit: "kg" },
      { key: "applicationMethod", label: tr("Méthode", "Method"), kind: "text" },
    ] },
    { resource: "pesticides", title: tr("Traitement phyto", "Crop protection"), icon: "bug-outline", permission: "pesticides", dateKey: "applicationDate", link: field, fields: [
      { key: "productName", label: tr("Produit", "Product"), kind: "text", required: true },
      { key: "targetPest", label: tr("Contre quoi ?", "Against what?"), kind: "text" },
      { key: "dosage", label: tr("Dosage", "Dosage"), kind: "text" },
      { key: "preHarvestIntervalDays", label: tr("Délai avant récolte", "Pre-harvest interval"), kind: "int", unit: tr("jours", "days") },
    ] },
    { resource: "scouting", title: tr("Observation", "Observation"), icon: "eye-outline", permission: "scouting", dateKey: "scoutingDate", link: field, fields: [
      { key: "observationType", label: tr("Qu’avez-vous vu ?", "What did you see?"), kind: "choice", required: true, initial: "pest", options: [["pest", tr("Ravageur", "Pest")], ["disease", tr("Maladie", "Disease")], ["weed", tr("Mauvaises herbes", "Weeds")], ["nutrient_deficiency", tr("Carence", "Deficiency")], ["water_stress", tr("Manque d’eau", "Water stress")], ["growth", tr("Croissance", "Grower")], ["weather_damage", tr("Dégât météo", "Weather damage")], ["other", tr("Autre", "Other")]] },
      { key: "severity", label: tr("Gravité", "Severity"), kind: "choice", initial: "low", options: severity() },
      { key: "pestOrDisease", label: tr("Nom (ravageur, maladie)", "Name (pest, disease)"), kind: "text" },
      { key: "observedIssue", label: tr("Description", "Description"), kind: "text" },
    ] },
    { resource: "weather", title: tr("Météo", "Weather"), icon: "rainy-outline", permission: "weather", dateKey: "observationDate", link: (place) => ({ farmId: place.farmId }), fields: [
      { key: "rainfallMm", label: tr("Pluie", "Rain"), kind: "dec", unit: "mm" },
      { key: "minTemperatureC", label: tr("Température mini", "Min temperature"), kind: "dec", unit: "°C" },
      { key: "maxTemperatureC", label: tr("Température maxi", "Max temperature"), kind: "dec", unit: "°C" },
      { key: "conditions", label: tr("Temps (soleil, orage…)", "Conditions (sun, storm…)"), kind: "text" },
    ] },
    { resource: "harvest", title: tr("Récolte", "Harvest"), icon: "basket-outline", permission: "harvest", dateKey: "harvestDate", link: () => ({}), fields: [
      { key: "plantingId", label: tr("Culture", "Crop"), kind: "planting", required: true },
      { key: "quantity", label: tr("Quantité récoltée", "Quantity harvested"), kind: "dec", required: true },
      { key: "unit", label: tr("Unité", "Unit"), kind: "choice", initial: "kg", options: [["kg", "kg"], ["sac", tr("sacs", "bags")], ["tonne", tr("tonnes", "tonnes")], ["botte", tr("bottes", "bundles")], ["piece", tr("pièces", "pieces")]] },
      { key: "rejectedQuantity", label: tr("Quantité rejetée", "Quantity rejected"), kind: "dec" },
      { key: "qualityGrade", label: tr("Qualité", "Quality"), kind: "text" },
    ] },
    { resource: "losses", title: tr("Perte", "Loss"), icon: "alert-circle-outline", permission: "losses", dateKey: "lossDate", link: field, fields: [
      { key: "lossType", label: tr("Cause", "Cause"), kind: "choice", required: true, initial: "pest", options: [["crop_damage", tr("Dégât culture", "Crop damage")], ["pest", tr("Ravageur", "Pest")], ["disease", tr("Maladie", "Disease")], ["drought", tr("Sécheresse", "Drought")], ["flood", tr("Inondation", "Flood")], ["fire", tr("Feu", "Fire")], ["theft", tr("Vol", "Theft")], ["input_spoilage", tr("Intrant gâté", "Spoiled input")], ["other", tr("Autre", "Other")]] },
      { key: "quantity", label: tr("Quantité perdue", "Quantity lost"), kind: "dec" },
      { key: "unit", label: tr("Unité", "Unit"), kind: "text" },
      { key: "causeDescription", label: tr("Ce qui s’est passé", "What happened"), kind: "text" },
    ] },
  ],
});

export default function AgricultureScreen() {
  const { locale } = useT();
  const config = useMemo(() => agriculture(), [locale]); // eslint-disable-line react-hooks/exhaustive-deps
  return <FieldEntryScreen key={locale} config={config} />;
}
