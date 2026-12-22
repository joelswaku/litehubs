"use client";

/** "Rondes de sécurité": the supervisor's dashboard and set-up of points, tags and routes. */
import { useMemo, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle, ArrowDown, ArrowUp, CheckCircle2, Clock, Copy, LocateFixed, MapPin, Nfc, Pencil, Plus, Printer,
  QrCode, RefreshCw, Route as RouteIcon, ShieldCheck, Smartphone, Trash2, X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { ErrorState, SkeletonCard } from "@/components/ui/states";
import { ApiError, del, get, orgUrl, patch, post } from "@/lib/api";
import { can } from "@/lib/permissions";
import { useLanguage } from "@/providers/language-provider";
import { useSessionUser } from "@/stores/session-store";
import {
  checkpointLink, clock, currentPosition, methodLabel, nfcError, nfcSupported, readTag, timeAgo, writeTag,
  type Checkpoint, type Report, type Round, type Route, type Scan,
} from "./patrol-kit";

const t = (fr: boolean, en: string, french: string) => (fr ? french : en);
const message = (error: unknown) => (error instanceof ApiError || error instanceof Error ? error.message : String(error));
type Tab = "dashboard" | "checkpoints" | "routes" | "history" | "reports";
type Dashboard = {
  generatedAt: string;
  routes: Array<Route & { onDuty: boolean; status: "ok" | "late" | "off_duty"; lateCheckpoints: Array<{ id: string; name: string; lastScanAt: string | null }> }>;
  checkpoints: Array<Checkpoint & { late: boolean; lastScan: { at: string; guardName: string | null; method: Scan["method"]; verified: boolean; outOfRange: boolean } | null }>;
  rounds: Round[];
  recentScans: Scan[];
  openReports: Report[];
  last24h: { scans: number; verified: number; out_of_range: number };
};
const DAYS = [
  [1, "Mon", "Lun"], [2, "Tue", "Mar"], [3, "Wed", "Mer"], [4, "Thu", "Jeu"], [5, "Fri", "Ven"], [6, "Sat", "Sam"], [7, "Sun", "Dim"],
] as const;

export function PatrolsArea({ orgSlug }: { orgSlug: string }) {
  const { locale } = useLanguage();
  const fr = locale === "fr";
  const user = useSessionUser();
  const manage = can(user, "patrols.manage");
  const scan = can(user, "patrols.scan");
  const [tab, setTab] = useState<Tab>("dashboard");
  const [editPoint, setEditPoint] = useState<string | null>(null);
  const tabs: Array<[Tab, string]> = [
    ["dashboard", t(fr, "Dashboard", "Tableau de bord")],
    ["checkpoints", t(fr, "Checkpoints & tags", "Points et étiquettes")],
    ["routes", t(fr, "Routes", "Parcours")],
    ["history", t(fr, "History", "Historique")],
    ["reports", t(fr, "Reports", "Signalements")],
  ];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <ShieldCheck className="size-8 text-brand" />
          <div>
            <h1 className="text-2xl font-bold text-ink">{t(fr, "Security patrols", "Rondes de sécurité")}</h1>
            <p className="text-sm text-ink-secondary">{t(fr, "Guards scan NFC tags or QR codes at each checkpoint; you see every round live.", "Les gardiens scannent une étiquette NFC ou un QR code à chaque point ; vous voyez chaque ronde en direct.")}</p>
          </div>
        </div>
        {scan ? <Link href={`/${orgSlug}/my-patrol`} className="inline-flex h-9 items-center gap-2 rounded-md border border-border bg-surface-2 px-4 text-sm font-medium text-ink hover:bg-surface-3"><Smartphone className="size-4" />{t(fr, "Guard screen", "Écran du gardien")}</Link> : null}
      </div>
      <div className="flex gap-1 overflow-x-auto border-b border-border">
        {tabs.filter(([id]) => manage || !["checkpoints", "routes"].includes(id)).map(([id, label]) => (
          <button key={id} type="button" onClick={() => setTab(id)} className={`shrink-0 border-b-2 px-3 py-2 text-sm font-semibold ${tab === id ? "border-brand text-brand" : "border-transparent text-ink-secondary hover:text-ink"}`}>{label}</button>
        ))}
      </div>
      {tab === "dashboard" ? <DashboardTab orgSlug={orgSlug} fr={fr} manage={manage} onSetup={() => setTab("checkpoints")} onEdit={(id) => { setEditPoint(id); setTab("checkpoints"); }} /> : null}
      {tab === "checkpoints" && manage ? <CheckpointsTab orgSlug={orgSlug} fr={fr} openId={editPoint} onOpened={() => setEditPoint(null)} /> : null}
      {tab === "routes" && manage ? <RoutesTab orgSlug={orgSlug} fr={fr} /> : null}
      {tab === "history" ? <HistoryTab orgSlug={orgSlug} fr={fr} /> : null}
      {tab === "reports" ? <ReportsTab orgSlug={orgSlug} fr={fr} manage={manage} /> : null}
    </div>
  );
}

// ------------------------------------------------------------ dashboard ----
function Kpi({ label, value, tone }: { label: string; value: string | number; tone?: "good" | "bad" | "warn" }) {
  return (
    <div className="rounded-2xl border border-border bg-surface-1 p-4">
      <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">{label}</p>
      <p className={`mt-1 text-3xl font-black ${tone === "bad" ? "text-critical" : tone === "warn" ? "text-warning" : tone === "good" ? "text-good" : "text-ink"}`}>{value}</p>
    </div>
  );
}

function DashboardTab({ orgSlug, fr, manage, onSetup, onEdit }: { orgSlug: string; fr: boolean; manage: boolean; onSetup: () => void; onEdit: (id: string) => void }) {
  const data = useQuery({ queryKey: ["patrol-dashboard", orgSlug], queryFn: () => get<Dashboard>(orgUrl(orgSlug, "patrols/dashboard")), refetchInterval: 30000 });
  if (data.isPending) return <SkeletonCard rows={6} />;
  if (data.isError) return <ErrorState description={message(data.error)} onRetry={() => void data.refetch()} />;
  const d = data.data;
  if (!d.checkpoints.length)
    return (
      <div className="rounded-2xl border border-dashed border-border p-8 text-center">
        <Nfc className="mx-auto mb-3 size-10 text-brand" />
        <p className="text-lg font-semibold text-ink">{t(fr, "No checkpoint yet", "Aucun point de contrôle")}</p>
        <p className="mx-auto mt-1 max-w-md text-sm text-ink-secondary">{t(fr, "1. Create the checkpoints (gate, henhouse, store…). 2. Link each NFC tag. 3. Group them in a route with a schedule.", "1. Créez les points (portail, poulailler, magasin…). 2. Associez chaque étiquette NFC. 3. Regroupez-les dans un parcours avec un horaire.")}</p>
        {manage ? <Button type="button" className="mt-4" onClick={onSetup}><Plus className="size-4" />{t(fr, "Create the checkpoints", "Créer les points")}</Button> : null}
      </div>
    );
  const late = d.checkpoints.filter((point) => point.late).length;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={t(fr, "Scans (24 h)", "Scans (24 h)")} value={d.last24h.scans} />
        <Kpi label={t(fr, "Verified NFC", "NFC vérifiés")} value={d.last24h.scans ? `${Math.round((d.last24h.verified / d.last24h.scans) * 100)} %` : "—"} tone="good" />
        <Kpi label={t(fr, "Late points", "Points en retard")} value={late} tone={late ? "bad" : "good"} />
        <Kpi label={t(fr, "Open reports", "Signalements ouverts")} value={d.openReports.length} tone={d.openReports.some((report) => report.severity === "urgent") ? "bad" : d.openReports.length ? "warn" : undefined} />
      </div>

      {d.routes.length ? (
        <section className="space-y-2">
          <h2 className="text-sm font-bold uppercase tracking-wider text-ink-muted">{t(fr, "Routes now", "Parcours en ce moment")}</h2>
          <div className="grid gap-3 md:grid-cols-2">
            {d.routes.map((route) => (
              <div key={route.id} className={`rounded-2xl border-2 p-4 ${route.status === "late" ? "border-critical/40 bg-critical/5" : route.status === "ok" ? "border-good/30 bg-good/5" : "border-border bg-surface-1"}`}>
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold text-ink">{route.name}</p>
                  <Badge variant={route.status === "late" ? "critical" : route.status === "ok" ? "good" : "neutral"}>
                    {route.status === "late" ? t(fr, "Late", "En retard") : route.status === "ok" ? t(fr, "On time", "À jour") : t(fr, "Off duty", "Hors service")}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-ink-muted">{route.startTime}–{route.endTime} · {t(fr, `a round every ${route.intervalMinutes} min`, `une ronde toutes les ${route.intervalMinutes} min`)} · {route.checkpoints.length} {t(fr, "points", "points")}</p>
                {route.lateCheckpoints.length ? (
                  <ul className="mt-2 space-y-1 text-sm">
                    {route.lateCheckpoints.map((point) => (
                      <li key={point.id} className="flex items-center gap-2 text-critical"><AlertTriangle className="size-4" />{point.name} — {t(fr, "last scan", "dernier scan")} {timeAgo(point.lastScanAt, fr)}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="space-y-2">
        <h2 className="text-sm font-bold uppercase tracking-wider text-ink-muted">{t(fr, "Checkpoints", "Points de contrôle")}</h2>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {d.checkpoints.map((point) => (
            <div key={point.id} role={manage ? "button" : undefined} tabIndex={manage ? 0 : undefined} onClick={manage ? () => onEdit(point.id) : undefined}
              className={`flex items-start gap-3 rounded-xl border p-3 ${manage ? "cursor-pointer hover:border-brand/40" : ""} ${point.late ? "border-critical/40 bg-critical/5" : "border-border bg-surface-1"}`}>
              {point.late ? <AlertTriangle className="mt-0.5 size-5 shrink-0 text-critical" /> : point.lastScan ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-good" /> : <Clock className="mt-0.5 size-5 shrink-0 text-ink-muted" />}
              <div className="min-w-0">
                <p className="truncate font-semibold text-ink">{point.name}</p>
                <p className="text-xs text-ink-secondary">
                  {point.lastScan ? `${timeAgo(point.lastScan.at, fr)} · ${point.lastScan.guardName ?? "—"} · ${methodLabel(point.lastScan.method, fr)}` : t(fr, "Never scanned", "Jamais scanné")}
                </p>
                {point.lastScan?.outOfRange ? <p className="text-xs font-semibold text-warning">{t(fr, "Last scan far from the point", "Dernier scan loin du point")}</p> : null}
                {!point.hasTag ? <p className="text-xs text-ink-muted">{t(fr, "No NFC tag linked", "Aucune étiquette NFC associée")}</p> : null}
              </div>
            </div>
          ))}
        </div>
      </section>

      {d.rounds.length ? (
        <section className="space-y-2">
          <h2 className="text-sm font-bold uppercase tracking-wider text-ink-muted">{t(fr, "Rounds (last 24 h)", "Rondes (24 dernières heures)")}</h2>
          <RoundsTable rounds={d.rounds} fr={fr} />
        </section>
      ) : null}

      {d.openReports.length ? (
        <section className="space-y-2">
          <h2 className="text-sm font-bold uppercase tracking-wider text-ink-muted">{t(fr, "Open reports", "Signalements ouverts")}</h2>
          <ReportList reports={d.openReports} fr={fr} orgSlug={orgSlug} manage={manage} />
        </section>
      ) : null}

      <section className="space-y-2">
        <h2 className="text-sm font-bold uppercase tracking-wider text-ink-muted">{t(fr, "Latest scans", "Derniers scans")}</h2>
        <ScansTable scans={d.recentScans} fr={fr} />
      </section>
    </div>
  );
}

function RoundsTable({ rounds, fr }: { rounds: Round[]; fr: boolean }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full min-w-[560px] text-sm">
        <thead className="bg-surface-2 text-left text-xs uppercase tracking-wider text-ink-muted">
          <tr><th className="px-3 py-2">{t(fr, "Route", "Parcours")}</th><th className="px-3 py-2">{t(fr, "Guard", "Gardien")}</th><th className="px-3 py-2">{t(fr, "Start", "Début")}</th><th className="px-3 py-2">{t(fr, "End", "Fin")}</th><th className="px-3 py-2">{t(fr, "Points", "Points")}</th><th className="px-3 py-2">{t(fr, "Status", "Statut")}</th></tr>
        </thead>
        <tbody>
          {rounds.map((round) => (
            <tr key={round.id} className="border-t border-border">
              <td className="px-3 py-2 font-medium text-ink">{round.routeName}</td>
              <td className="px-3 py-2">{round.guard.fullName ?? "—"}</td>
              <td className="px-3 py-2">{new Date(round.startedAt).toLocaleString(fr ? "fr-FR" : "en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</td>
              <td className="px-3 py-2">{clock(round.finishedAt, fr)}</td>
              <td className="px-3 py-2">
                {round.done}/{round.total}
                {round.total > round.done && round.status !== "in_progress" ? (
                  <span className="block text-xs text-critical">{t(fr, "Missed: ", "Manqués : ")}{round.checkpoints.filter((point) => !point.scan).map((point) => point.name).join(", ")}</span>
                ) : null}
              </td>
              <td className="px-3 py-2">
                <Badge variant={round.status === "completed" ? "good" : round.status === "in_progress" ? "info" : "warning"}>
                  {round.status === "completed" ? t(fr, "Complete", "Complète") : round.status === "in_progress" ? t(fr, "In progress", "En cours") : t(fr, "Incomplete", "Incomplète")}
                </Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ScansTable({ scans, fr }: { scans: Scan[]; fr: boolean }) {
  if (!scans.length) return <p className="text-sm text-ink-secondary">{t(fr, "No scan yet.", "Aucun scan pour l’instant.")}</p>;
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full min-w-[560px] text-sm">
        <thead className="bg-surface-2 text-left text-xs uppercase tracking-wider text-ink-muted">
          <tr><th className="px-3 py-2">{t(fr, "When", "Quand")}</th><th className="px-3 py-2">{t(fr, "Checkpoint", "Point")}</th><th className="px-3 py-2">{t(fr, "Guard", "Gardien")}</th><th className="px-3 py-2">{t(fr, "Method", "Méthode")}</th><th className="px-3 py-2">{t(fr, "Checks", "Contrôles")}</th></tr>
        </thead>
        <tbody>
          {scans.map((scan) => (
            <tr key={scan.id} className="border-t border-border">
              <td className="whitespace-nowrap px-3 py-2">{new Date(scan.scannedAt).toLocaleString(fr ? "fr-FR" : "en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</td>
              <td className="px-3 py-2 font-medium text-ink">{scan.checkpointName}</td>
              <td className="px-3 py-2">{scan.guard.fullName ?? "—"}</td>
              <td className="px-3 py-2"><Badge variant={scan.verified ? "good" : "neutral"}>{methodLabel(scan.method, fr)}</Badge></td>
              <td className="px-3 py-2 text-xs">
                {scan.outOfRange ? <span className="block font-semibold text-warning">{t(fr, `Far: ${scan.distanceMeters} m`, `Loin : ${scan.distanceMeters} m`)}</span> : scan.distanceMeters != null ? <span className="block text-ink-muted">{scan.distanceMeters} m</span> : <span className="block text-ink-muted">{t(fr, "No GPS", "Sans GPS")}</span>}
                {scan.outOfOrder ? <span className="block font-semibold text-warning">{t(fr, "Out of order", "Hors ordre")}</span> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ----------------------------------------------------------- checkpoints ----
function CheckpointsTab({ orgSlug, fr, openId, onOpened }: { orgSlug: string; fr: boolean; openId?: string | null; onOpened?: () => void }) {
  const client = useQueryClient();
  const key = ["patrol-checkpoints", orgSlug];
  const list = useQuery({ queryKey: key, queryFn: () => get<{ checkpoints: Checkpoint[] }>(orgUrl(orgSlug, "patrols/checkpoints")) });
  const refresh = () => { void client.invalidateQueries({ queryKey: key }); void client.invalidateQueries({ queryKey: ["patrol-dashboard", orgSlug] }); };
  const [editing, setEditing] = useState<Checkpoint | "new" | null>(null);
  const [tagging, setTagging] = useState<Checkpoint | null>(null);
  const [qr, setQr] = useState<Checkpoint | null>(null);
  const [printing, setPrinting] = useState(false);
  const remove = useMutation({ mutationFn: (id: string) => del<{ deactivated: boolean }>(orgUrl(orgSlug, `patrols/checkpoints/${id}`)), onSuccess: refresh });

  const printSheet = async (points: Checkpoint[]) => {
    setPrinting(true);
    try {
      const cards = await Promise.all(points.filter((point) => point.linkCode).map(async (point) => {
        const image = await QRCode.toDataURL(checkpointLink(orgSlug, point.linkCode!, "qr"), { margin: 1, width: 420, errorCorrectionLevel: "M" });
        const escape = (value: string) => value.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
        return `<div class="card"><img src="${image}" alt=""/><h2>${escape(point.name)}</h2>${point.zone ? `<p>${escape(point.zone)}</p>` : ""}<small>${t(fr, "Security patrol checkpoint — scan with the phone", "Point de ronde — scannez avec le téléphone")}</small></div>`;
      }));
      const win = window.open("", "_blank");
      if (!win) return;
      win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>QR</title><style>
        @page{size:A4;margin:12mm}body{font-family:system-ui,sans-serif;margin:0}
        .grid{display:grid;grid-template-columns:1fr 1fr;gap:10mm}
        .card{border:2px dashed #999;border-radius:6mm;padding:6mm;text-align:center;break-inside:avoid}
        .card img{width:60mm;height:60mm}.card h2{margin:3mm 0 1mm;font-size:16pt}.card p{margin:0;color:#444}.card small{display:block;margin-top:2mm;color:#666}
      </style></head><body><div class="grid">${cards.join("")}</div><script>window.onload=()=>setTimeout(()=>window.print(),300)<\/script></body></html>`);
      win.document.close();
    } finally {
      setPrinting(false);
    }
  };

  // Opened from the dashboard: show that point's edit form.
  const toOpen = openId ? list.data?.checkpoints.find((point) => point.id === openId) : null;
  if (toOpen && !editing) { setEditing(toOpen); onOpened?.(); }
  if (list.isPending) return <SkeletonCard rows={5} />;
  if (list.isError) return <ErrorState description={message(list.error)} onRetry={() => void list.refetch()} />;
  const points = list.data.checkpoints;
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-brand/20 bg-brand/[.04] p-4 text-sm text-ink-secondary">
        <p className="font-semibold text-ink">{t(fr, "How to install a checkpoint", "Comment installer un point")}</p>
        <ol className="mt-1 list-decimal space-y-0.5 pl-5">
          <li>{t(fr, "Create the point (e.g. “Main gate”).", "Créez le point (ex. « Portail principal »).")}</li>
          <li>{t(fr, "On site, with an Android phone in Chrome: “Link & program the tag”, hold the tag against the phone twice.", "Sur place, avec un téléphone Android dans Chrome : « Associer et programmer l’étiquette », approchez l’étiquette 2 fois.")}</li>
          <li>{t(fr, "Still on site: “Save GPS position here”.", "Toujours sur place : « Enregistrer la position GPS ici ».")}</li>
          <li>{t(fr, "Stick the tag (anti-metal tag on metal) and the printed QR code next to it.", "Collez l’étiquette (modèle anti-métal sur du métal) et le QR code imprimé à côté.")}</li>
        </ol>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => setEditing("new")}><Plus className="size-4" />{t(fr, "New checkpoint", "Nouveau point")}</Button>
        {points.length ? <Button type="button" variant="secondary" loading={printing} onClick={() => void printSheet(points.filter((point) => point.isActive))}><Printer className="size-4" />{t(fr, "Print all QR codes", "Imprimer tous les QR codes")}</Button> : null}
      </div>
      <div className="space-y-2">
        {points.map((point) => (
          <div key={point.id} className={`rounded-2xl border border-border bg-surface-1 p-3 ${point.isActive ? "" : "opacity-60"}`}>
            <div className="flex flex-wrap items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-ink">{point.name} {!point.isActive ? <Badge>{t(fr, "Inactive", "Inactif")}</Badge> : null}</p>
                <p className="text-xs text-ink-muted">{[point.zone, point.locationDetail].filter(Boolean).join(" · ") || "—"}</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <Badge variant={point.hasTag ? "good" : "warning"}>{point.hasTag ? t(fr, "NFC tag linked", "Étiquette NFC associée") : t(fr, "No NFC tag", "Pas d’étiquette NFC")}</Badge>
                  <Badge variant={point.latitude != null ? "good" : "neutral"}>{point.latitude != null ? t(fr, `GPS ± ${point.radiusMeters} m`, `GPS ± ${point.radiusMeters} m`) : t(fr, "No GPS position", "Pas de position GPS")}</Badge>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button type="button" size="sm" onClick={() => setTagging(point)}><Nfc className="size-4" />{t(fr, "Tag", "Étiquette")}</Button>
                <Button type="button" size="sm" variant="secondary" onClick={() => setQr(point)}><QrCode className="size-4" />QR</Button>
                <Button type="button" size="sm" variant="secondary" onClick={() => setEditing(point)}><Pencil className="size-4" /></Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => { if (window.confirm(t(fr, "Delete this checkpoint? If it was already scanned it is only deactivated.", "Supprimer ce point ? S’il a déjà été scanné, il est seulement désactivé."))) remove.mutate(point.id); }}><Trash2 className="size-4 text-critical" /></Button>
              </div>
            </div>
          </div>
        ))}
      </div>
      {editing ? <CheckpointForm orgSlug={orgSlug} fr={fr} checkpoint={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={refresh} /> : null}
      {tagging ? <TagDialog orgSlug={orgSlug} fr={fr} checkpoint={tagging} onClose={() => setTagging(null)} onSaved={(updated) => { setTagging(updated); refresh(); }} /> : null}
      {qr ? <QrDialog orgSlug={orgSlug} fr={fr} checkpoint={qr} onClose={() => setQr(null)} onPrint={() => void printSheet([qr])} onRegenerated={(updated) => { setQr(updated); refresh(); }} /> : null}
    </div>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-ink/60 sm:items-center sm:p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-surface-1 p-5 sm:rounded-3xl">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-lg font-bold text-ink">{title}</p>
          <button type="button" onClick={onClose} className="rounded p-1 text-ink-muted hover:bg-surface-2" aria-label="Close"><X className="size-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

function CheckpointForm({ orgSlug, fr, checkpoint, onClose, onSaved }: { orgSlug: string; fr: boolean; checkpoint: Checkpoint | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(checkpoint?.name ?? "");
  const [zone, setZone] = useState(checkpoint?.zone ?? "");
  const [locationDetail, setLocationDetail] = useState(checkpoint?.locationDetail ?? "");
  const [radius, setRadius] = useState(String(checkpoint?.radiusMeters ?? 150));
  const [position, setPosition] = useState<{ latitude: number | null; longitude: number | null }>({ latitude: checkpoint?.latitude ?? null, longitude: checkpoint?.longitude ?? null });
  const [locating, setLocating] = useState(false);
  const [gpsNote, setGpsNote] = useState<string | null>(null);
  const [active, setActive] = useState(checkpoint?.isActive ?? true);
  const save = useMutation({
    mutationFn: () => {
      const body = { name, zone: zone || null, locationDetail: locationDetail || null, radiusMeters: Number(radius) || 150, latitude: position.latitude, longitude: position.longitude, isActive: active };
      return checkpoint ? patch(orgUrl(orgSlug, `patrols/checkpoints/${checkpoint.id}`), body) : post(orgUrl(orgSlug, "patrols/checkpoints"), body);
    },
    onSuccess: () => { onSaved(); onClose(); },
  });
  const locate = async () => {
    setLocating(true);
    const here = await currentPosition(15000);
    setLocating(false);
    if (!here) { setGpsNote(t(fr, "Position unavailable: allow location and try outside.", "Position indisponible : autorisez la localisation et réessayez dehors.")); return; }
    setPosition({ latitude: here.latitude, longitude: here.longitude });
    setGpsNote(t(fr, `Position saved (precision ${here.accuracyMeters} m).`, `Position enregistrée (précision ${here.accuracyMeters} m).`));
  };
  return (
    <Modal title={checkpoint ? t(fr, "Edit checkpoint", "Modifier le point") : t(fr, "New checkpoint", "Nouveau point")} onClose={onClose}>
      <div className="space-y-3">
        <Field label={t(fr, "Name", "Nom")} required><Input value={name} onChange={(event) => setName(event.target.value)} placeholder={t(fr, "e.g. Main gate", "ex. Portail principal")} /></Field>
        <Field label={t(fr, "Zone", "Zone")}><Input value={zone} onChange={(event) => setZone(event.target.value)} placeholder={t(fr, "e.g. Poultry, Feed mill, Fields", "ex. Aviculture, Provenderie, Champs")} /></Field>
        <Field label={t(fr, "Exact place of the tag", "Endroit exact de l’étiquette")}><Textarea rows={2} value={locationDetail} onChange={(event) => setLocationDetail(event.target.value)} placeholder={t(fr, "e.g. Left pillar, 1.5 m high", "ex. Pilier gauche, à 1,50 m")} /></Field>
        <div className="rounded-xl border border-border p-3">
          <p className="text-sm font-semibold text-ink">{t(fr, "GPS position", "Position GPS")}</p>
          <p className="text-xs text-ink-muted">{position.latitude != null ? `${position.latitude.toFixed(5)}, ${position.longitude!.toFixed(5)}` : t(fr, "Not set: scans are not checked against a position.", "Non définie : les scans ne sont pas comparés à une position.")}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant="secondary" loading={locating} onClick={() => void locate()}><LocateFixed className="size-4" />{t(fr, "Save GPS position here", "Enregistrer la position GPS ici")}</Button>
            {position.latitude != null ? <Button type="button" size="sm" variant="ghost" onClick={() => setPosition({ latitude: null, longitude: null })}>{t(fr, "Remove", "Retirer")}</Button> : null}
          </div>
          {gpsNote ? <p className="mt-1 text-xs text-ink-secondary">{gpsNote}</p> : null}
          <label className="mt-2 flex items-center gap-2 text-sm text-ink-secondary">
            {t(fr, "Allowed distance (m)", "Distance acceptée (m)")}
            <Input className="h-8 w-24" type="number" min={10} max={5000} value={radius} onChange={(event) => setRadius(event.target.value)} />
          </label>
        </div>
        {checkpoint ? <label className="flex items-center gap-2 text-sm text-ink"><input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} />{t(fr, "In use", "En service")}</label> : null}
        {save.isError ? <p className="text-sm text-critical">{message(save.error)}</p> : null}
        <div className="flex gap-2">
          <Button type="button" disabled={!name.trim()} loading={save.isPending} onClick={() => save.mutate()}>{t(fr, "Save", "Enregistrer")}</Button>
          <Button type="button" variant="secondary" onClick={onClose}>{t(fr, "Cancel", "Annuler")}</Button>
        </div>
      </div>
    </Modal>
  );
}

function TagDialog({ orgSlug, fr, checkpoint, onClose, onSaved }: { orgSlug: string; fr: boolean; checkpoint: Checkpoint; onClose: () => void; onSaved: (checkpoint: Checkpoint) => void }) {
  const supported = nfcSupported();
  const [step, setStep] = useState<"idle" | "reading" | "writing" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const [abort, setAbort] = useState<AbortController | null>(null);
  const link = checkpoint.linkCode ? checkpointLink(orgSlug, checkpoint.linkCode) : "";
  const cancel = () => { abort?.abort(); setAbort(null); setStep("idle"); };
  const run = async () => {
    setError(null);
    const controller = new AbortController();
    setAbort(controller);
    try {
      setStep("reading");
      const tag = await readTag(controller.signal);
      if (!tag.serialNumber) throw new Error(t(fr, "This tag has no readable serial number: use NTAG213/215 tags.", "Cette étiquette n’a pas de numéro lisible : utilisez des NTAG213/215."));
      const { checkpoint: updated } = await patch<{ checkpoint: Checkpoint }>(orgUrl(orgSlug, `patrols/checkpoints/${checkpoint.id}`), { tagUid: tag.serialNumber });
      setStep("writing");
      await writeTag(link, controller.signal);
      setStep("done");
      onSaved(updated);
    } catch (cause) {
      setStep("idle");
      setError(cause instanceof ApiError ? cause.message : cause instanceof Error && !(cause instanceof DOMException) && !cause.message.startsWith("nfc_") ? cause.message : nfcError(cause, fr));
    } finally {
      setAbort(null);
    }
  };
  const detach = useMutation({
    mutationFn: () => patch<{ checkpoint: Checkpoint }>(orgUrl(orgSlug, `patrols/checkpoints/${checkpoint.id}`), { tagUid: null }),
    onSuccess: (result) => onSaved(result.checkpoint),
  });
  return (
    <Modal title={`${t(fr, "NFC tag", "Étiquette NFC")} — ${checkpoint.name}`} onClose={() => { cancel(); onClose(); }}>
      <div className="space-y-3">
        <Badge variant={checkpoint.hasTag ? "good" : "warning"}>{checkpoint.hasTag ? `${t(fr, "Linked tag", "Étiquette associée")} · ${checkpoint.tagUid}` : t(fr, "No tag linked yet", "Aucune étiquette associée")}</Badge>
        {supported ? (
          step === "idle" || step === "done" ? (
            <>
              {step === "done" ? <p className="flex items-center gap-2 font-semibold text-good-ink"><CheckCircle2 className="size-5" />{t(fr, "Tag linked and programmed. You can stick it.", "Étiquette associée et programmée. Vous pouvez la coller.")}</p> : null}
              <Button type="button" className="h-12 w-full" onClick={() => void run()}><Nfc className="size-5" />{checkpoint.hasTag ? t(fr, "Replace the tag", "Remplacer l’étiquette") : t(fr, "Link & program the tag", "Associer et programmer l’étiquette")}</Button>
              <p className="text-xs text-ink-muted">{t(fr, "The phone reads the chip’s serial number (verified scans), then writes the checkpoint link into it (so any phone can scan it).", "Le téléphone lit le numéro de série de la puce (scans vérifiés), puis y écrit le lien du point (pour que n’importe quel téléphone puisse la scanner).")}</p>
            </>
          ) : (
            <div className="space-y-2 text-center">
              <Nfc className="mx-auto size-14 animate-pulse text-brand" />
              <p className="text-lg font-bold text-ink">{step === "reading" ? t(fr, "1/2 — Hold the tag against the phone", "1/2 — Approchez l’étiquette du téléphone") : t(fr, "2/2 — Hold the tag again to write the link", "2/2 — Approchez de nouveau l’étiquette pour écrire le lien")}</p>
              <Button type="button" variant="secondary" onClick={cancel}>{t(fr, "Cancel", "Annuler")}</Button>
            </div>
          )
        ) : (
          <div className="space-y-2 rounded-xl border border-border p-3 text-sm text-ink-secondary">
            <p className="font-semibold text-ink">{t(fr, "This device cannot program tags from the browser.", "Cet appareil ne peut pas programmer d’étiquette depuis le navigateur.")}</p>
            <p>{t(fr, "Open this page on an Android phone in Chrome to link the tag (verified scans).", "Ouvrez cette page sur un téléphone Android dans Chrome pour associer l’étiquette (scans vérifiés).")}</p>
            <p>{t(fr, "Without Android, write this link in the tag with the free “NFC Tools” app (Write → Add a record → URL):", "Sans Android, écrivez ce lien dans l’étiquette avec l’application gratuite « NFC Tools » (Écrire → Ajouter un enregistrement → URL) :")}</p>
          </div>
        )}
        {link ? (
          <div className="flex items-center gap-2 rounded-lg bg-surface-2 p-2">
            <code className="min-w-0 flex-1 truncate text-xs">{link}</code>
            <Button type="button" size="sm" variant="ghost" onClick={() => void navigator.clipboard?.writeText(link)}><Copy className="size-4" /></Button>
          </div>
        ) : null}
        {error ? <p className="text-sm text-critical">{error}</p> : null}
        {checkpoint.hasTag ? <Button type="button" size="sm" variant="ghost" loading={detach.isPending} onClick={() => { if (window.confirm(t(fr, "Unlink this tag (lost or broken)?", "Dissocier cette étiquette (perdue ou cassée) ?"))) detach.mutate(); }}>{t(fr, "Unlink the tag", "Dissocier l’étiquette")}</Button> : null}
      </div>
    </Modal>
  );
}

function QrDialog({ orgSlug, fr, checkpoint, onClose, onPrint, onRegenerated }: { orgSlug: string; fr: boolean; checkpoint: Checkpoint; onClose: () => void; onPrint: () => void; onRegenerated: (checkpoint: Checkpoint) => void }) {
  const link = checkpoint.linkCode ? checkpointLink(orgSlug, checkpoint.linkCode, "qr") : "";
  const image = useQuery({ queryKey: ["patrol-qr", link], queryFn: () => QRCode.toDataURL(link, { margin: 1, width: 360 }), enabled: Boolean(link) });
  const regenerate = useMutation({
    mutationFn: () => post<{ checkpoint: Checkpoint }>(orgUrl(orgSlug, `patrols/checkpoints/${checkpoint.id}/new-link`), {}),
    onSuccess: (result) => onRegenerated(result.checkpoint),
  });
  return (
    <Modal title={`QR — ${checkpoint.name}`} onClose={onClose}>
      <div className="space-y-3 text-center">
        {image.data ? <img src={image.data} alt="" className="mx-auto size-64" /> : <div className="mx-auto size-64 animate-pulse rounded-xl bg-surface-2" />}
        <p className="text-xs text-ink-muted">{t(fr, "For iPhones or when NFC is not available. Scans by QR are marked as less secure than verified NFC.", "Pour les iPhone ou sans NFC. Les scans par QR sont marqués moins sûrs que le NFC vérifié.")}</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button type="button" onClick={onPrint}><Printer className="size-4" />{t(fr, "Print", "Imprimer")}</Button>
          <Button type="button" variant="secondary" loading={regenerate.isPending} onClick={() => { if (window.confirm(t(fr, "Create a new link? The old QR code and the link in the tag stop working: reprint and reprogram.", "Créer un nouveau lien ? L’ancien QR code et le lien de l’étiquette ne marcheront plus : réimprimez et reprogrammez."))) regenerate.mutate(); }}>
            <RefreshCw className="size-4" />{t(fr, "New link", "Nouveau lien")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- routes ----
function RoutesTab({ orgSlug, fr }: { orgSlug: string; fr: boolean }) {
  const client = useQueryClient();
  const routes = useQuery({ queryKey: ["patrol-routes", orgSlug], queryFn: () => get<{ routes: Route[] }>(orgUrl(orgSlug, "patrols/routes")) });
  const points = useQuery({ queryKey: ["patrol-checkpoints", orgSlug], queryFn: () => get<{ checkpoints: Checkpoint[] }>(orgUrl(orgSlug, "patrols/checkpoints")) });
  const [editing, setEditing] = useState<Route | "new" | null>(null);
  const refresh = () => { void client.invalidateQueries({ queryKey: ["patrol-routes", orgSlug] }); void client.invalidateQueries({ queryKey: ["patrol-dashboard", orgSlug] }); };
  const remove = useMutation({ mutationFn: (id: string) => del(orgUrl(orgSlug, `patrols/routes/${id}`)), onSuccess: refresh });
  if (routes.isPending || points.isPending) return <SkeletonCard rows={4} />;
  if (routes.isError) return <ErrorState description={message(routes.error)} onRetry={() => void routes.refetch()} />;
  return (
    <div className="space-y-3">
      <Button type="button" onClick={() => setEditing("new")} disabled={!points.data?.checkpoints.length}><Plus className="size-4" />{t(fr, "New route", "Nouveau parcours")}</Button>
      {!points.data?.checkpoints.length ? <p className="text-sm text-ink-secondary">{t(fr, "Create the checkpoints first.", "Créez d’abord les points de contrôle.")}</p> : null}
      {routes.data.routes.map((route) => (
        <div key={route.id} className={`rounded-2xl border border-border bg-surface-1 p-4 ${route.isActive ? "" : "opacity-60"}`}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="flex items-center gap-2 font-bold text-ink"><RouteIcon className="size-4 text-brand" />{route.name} {!route.isActive ? <Badge>{t(fr, "Inactive", "Inactif")}</Badge> : null}</p>
              <p className="text-xs text-ink-muted">
                {route.startTime}–{route.endTime} · {t(fr, `every ${route.intervalMinutes} min (+${route.graceMinutes})`, `toutes les ${route.intervalMinutes} min (+${route.graceMinutes})`)} · {DAYS.filter(([day]) => route.daysOfWeek.includes(day)).map(([, en, frDay]) => (fr ? frDay : en)).join(" ")}
                {route.enforceOrder ? ` · ${t(fr, "fixed order", "ordre imposé")}` : ""}
              </p>
            </div>
            <div className="flex gap-1.5">
              <Button type="button" size="sm" variant="secondary" onClick={() => setEditing(route)}><Pencil className="size-4" />{t(fr, "Edit", "Modifier")}</Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => { if (window.confirm(t(fr, "Delete this route?", "Supprimer ce parcours ?"))) remove.mutate(route.id); }}><Trash2 className="size-4 text-critical" /></Button>
            </div>
          </div>
          <ol className="mt-2 flex flex-wrap gap-1.5 text-sm">
            {route.checkpoints.map((point) => <li key={point.id} className="rounded-full bg-surface-2 px-2.5 py-1 text-ink">{point.position}. {point.name}</li>)}
          </ol>
        </div>
      ))}
      {editing ? <RouteForm orgSlug={orgSlug} fr={fr} route={editing === "new" ? null : editing} checkpoints={points.data?.checkpoints.filter((point) => point.isActive) ?? []} onClose={() => setEditing(null)} onSaved={refresh} /> : null}
    </div>
  );
}

function RouteForm({ orgSlug, fr, route, checkpoints, onClose, onSaved }: { orgSlug: string; fr: boolean; route: Route | null; checkpoints: Checkpoint[]; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(route?.name ?? t(fr, "Night round", "Ronde de nuit"));
  const [startTime, setStartTime] = useState(route?.startTime ?? "18:00");
  const [endTime, setEndTime] = useState(route?.endTime ?? "06:00");
  const [interval, setInterval] = useState(String(route?.intervalMinutes ?? 120));
  const [grace, setGrace] = useState(String(route?.graceMinutes ?? 15));
  const [days, setDays] = useState<number[]>(route?.daysOfWeek ?? [1, 2, 3, 4, 5, 6, 7]);
  const [enforceOrder, setEnforceOrder] = useState(route?.enforceOrder ?? false);
  const [active, setActive] = useState(route?.isActive ?? true);
  const [order, setOrder] = useState<string[]>(route?.checkpoints.map((point) => point.id) ?? checkpoints.map((point) => point.id));
  const byId = useMemo(() => new Map(checkpoints.map((point) => [point.id, point])), [checkpoints]);
  const save = useMutation({
    mutationFn: () => {
      const body = { name, startTime, endTime, intervalMinutes: Number(interval) || 120, graceMinutes: Number(grace) || 0, daysOfWeek: days, enforceOrder, isActive: active, checkpointIds: order.filter((id) => byId.has(id)) };
      return route ? patch(orgUrl(orgSlug, `patrols/routes/${route.id}`), body) : post(orgUrl(orgSlug, "patrols/routes"), body);
    },
    onSuccess: () => { onSaved(); onClose(); },
  });
  const move = (index: number, delta: number) => {
    const next = [...order];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target]!, next[index]!];
    setOrder(next);
  };
  return (
    <Modal title={route ? t(fr, "Edit route", "Modifier le parcours") : t(fr, "New route", "Nouveau parcours")} onClose={onClose}>
      <div className="space-y-3">
        <Field label={t(fr, "Name", "Nom")} required><Input value={name} onChange={(event) => setName(event.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label={t(fr, "From", "De")}><Input type="time" value={startTime} onChange={(event) => setStartTime(event.target.value)} /></Field>
          <Field label={t(fr, "To", "À")}><Input type="time" value={endTime} onChange={(event) => setEndTime(event.target.value)} /></Field>
          <Field label={t(fr, "A round every (min)", "Une ronde toutes les (min)")}><Input type="number" min={10} max={1440} value={interval} onChange={(event) => setInterval(event.target.value)} /></Field>
          <Field label={t(fr, "Tolerance (min)", "Tolérance (min)")}><Input type="number" min={0} max={240} value={grace} onChange={(event) => setGrace(event.target.value)} /></Field>
        </div>
        <p className="text-xs text-ink-muted">{t(fr, "Same start and end time = 24 h a day. End before start = overnight.", "Même heure de début et de fin = 24 h/24. Fin avant le début = de nuit.")}</p>
        <div className="flex flex-wrap gap-1.5">
          {DAYS.map(([day, en, frDay]) => (
            <button key={day} type="button" onClick={() => setDays(days.includes(day) ? days.filter((item) => item !== day) : [...days, day])}
              className={`rounded-full border px-3 py-1 text-sm ${days.includes(day) ? "border-brand bg-brand/10 font-semibold text-brand" : "border-border text-ink-secondary"}`}>{fr ? frDay : en}</button>
          ))}
        </div>
        <div className="rounded-xl border border-border p-2">
          <p className="mb-1 px-1 text-sm font-semibold text-ink">{t(fr, "Checkpoints, in walking order", "Points, dans l’ordre de passage")}</p>
          <ol className="space-y-1">
            {order.filter((id) => byId.has(id)).map((id, index, list) => (
              <li key={id} className="flex items-center gap-2 rounded-lg bg-surface-2/60 px-2 py-1.5 text-sm">
                <span className="w-5 text-ink-muted">{index + 1}.</span>
                <span className="min-w-0 flex-1 truncate text-ink">{byId.get(id)!.name}</span>
                <button type="button" disabled={index === 0} onClick={() => move(order.indexOf(id), -1)} className="rounded p-1 disabled:opacity-30"><ArrowUp className="size-4" /></button>
                <button type="button" disabled={index === list.length - 1} onClick={() => move(order.indexOf(id), 1)} className="rounded p-1 disabled:opacity-30"><ArrowDown className="size-4" /></button>
                <button type="button" onClick={() => setOrder(order.filter((item) => item !== id))} className="rounded p-1 text-critical"><X className="size-4" /></button>
              </li>
            ))}
          </ol>
          {checkpoints.some((point) => !order.includes(point.id)) ? (
            <select className="mt-2 h-9 w-full rounded-md border border-border-strong bg-surface-1 px-2 text-sm" value="" onChange={(event) => { if (event.target.value) setOrder([...order, event.target.value]); }}>
              <option value="">{t(fr, "+ Add a checkpoint", "+ Ajouter un point")}</option>
              {checkpoints.filter((point) => !order.includes(point.id)).map((point) => <option key={point.id} value={point.id}>{point.name}</option>)}
            </select>
          ) : null}
        </div>
        <label className="flex items-center gap-2 text-sm text-ink"><input type="checkbox" checked={enforceOrder} onChange={(event) => setEnforceOrder(event.target.checked)} />{t(fr, "Points must be scanned in this order (flag otherwise)", "Les points doivent être scannés dans cet ordre (sinon signalé)")}</label>
        <label className="flex items-center gap-2 text-sm text-ink"><input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} />{t(fr, "Active", "Actif")}</label>
        {save.isError ? <p className="text-sm text-critical">{message(save.error)}</p> : null}
        <div className="flex gap-2">
          <Button type="button" disabled={!name.trim() || !days.length} loading={save.isPending} onClick={() => save.mutate()}>{t(fr, "Save", "Enregistrer")}</Button>
          <Button type="button" variant="secondary" onClick={onClose}>{t(fr, "Cancel", "Annuler")}</Button>
        </div>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------- history/reports ----
function HistoryTab({ orgSlug, fr }: { orgSlug: string; fr: boolean }) {
  const today = new Date();
  const toInput = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const [from, setFrom] = useState(toInput(new Date(today.getTime() - 6 * 86400000)));
  const [to, setTo] = useState(toInput(today));
  const query = `from=${encodeURIComponent(new Date(`${from}T00:00:00`).toISOString())}&to=${encodeURIComponent(new Date(`${to}T23:59:59`).toISOString())}&limit=1000`;
  const data = useQuery({ queryKey: ["patrol-history", orgSlug, query], queryFn: () => get<{ scans: Scan[]; rounds: Round[] }>(`${orgUrl(orgSlug, "patrols/history")}?${query}`) });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <Field label={t(fr, "From", "Du")}><Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></Field>
        <Field label={t(fr, "To", "Au")}><Input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></Field>
      </div>
      {data.isPending ? <SkeletonCard rows={5} /> : data.isError ? <ErrorState description={message(data.error)} onRetry={() => void data.refetch()} /> : (
        <>
          <h2 className="text-sm font-bold uppercase tracking-wider text-ink-muted">{t(fr, "Rounds", "Rondes")} ({data.data.rounds.length})</h2>
          {data.data.rounds.length ? <RoundsTable rounds={data.data.rounds} fr={fr} /> : <p className="text-sm text-ink-secondary">—</p>}
          <h2 className="text-sm font-bold uppercase tracking-wider text-ink-muted">{t(fr, "Scans", "Scans")} ({data.data.scans.length})</h2>
          <ScansTable scans={data.data.scans} fr={fr} />
        </>
      )}
    </div>
  );
}

function ReportList({ reports, fr, orgSlug, manage }: { reports: Report[]; fr: boolean; orgSlug: string; manage: boolean }) {
  const client = useQueryClient();
  const resolve = useMutation({
    mutationFn: ({ id, note }: { id: string; note: string | null }) => post(orgUrl(orgSlug, `patrols/reports/${id}/resolve`), { resolutionNote: note }),
    onSuccess: () => { void client.invalidateQueries({ queryKey: ["patrol-dashboard", orgSlug] }); void client.invalidateQueries({ queryKey: ["patrol-reports", orgSlug] }); },
  });
  if (!reports.length) return <p className="text-sm text-ink-secondary">{t(fr, "No report.", "Aucun signalement.")}</p>;
  return (
    <div className="space-y-2">
      {reports.map((report) => (
        <div key={report.id} className={`rounded-xl border p-3 ${report.status === "open" && report.severity === "urgent" ? "border-critical/40 bg-critical/5" : "border-border bg-surface-1"}`}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={report.severity === "urgent" ? "critical" : report.severity === "warning" ? "warning" : "info"}>{report.severity === "urgent" ? "Urgent" : report.severity === "warning" ? t(fr, "Problem", "Problème") : "Note"}</Badge>
                {report.checkpointName ? <span className="flex items-center gap-1 text-sm font-semibold text-ink"><MapPin className="size-3.5" />{report.checkpointName}</span> : null}
                <span className="text-xs text-ink-muted">{report.guard.fullName} · {timeAgo(report.createdAt, fr)}</span>
              </div>
              <p className="mt-1 whitespace-pre-wrap text-sm text-ink">{report.description}</p>
              {report.status === "resolved" ? <p className="mt-1 text-xs text-good-ink">{t(fr, "Resolved by", "Résolu par")} {report.resolvedByName ?? "—"}{report.resolutionNote ? ` — ${report.resolutionNote}` : ""}</p> : null}
            </div>
            {manage && report.status === "open" ? (
              <Button type="button" size="sm" variant="secondary" loading={resolve.isPending && resolve.variables?.id === report.id}
                onClick={() => { const note = window.prompt(t(fr, "What was done? (optional)", "Qu’est-ce qui a été fait ? (facultatif)")); if (note !== null) resolve.mutate({ id: report.id, note: note.trim() || null }); }}>
                <CheckCircle2 className="size-4" />{t(fr, "Resolved", "Résolu")}
              </Button>
            ) : null}
          </div>
        </div>
      ))}
    </div>
  );
}

function ReportsTab({ orgSlug, fr, manage }: { orgSlug: string; fr: boolean; manage: boolean }) {
  const [status, setStatus] = useState<"open" | "resolved" | "">("open");
  const data = useQuery({ queryKey: ["patrol-reports", orgSlug, status], queryFn: () => get<{ reports: Report[] }>(`${orgUrl(orgSlug, "patrols/reports")}${status ? `?status=${status}` : ""}`) });
  return (
    <div className="space-y-3">
      <div className="flex gap-1.5">
        {([["open", t(fr, "Open", "Ouverts")], ["resolved", t(fr, "Resolved", "Résolus")], ["", t(fr, "All", "Tous")]] as const).map(([value, label]) => (
          <button key={value} type="button" onClick={() => setStatus(value)} className={`rounded-full border px-3 py-1 text-sm ${status === value ? "border-brand bg-brand/10 font-semibold text-brand" : "border-border text-ink-secondary"}`}>{label}</button>
        ))}
      </div>
      {data.isPending ? <SkeletonCard rows={4} /> : data.isError ? <ErrorState description={message(data.error)} onRetry={() => void data.refetch()} /> : <ReportList reports={data.data.reports} fr={fr} orgSlug={orgSlug} manage={manage} />}
    </div>
  );
}
