/**
 * Two farm tools on top of the poultry register:
 *  - feed autonomy: days of feed left per stock item and warehouse, from the
 *    real consumption of the last 7 days (feed records linked to the stock);
 *  - the official flock register (Registre d'élevage) as PDF or Excel:
 *    identity, mortality, feed, water, eggs, weights, health, vaccinations,
 *    treatments with withdrawal periods, biosecurity, sanitation and losses.
 * Every section uses the regular scope-checked service and is printed only
 * when the member may read that record type.
 */
import ExcelJS from "exceljs";
import type { Request, RequestHandler } from "express";
import { createPdf, pdfDate, pdfText, sendPdf } from "../../utils/pdf-builder";
import { withTenantContext } from "../../utils/tenant-query";
import * as service from "./poultry.service";

type Row = Record<string, unknown>;
const DAY = 86_400_000;
const isoDay = (offset = 0) => new Date(Date.now() + offset * DAY).toISOString().slice(0, 10);

function contextOf(req: Request): service.PoultryContext {
  return { organizationId: req.organization!.id, userId: req.user!.id, memberId: req.membership!.memberId, isOwner: req.membership!.isOwner };
}
const can = (req: Request, code: string) => req.membership!.isOwner || req.membership!.permissions.includes(code);
const param = (req: Request, name: string) => { const value = req.params[name]; return Array.isArray(value) ? (value[0] ?? "") : (value ?? ""); };
const num = (value: unknown) => { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : 0; };
const qty = (value: unknown, unit = "") => (value === null || value === undefined || value === "" ? "—" : `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(num(value)).replace(/[\u202f\u00a0]/g, " ")}${unit ? ` ${unit}` : ""}`);
const LABELS: Record<string, string> = {
  unknown: "Inconnue", disease: "Maladie", heat_stress: "Chaleur", cold_stress: "Froid", injury: "Blessure", predation: "Prédateur", other: "Autre",
  starter: "Démarrage", grower: "Croissance", finisher: "Finition", layer: "Ponte", breeder: "Reproducteur", medicated: "Médicamenté",
  observation: "Observation", suspected_disease: "Maladie suspectée", confirmed_disease: "Maladie confirmée", outbreak: "Foyer",
  low: "Faible", medium: "Moyenne", high: "Élevée", critical: "Critique", open: "Ouvert", monitoring: "Surveillance", resolved: "Résolu",
  completed: "Fait", partial: "Partiel", failed: "Échec", compliant: "Conforme", non_compliant: "Non conforme",
  active: "Actif", quarantined: "Quarantaine", closed: "Clôturé", sold: "Vendu", broiler: "Chair",
};
const label = (value: unknown) => (value === null || value === undefined || value === "" ? "—" : LABELS[String(value)] ?? String(value).replace(/_/g, " "));
const named = (value: unknown) => { const item = value as Row | undefined; return item ? [item.name, item.code].filter(Boolean).join(" · ") || "—" : "—"; };

/* ----------------------------------------------------------- feed autonomy */

export type FeedAutonomy = {
  itemId: string; itemName: string; warehouseId: string; warehouseName: string; siteName: string;
  availableKg: number; dailyKg: number; days: number | null; flocks: string[]; status: "ok" | "low" | "critical" | "unknown";
};

/** Days of feed left per stock item and warehouse, from the last 7 days of linked feed records. */
export async function feedAutonomy(context: service.PoultryContext): Promise<FeedAutonomy[]> {
  return withTenantContext(context, async (client) => {
    const scope = await service.scopeOf(client, context);
    const own = scope === "self" ? await service.ownEmployeePoultryLocation(client, context) : null;
    if (scope === "self" && !own) return [];
    const values: unknown[] = [context.organizationId];
    const scopeSql = scope === "self" ? service.addSelfSiteScope(own!.siteId, "w.site_id", values) : service.addScope(scope, context, "s.province_id", values);
    const result = await client.query<Row>(
      `WITH used AS (
         SELECT r.inventory_item_id AS item_id, r.warehouse_id,
                SUM(r.quantity_kg) FILTER (WHERE r.feed_date > current_date - 7) AS kg_7d,
                COUNT(DISTINCT r.feed_date) FILTER (WHERE r.feed_date > current_date - 7) AS days_7d,
                array_agg(DISTINCT f.name) FILTER (WHERE f.status IN ('active','quarantined','ready_for_sale')) AS flocks
           FROM poultry_feed_records r
           JOIN poultry_flocks f ON f.organization_id = r.organization_id AND f.id = r.flock_id
          WHERE r.organization_id = $1 AND r.inventory_item_id IS NOT NULL AND r.warehouse_id IS NOT NULL
            AND r.feed_date > current_date - 30
          GROUP BY r.inventory_item_id, r.warehouse_id)
       SELECT u.item_id, u.warehouse_id, u.kg_7d, u.days_7d, u.flocks, i.name AS item_name, w.name AS warehouse_name, s.name AS site_name,
              COALESCE(st.quantity_on_hand - st.quantity_reserved, 0) AS available
         FROM used u
         JOIN management_inventory_items i ON i.organization_id = $1 AND i.id = u.item_id
         JOIN management_warehouses w ON w.organization_id = $1 AND w.id = u.warehouse_id
         JOIN sites s ON s.organization_id = w.organization_id AND s.id = w.site_id
         LEFT JOIN management_inventory_stock st ON st.organization_id = $1 AND st.item_id = u.item_id AND st.warehouse_id = u.warehouse_id
        WHERE ${scopeSql}
        ORDER BY s.name, i.name`,
      values,
    );
    return result.rows.map((row) => {
      const dailyKg = num(row.kg_7d) / 7;
      const availableKg = Math.max(0, num(row.available));
      const days = dailyKg > 0 ? availableKg / dailyKg : null;
      return {
        itemId: String(row.item_id), itemName: String(row.item_name), warehouseId: String(row.warehouse_id), warehouseName: String(row.warehouse_name), siteName: String(row.site_name),
        availableKg: Math.round(availableKg * 10) / 10, dailyKg: Math.round(dailyKg * 10) / 10, days: days === null ? null : Math.round(days * 10) / 10,
        flocks: ((row.flocks as string[] | null) ?? []).filter(Boolean),
        status: days === null ? "unknown" : days < 3 ? "critical" : days < 7 ? "low" : "ok",
      };
    });
  });
}
export const getFeedAutonomy: RequestHandler = async (req, res) => {
  res.json({ autonomy: await feedAutonomy(contextOf(req)) });
};

/* ---------------------------------------------------------- flock register */

async function registerData(req: Request) {
  const context = contextOf(req);
  const flockId = param(req, "flockId");
  const flock = (await service.getPoultryRecord(context, "flocks", flockId)) as Row;
  const from = String(flock.arrivalDate ?? isoDay(-365)).slice(0, 10);
  const to = isoDay();
  const houseId = String(flock.houseId ?? (flock.house as Row | undefined)?.id ?? "");
  const list = async (resource: Parameters<typeof service.listPoultryRecords>[1], permission: string, byHouse = false) =>
    can(req, permission)
      ? ((await service.listPoultryRecords(context, resource, (byHouse ? { houseId, from, to } : { flockId, from, to }) as never)) as Row[])
      : null;
  const byDate = (key: string) => (a: Row, b: Row) => String(a[key] ?? "").localeCompare(String(b[key] ?? ""));
  const [mortality, feed, water, eggs, weights, health, vaccinations, treatments, biosecurity, sanitation, losses] = await Promise.all([
    list("mortality", "poultry.mortality.read"), list("feed", "poultry.feed.read"), list("water", "poultry.water.read"),
    list("eggs", "poultry.eggs.read"), list("weights", "poultry.weights.read"), list("health", "poultry.health.read"),
    list("vaccinations", "poultry.vaccinations.read"), list("treatments", "poultry.treatments.read"),
    list("biosecurity", "poultry.biosecurity.read", true), list("sanitation", "poultry.sanitation.read", true), list("losses", "poultry.losses.read"),
  ]);
  mortality?.sort(byDate("mortalityDate")); feed?.sort(byDate("feedDate")); water?.sort(byDate("waterDate")); eggs?.sort(byDate("recordDate"));
  weights?.sort(byDate("recordDate")); health?.sort(byDate("recordDate")); vaccinations?.sort(byDate("vaccinationDate")); treatments?.sort(byDate("treatmentDate"));
  biosecurity?.sort(byDate("recordDate")); sanitation?.sort(byDate("sanitationDate")); losses?.sort(byDate("lossDate"));
  return { context, flock, from, to, mortality, feed, water, eggs, weights, health, vaccinations, treatments, biosecurity, sanitation, losses };
}
const fileBase = (flock: Row) => `registre-elevage-${String(flock.code ?? flock.name ?? "lot").toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

export const downloadFlockRegisterPdf: RequestHandler = async (req, res) => {
  const data = await registerData(req);
  const { flock } = data;
  const initial = num(flock.initialBirdCount);
  const buffer = await withTenantContext(data.context, async (client) => {
    const pdf = await createPdf(client, data.context.organizationId, {
      title: "Registre d’élevage",
      subtitle: `Volailles · ${named({ name: flock.name, code: flock.code })} · du ${pdfDate(data.from)} au ${pdfDate(data.to)}`,
      reference: `REG-${String(flock.code ?? flock.id).toUpperCase()}`,
      landscape: true,
    });
    pdf.section("Identification du lot");
    pdf.fields([
      ["Lot", named({ name: flock.name, code: flock.code })], ["Bâtiment", named(flock.house ?? { name: flock.houseName, code: flock.houseCode })], ["Site", named(flock.site ?? { name: flock.siteName })], ["Province", (flock.province as Row | undefined)?.name ?? flock.provinceName],
      ["Production", label(flock.productionType ?? flock.birdType)], ["Race / souche", flock.breed], ["Couvoir / fournisseur", flock.sourceName],
      ["Date d’arrivée", pdfDate(flock.arrivalDate)], ["Date d’éclosion", pdfDate(flock.hatchDate)], ["Effectif de départ", qty(flock.initialBirdCount)],
      ["Effectif actuel (calculé)", qty(flock.expectedLiveBirdCount)], ["Statut", label(flock.status)],
    ], 3);
    if (data.mortality) {
      let cumulative = 0;
      pdf.section("Mortalité");
      pdf.table(
        [{ label: "Date", width: 1 }, { label: "Morts", align: "right", width: 0.7 }, { label: "Cumul", align: "right", width: 0.7 }, { label: "% cumulé", align: "right", width: 0.8 }, { label: "Cause", width: 1.1 }, { label: "Diagnostic / suspicion", width: 2.4 }, { label: "Élimination", width: 1 }],
        data.mortality.map((row) => { cumulative += num(row.deathCount); return [pdfDate(row.mortalityDate), qty(row.deathCount), qty(cumulative), initial ? qty((cumulative / initial) * 100, "%") : "—", label(row.causeCategory), row.confirmedDiagnosis ?? row.suspectedCause, label(row.disposalMethod)]; }),
        { empty: "Aucune mortalité enregistrée.", totals: data.mortality.length ? ["Total", qty(cumulative), "", initial ? qty((cumulative / initial) * 100, "%") : "", "", "", ""] : undefined },
      );
    }
    if (data.treatments) {
      pdf.section("Traitements et délais d’attente");
      pdf.table(
        [{ label: "Début", width: 0.9 }, { label: "Fin", width: 0.9 }, { label: "Produit", width: 1.5 }, { label: "Motif", width: 1.5 }, { label: "Dosage / voie", width: 1.4 }, { label: "Fin délai d’attente", width: 1.1 }, { label: "Prescrit par", width: 1.1 }],
        data.treatments.map((row) => [pdfDate(row.treatmentDate), pdfDate(row.endDate), row.productName, row.reason, [row.dosage, row.administrationRoute].filter(Boolean).join(" · "), pdfDate(row.withdrawalEndDate), row.prescribedBy]),
        { empty: "Aucun traitement." },
      );
      const pending = data.treatments.filter((row) => row.withdrawalEndDate && String(row.withdrawalEndDate) >= isoDay());
      if (pending.length) pdf.note(`Délai d’attente en cours jusqu’au ${pdfDate(pending.map((row) => String(row.withdrawalEndDate)).sort().at(-1))} : ni oiseaux ni œufs à livrer à la consommation avant cette date.`);
    }
    if (data.vaccinations) {
      pdf.section("Vaccinations");
      pdf.table(
        [{ label: "Date", width: 0.9 }, { label: "Vaccin", width: 1.6 }, { label: "Fabricant", width: 1.1 }, { label: "N° de lot", width: 1 }, { label: "Dose / voie", width: 1.3 }, { label: "Administré par", width: 1.1 }, { label: "Rappel", width: 0.9 }],
        data.vaccinations.map((row) => [pdfDate(row.vaccinationDate), row.vaccineName, row.manufacturer, row.batchNumber, [row.dose, row.administrationRoute].filter(Boolean).join(" · "), row.administeredBy, pdfDate(row.nextDueDate)]),
        { empty: "Aucune vaccination." },
      );
    }
    if (data.health) {
      pdf.section("Événements sanitaires");
      pdf.table(
        [{ label: "Date", width: 0.9 }, { label: "Type", width: 1.2 }, { label: "Gravité", width: 0.8 }, { label: "Oiseaux", align: "right", width: 0.7 }, { label: "Symptômes / diagnostic", width: 3 }, { label: "Statut", width: 0.9 }],
        data.health.map((row) => [pdfDate(row.recordDate), label(row.eventType), label(row.severity), qty(row.birdsAffected), [row.symptoms, row.diagnosis].filter(Boolean).join(" — "), label(row.status)]),
        { empty: "Aucun événement sanitaire." },
      );
    }
    if (data.feed) {
      const total = data.feed.reduce((sum, row) => sum + num(row.quantityKg), 0);
      pdf.section("Alimentation");
      pdf.table(
        [{ label: "Date", width: 0.9 }, { label: "Aliment", width: 1.8 }, { label: "Stade", width: 1 }, { label: "Quantité", align: "right", width: 0.9 }, { label: "N° de lot", width: 1.1 }],
        data.feed.map((row) => [pdfDate(row.feedDate), row.feedName, label(row.feedStage), qty(row.quantityKg, "kg"), row.batchNumber]),
        { empty: "Aucune distribution d’aliment.", totals: data.feed.length ? ["Total", "", "", qty(total, "kg"), ""] : undefined },
      );
    }
    if (data.water) {
      const total = data.water.reduce((sum, row) => sum + num(row.volumeLiters), 0);
      pdf.section("Eau");
      pdf.table([{ label: "Date", width: 1 }, { label: "Volume", align: "right", width: 1 }, { label: "Source", width: 2 }],
        data.water.map((row) => [pdfDate(row.waterDate), qty(row.volumeLiters, "L"), row.sourceName]),
        { empty: "Aucune consommation d’eau.", totals: data.water.length ? ["Total", qty(total, "L"), ""] : undefined });
    }
    if (data.eggs && data.eggs.length) {
      const total = data.eggs.reduce((sum, row) => sum + num(row.totalEggs), 0);
      pdf.section("Production d’œufs");
      pdf.table([{ label: "Date", width: 1 }, { label: "Total", align: "right", width: 0.8 }, { label: "Cassés", align: "right", width: 0.8 }, { label: "Sales", align: "right", width: 0.8 }, { label: "À couver", align: "right", width: 0.8 }],
        data.eggs.map((row) => [pdfDate(row.recordDate), qty(row.totalEggs), qty(row.crackedEggs), qty(row.dirtyEggs), qty(row.hatchingEggs)]),
        { totals: ["Total", qty(total), "", "", ""] });
    }
    if (data.weights && data.weights.length) {
      pdf.section("Pesées");
      pdf.table([{ label: "Date", width: 1 }, { label: "Oiseaux pesés", align: "right", width: 1 }, { label: "Poids moyen", align: "right", width: 1 }, { label: "Homogénéité", align: "right", width: 1 }],
        data.weights.map((row) => [pdfDate(row.recordDate), qty(row.sampleSize), qty(row.averageWeightG, "g"), qty(row.uniformityPercent, "%")]));
    }
    if (data.biosecurity || data.sanitation) {
      pdf.section("Biosécurité et assainissement du bâtiment");
      pdf.table([{ label: "Date", width: 0.9 }, { label: "Contrôle / activité", width: 1.6 }, { label: "Résultat", width: 1 }, { label: "Action / produit", width: 2 }, { label: "Par", width: 1 }],
        [
          ...(data.biosecurity ?? []).map((row) => [String(row.recordDate ?? ""), pdfDate(row.recordDate), label(row.checkType), label(row.complianceStatus), row.actionTaken, ""]),
          ...(data.sanitation ?? []).map((row) => [String(row.sanitationDate ?? ""), pdfDate(row.sanitationDate), label(row.activityType), label(row.status), row.productName, row.performedBy]),
        ].sort((a, b) => String(a[0]).localeCompare(String(b[0]))).map((row) => row.slice(1)),
        { empty: "Aucun contrôle enregistré." });
    }
    if (data.losses && data.losses.length) {
      pdf.section("Pertes");
      pdf.table([{ label: "Date", width: 1 }, { label: "Type", width: 1.2 }, { label: "Quantité", align: "right", width: 1 }, { label: "Description", width: 3 }],
        data.losses.map((row) => [pdfDate(row.lossDate), label(row.lossType), qty(row.quantity, pdfText(row.unit ?? "")), row.description]));
    }
    pdf.signatures(["Éleveur / responsable du site", "Vétérinaire"]);
    return pdf.finish();
  });
  sendPdf(res, buffer, `${fileBase(flock)}.pdf`, req.query.inline === "1");
};

export const downloadFlockRegisterExcel: RequestHandler = async (req, res) => {
  const data = await registerData(req);
  const { flock } = data;
  const workbook = new ExcelJS.Workbook();
  workbook.created = new Date();
  const sheet = (name: string, columns: Array<[string, number]>, rows: unknown[][]) => {
    const ws = workbook.addWorksheet(name);
    ws.columns = columns.map(([header, width]) => ({ header, width }));
    ws.getRow(1).font = { bold: true };
    ws.views = [{ state: "frozen", ySplit: 1 }];
    rows.forEach((row) => ws.addRow(row.map((cell) => (cell === undefined ? null : cell))));
  };
  sheet("Lot", [["Champ", 28], ["Valeur", 40]], [
    ["Lot", named({ name: flock.name, code: flock.code })], ["Bâtiment", named(flock.house ?? { name: flock.houseName, code: flock.houseCode })], ["Site", named(flock.site ?? { name: flock.siteName })], ["Race / souche", flock.breed ?? ""],
    ["Couvoir / fournisseur", flock.sourceName ?? ""], ["Date d’arrivée", flock.arrivalDate ?? ""], ["Effectif de départ", num(flock.initialBirdCount)],
    ["Effectif actuel (calculé)", num(flock.expectedLiveBirdCount)], ["Statut", label(flock.status)], ["Période", `${data.from} → ${data.to}`],
  ]);
  if (data.mortality) sheet("Mortalité", [["Date", 12], ["Morts", 8], ["Cause", 14], ["Suspicion", 30], ["Diagnostic", 30], ["Élimination", 14]],
    data.mortality.map((row) => [row.mortalityDate, num(row.deathCount), label(row.causeCategory), row.suspectedCause, row.confirmedDiagnosis, label(row.disposalMethod)]));
  if (data.treatments) sheet("Traitements", [["Début", 12], ["Fin", 12], ["Produit", 24], ["Motif", 24], ["Dosage", 14], ["Voie", 14], ["Fin délai d’attente", 18], ["Prescrit par", 18]],
    data.treatments.map((row) => [row.treatmentDate, row.endDate, row.productName, row.reason, row.dosage, row.administrationRoute, row.withdrawalEndDate, row.prescribedBy]));
  if (data.vaccinations) sheet("Vaccinations", [["Date", 12], ["Vaccin", 24], ["Fabricant", 18], ["N° de lot", 14], ["Dose", 10], ["Voie", 14], ["Administré par", 18], ["Rappel", 12]],
    data.vaccinations.map((row) => [row.vaccinationDate, row.vaccineName, row.manufacturer, row.batchNumber, row.dose, row.administrationRoute, row.administeredBy, row.nextDueDate]));
  if (data.health) sheet("Santé", [["Date", 12], ["Type", 18], ["Gravité", 10], ["Oiseaux", 10], ["Symptômes", 30], ["Diagnostic", 30], ["Statut", 12]],
    data.health.map((row) => [row.recordDate, label(row.eventType), label(row.severity), num(row.birdsAffected), row.symptoms, row.diagnosis, label(row.status)]));
  if (data.feed) sheet("Aliment", [["Date", 12], ["Aliment", 24], ["Stade", 14], ["Quantité (kg)", 14], ["N° de lot", 14]],
    data.feed.map((row) => [row.feedDate, row.feedName, label(row.feedStage), num(row.quantityKg), row.batchNumber]));
  if (data.water) sheet("Eau", [["Date", 12], ["Volume (L)", 12], ["Source", 20]], data.water.map((row) => [row.waterDate, num(row.volumeLiters), row.sourceName]));
  if (data.eggs && data.eggs.length) sheet("Œufs", [["Date", 12], ["Total", 10], ["Cassés", 10], ["Sales", 10], ["À couver", 10]],
    data.eggs.map((row) => [row.recordDate, num(row.totalEggs), num(row.crackedEggs), num(row.dirtyEggs), num(row.hatchingEggs)]));
  if (data.weights && data.weights.length) sheet("Pesées", [["Date", 12], ["Oiseaux pesés", 14], ["Poids moyen (g)", 16], ["Homogénéité (%)", 16]],
    data.weights.map((row) => [row.recordDate, num(row.sampleSize), num(row.averageWeightG), row.uniformityPercent === null || row.uniformityPercent === undefined ? null : num(row.uniformityPercent)]));
  if (data.biosecurity) sheet("Biosécurité", [["Date", 12], ["Contrôle", 20], ["Conformité", 14], ["Risque", 10], ["Action", 30]],
    data.biosecurity.map((row) => [row.recordDate, label(row.checkType), label(row.complianceStatus), label(row.riskLevel), row.actionTaken]));
  if (data.sanitation) sheet("Assainissement", [["Date", 12], ["Activité", 20], ["Produit", 20], ["Statut", 12], ["Par", 18]],
    data.sanitation.map((row) => [row.sanitationDate, label(row.activityType), row.productName, label(row.status), row.performedBy]));
  if (data.losses && data.losses.length) sheet("Pertes", [["Date", 12], ["Type", 16], ["Quantité", 10], ["Unité", 10], ["Description", 40]],
    data.losses.map((row) => [row.lossDate, label(row.lossType), num(row.quantity), row.unit, row.description]));
  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  res.status(200).type("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet").setHeader("Content-Disposition", `attachment; filename="${fileBase(flock)}.xlsx"`).send(buffer);
};
