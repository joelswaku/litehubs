/** Travail du jour — my checklists, the daily report and shift handovers, for one day. */
import { useCallback, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { Stack, useFocusEffect, useRouter } from "expo-router";
import { OfflineError, useAuth } from "@/lib/auth";
import { cached, readCache, useOutbox, writeCache } from "@/lib/outbox";
import { keys } from "@/lib/prefetch";
import * as Crypto from "expo-crypto";
import { COLORS } from "@/lib/config";
import { useLayout } from "@/lib/layout";
import { KeyboardSafe } from "@/lib/keyboard";
import { buzz, newId } from "@/lib/device";
import { errorText, longDay, today } from "@/lib/format";
import { Banner, Button, Card, styles } from "@/components/ui";
import { DateField, Empty, ListRow, Loading, Pill, Section, TextField, type Tone } from "@/components/form";

type Run = { id: string; templateName?: string; siteName?: string | null; status: "in_progress" | "completed" | "verified" | "missed"; itemsTotal: number; itemsCompleted: number; itemsFailed: number };
type Template = { id: string; name: string; domain: string; siteName?: string | null; itemCount: number | string; items?: Array<Record<string, unknown> & { id: string; position: number }> };
type Report = { id: string; summary: string; status: string; reviewNote?: string | null };
type Handover = { id: string; siteName?: string | null; summary: string; urgentItems?: string | null; outstandingWork?: string | null; acknowledgedAt?: string | null; outgoingEmployeeName?: string | null; canAcknowledge?: boolean };
type Overview = { scope: string; checklists: Run[]; reports: Report[]; handovers: Handover[] };
const RUN: Record<Run["status"], [string, Tone]> = { in_progress: ["En cours", "info"], completed: ["Terminée", "good"], verified: ["Vérifiée", "good"], missed: ["Manquée", "bad"] };
const REPORT: Record<string, [string, Tone]> = { draft: ["Brouillon", "muted"], submitted: ["Envoyé", "info"], reviewed: ["Lu par le responsable", "good"], flagged: ["À revoir", "bad"] };

export default function DailyWorkScreen() {
  const { api, org, orgSlug, can } = useAuth();
  const { add, pending } = useOutbox();
  const router = useRouter();
  const layout = useLayout();
  const [day, setDay] = useState(today());
  const [data, setData] = useState<{ overview: Overview; runs: Run[]; templates: Template[] } | null>(null);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [summary, setSummary] = useState("");
  const [workDone, setWorkDone] = useState("");
  const [problems, setProblems] = useState("");
  const [helpNeeded, setHelpNeeded] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const result = await cached(`daily-work.${orgSlug}.${day}`, async () => {
        const [overview, runs, templates] = await Promise.all([
          api<{ overview: Overview }>("GET", org(`daily-work/overview?workDate=${day}`)),
          api<{ runs: Run[] }>("GET", org(`daily-work/runs?workDate=${day}&limit=100`)),
          api<{ templates: Template[] }>("GET", org("daily-work/templates?limit=200")).catch(() => ({ templates: [] as Template[] })),
        ]);
        return { overview: overview.overview, runs: runs.runs, templates: templates.templates };
      });
      setData(result.data);
      setOffline(result.offline);
      setError(null);
    } catch (cause) {
      setError(cause instanceof OfflineError ? "Pas de réseau, et rien d’enregistré pour ce jour." : errorText(cause));
    }
  }, [api, org, orgSlug, day]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const start = async (template: Template) => {
    setBusy(template.id);
    try {
      const result = await api<{ run: { id: string } }>("POST", org("daily-work/runs"), { templateId: template.id, workDate: day });
      setPicking(false);
      router.push({ pathname: "/daily-work/[runId]", params: { runId: result.run.id } });
    } catch (cause) {
      if (cause instanceof OfflineError) { await startOffline(template); return; }
      setError(errorText(cause));
    } finally {
      setBusy(null);
    }
  };
  /** Without network: the list is made on the phone with its own id and sent later, before its answers. */
  const startOffline = async (template: Template) => {
    const o = orgSlug ?? "";
    const dayKey = keys.dailyWork(o, day);
    const saved = await readCache<{ overview: Overview; runs: Run[]; templates: Template[] }>(dayKey);
    const already = saved?.runs.find((run) => (run as Run & { templateId?: string }).templateId === template.id || (run.templateName === template.name && run.status === "in_progress"));
    if (already) { setPicking(false); router.push({ pathname: "/daily-work/[runId]", params: { runId: already.id } }); return; }
    if (!template.items?.length) { setError("Pas de réseau, et les points de cette liste n’ont pas été téléchargés."); return; }
    const id = Crypto.randomUUID();
    await add({ id: newId(), kind: "record", label: `Liste — ${template.name}`, path: org("daily-work/runs"), body: { id, templateId: template.id, workDate: day } });
    const run = { id, templateId: template.id, templateName: template.name, siteName: template.siteName ?? null, workDate: day, status: "in_progress" as const, itemsTotal: template.items.length, itemsCompleted: 0, itemsFailed: 0, items: template.items };
    await writeCache(keys.dailyRun(o, id), { run });
    if (saved) await writeCache(dayKey, { ...saved, runs: [run, ...saved.runs] });
    setPicking(false);
    router.push({ pathname: "/daily-work/[runId]", params: { runId: id } });
  };
  const sendReport = async () => {
    const body = { workDate: day, reportLevel: "employee", summary: summary.trim(), workDone: workDone.trim() || null, problems: problems.trim() || null, helpNeeded: helpNeeded.trim() || null, status: "submitted" };
    setBusy("report");
    const sendKey0 = newId();
    try {
      await api("POST", org("daily-work/reports"), body, { idempotencyKey: sendKey0 });
      setMessage("Rapport envoyé à votre responsable.");
      void load();
    } catch (cause) {
      if (cause instanceof OfflineError) {
        await add({ id: sendKey0, kind: "report", label: `Rapport du ${day}`, path: org("daily-work/reports"), body });
        setMessage("Pas de réseau : rapport gardé sur le téléphone, envoyé au retour du réseau.");
      } else { setError(errorText(cause)); void buzz.error(); setBusy(null); return; }
    }
    void buzz.ok();
    setReporting(false);
    setSummary(""); setWorkDone(""); setProblems(""); setHelpNeeded("");
    setBusy(null);
  };
  const acknowledge = async (handover: Handover) => {
    setBusy(handover.id);
    const sendKey1 = newId();
    try {
      await api("POST", org(`daily-work/handovers/${handover.id}/acknowledge`), undefined, { idempotencyKey: sendKey1 });
      void buzz.ok();
      void load();
    } catch (cause) {
      if (cause instanceof OfflineError) {
        await add({ id: sendKey1, kind: "record", label: "Passation confirmée", path: org(`daily-work/handovers/${handover.id}/acknowledge`), body: {} });
        void buzz.ok();
        setMessage("Pas de réseau : la confirmation partira au retour du réseau.");
      } else setError(errorText(cause));
    } finally {
      setBusy(null);
    }
  };

  const runs = data?.runs ?? [];
  const canStart = can("daily_operations.create");
  const canReview = can("daily_operations.approve");
  return (
    <>
      <Stack.Screen options={{ title: "Travail du jour" }} />
      <KeyboardSafe>
        <ScrollView contentContainerStyle={[{ padding: 16, gap: 14, paddingBottom: 40 }, layout.content]} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={false} onRefresh={() => void load()} />}>
          {canReview ? <DateField label="Jour" value={day} onChange={(value) => { setDay(value); setData(null); }} max={today()} />
            : <Text style={{ fontSize: 18, fontWeight: "800", color: COLORS.ink, textTransform: "capitalize" }}>{longDay(day)}</Text>}
          {offline ? <Banner tone="warn"><Text style={{ color: COLORS.ink }}>Hors connexion : dernières données enregistrées.</Text></Banner> : null}
          {error ? <Banner tone="bad"><Text style={{ color: COLORS.bad }}>{error}</Text></Banner> : null}
          {message ? <Banner tone={message.startsWith("Pas") ? "warn" : "good"}><Text style={{ color: COLORS.ink, fontWeight: "700" }}>{message}</Text></Banner> : null}
          {!data && !error ? <Loading /> : null}

          {data ? (
            <Section icon="checkbox-outline" title="Mes listes de contrôle" right={canStart ? <Pressable onPress={() => setPicking(!picking)}><Text style={{ color: COLORS.brand, fontWeight: "800" }}>{picking ? "Fermer" : "+ Commencer"}</Text></Pressable> : null}>
              {picking ? (
                data.templates.length ? data.templates.map((template) => (
                  <ListRow key={template.id} icon="play-circle-outline" title={template.name} subtitle={`${template.itemCount} points${template.siteName ? ` · ${template.siteName}` : ""}`}
                    right={busy === template.id ? <Text style={styles.soft}>…</Text> : undefined} onPress={() => void start(template)} />
                )) : <Text style={styles.soft}>Aucun modèle de liste. Votre responsable doit en créer un sur le site.</Text>
              ) : runs.length ? runs.map((run) => {
                const [label, tone] = RUN[run.status];
                const pct = run.itemsTotal ? Math.round((run.itemsCompleted / run.itemsTotal) * 100) : 0;
                return (
                  <Pressable key={run.id} onPress={() => router.push({ pathname: "/daily-work/[runId]", params: { runId: run.id } })} style={({ pressed }) => ({ gap: 8, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: COLORS.line, backgroundColor: pressed ? "#eef2ee" : "#fff" })}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <Text style={{ flex: 1, fontSize: 16, fontWeight: "800", color: COLORS.ink }}>{run.templateName ?? "Liste"}</Text>
                      <Pill tone={tone}>{label}</Pill>
                    </View>
                    <View style={{ height: 8, borderRadius: 4, backgroundColor: COLORS.line, overflow: "hidden" }}><View style={{ width: `${pct}%`, height: 8, backgroundColor: run.itemsFailed ? COLORS.warn : COLORS.brand }} /></View>
                    <Text style={styles.soft}>{run.itemsCompleted}/{run.itemsTotal} points{run.itemsFailed ? ` · ${run.itemsFailed} non conforme(s)` : ""}{run.siteName ? ` · ${run.siteName}` : ""}</Text>
                  </Pressable>
                );
              }) : <Text style={styles.soft}>Aucune liste pour ce jour.{canStart ? " Touchez « + Commencer »." : ""}</Text>}
            </Section>
          ) : null}

          {data ? (
            <Section icon="document-text-outline" title="Rapport du jour">
              {data.overview.reports.map((report) => {
                const [label, tone] = REPORT[report.status] ?? [report.status, "muted" as Tone];
                return (
                  <View key={report.id} style={{ gap: 4, padding: 12, borderRadius: 12, backgroundColor: COLORS.page }}>
                    <Pill tone={tone}>{label}</Pill>
                    <Text style={styles.body}>{report.summary}</Text>
                    {report.reviewNote ? <Text style={styles.soft}>Responsable : {report.reviewNote}</Text> : null}
                  </View>
                );
              })}
              {reporting ? (
                <View style={{ gap: 12 }}>
                  <TextField label="En bref, votre journée *" value={summary} onChange={setSummary} placeholder="ex. nettoyage poulailler 2, distribution aliment" multiline />
                  <TextField label="Travail fait" value={workDone} onChange={setWorkDone} multiline />
                  <TextField label="Problèmes" value={problems} onChange={setProblems} placeholder="ex. abreuvoir cassé" multiline />
                  <TextField label="Besoin d’aide" value={helpNeeded} onChange={setHelpNeeded} multiline />
                  <View style={{ flexDirection: "row", gap: 10 }}>
                    <Button style={{ flex: 1 }} title="Annuler" variant="secondary" onPress={() => setReporting(false)} />
                    <Button style={{ flex: 1 }} title="Envoyer" onPress={() => void sendReport()} loading={busy === "report"} disabled={!summary.trim()} />
                  </View>
                </View>
              ) : <Button title={data.overview.reports.length ? "Ajouter un rapport" : "Écrire mon rapport"} onPress={() => { setMessage(null); setReporting(true); }} />}
            </Section>
          ) : null}

          {data ? (
            <Section icon="swap-horizontal-outline" title="Passations d’équipe">
              {data.overview.handovers.length ? data.overview.handovers.map((handover) => (
                <Card key={handover.id} style={{ gap: 6, padding: 12 }}>
                  <Text style={styles.soft}>{[handover.outgoingEmployeeName ? `De ${handover.outgoingEmployeeName}` : null, handover.siteName].filter(Boolean).join(" · ")}</Text>
                  <Text style={styles.body}>{handover.summary}</Text>
                  {handover.urgentItems ? <Text style={{ color: COLORS.bad, fontWeight: "700" }}>Urgent : {handover.urgentItems}</Text> : null}
                  {handover.outstandingWork ? <Text style={styles.soft}>À finir : {handover.outstandingWork}</Text> : null}
                  {handover.acknowledgedAt ? <Pill tone="good">Bien reçu</Pill> : pending.some((item) => item.path === org(`daily-work/handovers/${handover.id}/acknowledge`)) ? <Pill tone="warn">⏳ Bien reçu · en attente de réseau</Pill> : handover.canAcknowledge ? <Button title="J’ai bien reçu" onPress={() => void acknowledge(handover)} loading={busy === handover.id} /> : null}
                </Card>
              )) : <Empty icon="swap-horizontal-outline" text="Aucune passation pour ce jour." />}
            </Section>
          ) : null}
        </ScrollView>
      </KeyboardSafe>
    </>
  );
}
