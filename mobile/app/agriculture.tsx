/** Agriculture — saisie terrain par champ, marche sans réseau. */
import { FieldEntryScreen, type FieldModule } from "@/components/farm/field-entry";

const s = (value: unknown) => (value == null ? "" : String(value));
const field = (place: { id: string }) => ({ fieldId: place.id });
const SEVERITY: Array<[string, string]> = [["low", "Faible"], ["medium", "Moyenne"], ["high", "Forte"], ["critical", "Critique"]];

const AGRICULTURE: FieldModule = {
  module: "agriculture",
  title: "Agriculture",
  placeWord: "le champ",
  placesPath: "agriculture/fields?limit=200",
  plantingsPath: "agriculture/plantings?limit=200",
  placeIcon: "leaf-outline",
  placeTitle: (place) => s(place.name) || s(place.code),
  placeSubtitle: (place) => [s(place.farmName), s(place.siteName), place.areaHa ? `${s(place.areaHa)} ha` : ""].filter(Boolean).join(" · "),
  types: [
    { resource: "operations", title: "Travaux", icon: "hammer-outline", permission: "operations", dateKey: "operationDate", link: field, fields: [
      { key: "operationType", label: "Quel travail ?", kind: "choice", required: true, initial: "weeding", options: [["land_preparation", "Préparation du sol"], ["planting", "Semis / plantation"], ["weeding", "Désherbage"], ["pruning", "Taille"], ["staking", "Tuteurage"], ["mulching", "Paillage"], ["harvesting", "Récolte"], ["inspection", "Inspection"], ["maintenance", "Entretien"], ["other", "Autre"]] },
      { key: "labourHours", label: "Heures de travail", kind: "dec", unit: "h" },
      { key: "quantity", label: "Quantité faite", kind: "dec" },
      { key: "unit", label: "Unité (ha, rangs…)", kind: "text" },
      { key: "notes", label: "Remarques", kind: "text" },
    ] },
    { resource: "irrigation", title: "Irrigation", icon: "water-outline", permission: "irrigation", dateKey: "irrigationDate", link: field, fields: [
      { key: "method", label: "Méthode", kind: "choice", initial: "manual", options: [["drip", "Goutte-à-goutte"], ["sprinkler", "Aspersion"], ["furrow", "Sillons"], ["flood", "Submersion"], ["manual", "Manuelle"], ["other", "Autre"]] },
      { key: "volumeLiters", label: "Volume", kind: "dec", unit: "L" },
      { key: "durationMinutes", label: "Durée", kind: "int", unit: "min" },
    ] },
    { resource: "fertilizer", title: "Engrais", icon: "flask-outline", permission: "fertilizer", dateKey: "applicationDate", link: field, fields: [
      { key: "productName", label: "Produit", kind: "text", required: true },
      { key: "quantityKg", label: "Quantité", kind: "dec", required: true, unit: "kg" },
      { key: "applicationMethod", label: "Méthode", kind: "text" },
    ] },
    { resource: "pesticides", title: "Traitement phyto", icon: "bug-outline", permission: "pesticides", dateKey: "applicationDate", link: field, fields: [
      { key: "productName", label: "Produit", kind: "text", required: true },
      { key: "targetPest", label: "Contre quoi ?", kind: "text" },
      { key: "dosage", label: "Dosage", kind: "text" },
      { key: "preHarvestIntervalDays", label: "Délai avant récolte", kind: "int", unit: "jours" },
    ] },
    { resource: "scouting", title: "Observation", icon: "eye-outline", permission: "scouting", dateKey: "scoutingDate", link: field, fields: [
      { key: "observationType", label: "Qu’avez-vous vu ?", kind: "choice", required: true, initial: "pest", options: [["pest", "Ravageur"], ["disease", "Maladie"], ["weed", "Mauvaises herbes"], ["nutrient_deficiency", "Carence"], ["water_stress", "Manque d’eau"], ["growth", "Croissance"], ["weather_damage", "Dégât météo"], ["other", "Autre"]] },
      { key: "severity", label: "Gravité", kind: "choice", initial: "low", options: SEVERITY },
      { key: "pestOrDisease", label: "Nom (ravageur, maladie)", kind: "text" },
      { key: "observedIssue", label: "Description", kind: "text" },
    ] },
    { resource: "weather", title: "Météo", icon: "rainy-outline", permission: "weather", dateKey: "observationDate", link: (place) => ({ farmId: place.farmId }), fields: [
      { key: "rainfallMm", label: "Pluie", kind: "dec", unit: "mm" },
      { key: "minTemperatureC", label: "Température mini", kind: "dec", unit: "°C" },
      { key: "maxTemperatureC", label: "Température maxi", kind: "dec", unit: "°C" },
      { key: "conditions", label: "Temps (soleil, orage…)", kind: "text" },
    ] },
    { resource: "harvest", title: "Récolte", icon: "basket-outline", permission: "harvest", dateKey: "harvestDate", link: () => ({}), fields: [
      { key: "plantingId", label: "Culture", kind: "planting", required: true },
      { key: "quantity", label: "Quantité récoltée", kind: "dec", required: true },
      { key: "unit", label: "Unité", kind: "choice", initial: "kg", options: [["kg", "kg"], ["sac", "sacs"], ["tonne", "tonnes"], ["botte", "bottes"], ["piece", "pièces"]] },
      { key: "rejectedQuantity", label: "Quantité rejetée", kind: "dec" },
      { key: "qualityGrade", label: "Qualité", kind: "text" },
    ] },
    { resource: "losses", title: "Perte", icon: "alert-circle-outline", permission: "losses", dateKey: "lossDate", link: field, fields: [
      { key: "lossType", label: "Cause", kind: "choice", required: true, initial: "pest", options: [["crop_damage", "Dégât culture"], ["pest", "Ravageur"], ["disease", "Maladie"], ["drought", "Sécheresse"], ["flood", "Inondation"], ["fire", "Feu"], ["theft", "Vol"], ["input_spoilage", "Intrant gâté"], ["other", "Autre"]] },
      { key: "quantity", label: "Quantité perdue", kind: "dec" },
      { key: "unit", label: "Unité", kind: "text" },
      { key: "causeDescription", label: "Ce qui s’est passé", kind: "text" },
    ] },
  ],
};

export default function AgricultureScreen() {
  return <FieldEntryScreen config={AGRICULTURE} />;
}
