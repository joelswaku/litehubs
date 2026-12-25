/** Travail du jour — my checklists, the daily report and shift handovers, for one day. */
import { useCallback, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { Stack, useFocusEffect, useRouter } from "expo-router";
import { OfflineError, useAuth } from "@/lib/auth";
import { cached, useOutbox } from "@/lib/outbox";
import { keys } from "@/lib/prefetch";
import { COLORS } from "@/lib/config";
import { useLayout } from "@/lib/layout";
import { KeyboardSafe } from "@/lib/keyboard";
import { buzz, newId } from "@/lib/device";
import { errorText, longDay, today } from "@/lib/format";
import { Banner, Button, Card, styles } from "@/components/ui";
import { DateField, Empty, ListRow, Loading, Pill, Section, TextField, type Tone } from "@/components/form";
import { useT } from "@/lib/i18n";

type Run = { id: string; templateName?: string; siteName?: string | null; status: "in_progress" | "completed" | "verified" | "missed"; itemsTotal: number; itemsCompleted: number; itemsFailed: number };
type Template = { id: string; name: string; domain: string; siteName?: string | null; itemCount: number | string; items?: Array<Record<string, unknown> & { id: string; position: number }> };
type Report = { id: string; summary: string; status: string; reviewNote?: string | null };
type Handover = { id: string; siteName?: string | null; summary: string; urgentItems?: string | null; outstandingWork?: string | null; acknowledgedAt?: string | null; outgoingEmployeeName?: string | null; canAcknowledge?: boolean };
type Overview = { scope: string; checklists: Run[]; reports: Report[]; handovers: Handover[] };
const RUN: Record<Run["status"], [string, string, Tone]> = { in_progress: ["En cours", "In progress", "info"], completed: ["Terminée", "Completed", "good"], verified: ["Vérifiée", "Verified", "good"], missed: ["Manquée", "Missed", "bad"] };
const REPORT: Record<string, [string, string, Tone]> = { draft: ["Brouillon", "Draft", "muted"], submitted: ["Envoyé", "Sent", "info"], reviewed: ["Lu par le responsable", "Read by manager", "good"], flagged: ["À revoir", "Needs review", "bad"] };

export default function DailyWorkScreen() {
  const { api, org, orgSlug, can } = useAuth();
  const { add, pending } = useOutbox();
  const router = useRouter();
  const layout = useLayout();
  const { t, fr } = useT();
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
      setError(cause instanceof OfflineError ? t("Pas de réseau, et rien d’enregistré pour ce jour.", "No network, and nothing saved for this day.") : errorText(cause));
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
      if (cause instanceof OfflineError) { setError(t("Pas de réseau : rien n’a été enregistré. Réessayez quand le réseau revient.", "No network: nothing was saved. Try again when the network is back.")); return; }
      setError(errorText(cause));
    } finally {
      setBusy(null);
    }
  };
  const sendReport = async () => {
    const body = { workDate: day, reportLevel: "employee", summary: summary.trim(), workDone: workDone.trim() || null, problems: problems.trim() || null, helpNeeded: helpNeeded.trim() || null, status: "submitted" };
    setBusy("report");
    const sendKey0 = newId();
    try {
      await api("POST", org("daily-work/reports"), body, { idempotencyKey: sendKey0 });
      setMessage(t("Rapport envoyé à votre responsable.", "Report sent to your manager."));
      void load();
    } catch (cause) {
      if (cause instanceof OfflineError) { setError(t("Pas de réseau : rien n’a été enregistré. Réessayez quand le réseau revient.", "No network: nothing was saved. Try again when the network is back.")); return; } else { setError(errorText(cause)); void buzz.error(); setBusy(null); return; }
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
      if (cause instanceof OfflineError) { setError(t("Pas de réseau : rien n’a été enregistré. Réessayez quand le réseau revient.", "No network: nothing was saved. Try again when the network is back.")); return; } else setError(errorText(cause));
    } finally {
      setBusy(null);
    }
  };

  const runs = data?.runs ?? [];
  const canStart = can("daily_operations.create");
  const canReview = can("daily_operations.approve");
  return (
    <>
      <Stack.Screen options={{ title: t("Travail du jour", "Today’s work") }} />
      <KeyboardSafe>
        <ScrollView contentContainerStyle={[{ padding: 16, gap: 14, paddingBottom: 40 }, layout.content]} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={false} onRefresh={() => void load()} />}>
          {canReview ? <DateField label={t("Jour", "Day")} value={day} onChange={(value) => { setDay(value); setData(null); }} max={today()} />
            : <Text style={{ fontSize: 18, fontWeight: "800", color: COLORS.ink, textTransform: "capitalize" }}>{longDay(day)}</Text>}
          {offline ? <Banner tone="warn"><Text style={{ color: COLORS.ink }}>{t("Hors connexion : dernières données enregistrées.", "Offline: last saved data.")}</Text></Banner> : null}
          {error ? <Banner tone="bad"><Text style={{ color: COLORS.bad }}>{error}</Text></Banner> : null}
          {message ? <Banner tone={message.startsWith("Pas") || message.startsWith("No ") ? "warn" : "good"}><Text style={{ color: COLORS.ink, fontWeight: "700" }}>{message}</Text></Banner> : null}
          {!data && !error ? <Loading /> : null}

          {data ? (
            <Section icon="checkbox-outline" title={t("Mes listes de contrôle", "My checklists")} right={canStart ? <Pressable onPress={() => setPicking(!picking)}><Text style={{ color: COLORS.brand, fontWeight: "800" }}>{picking ? t("Fermer", "Close") : t("+ Commencer", "+ Start")}</Text></Pressable> : null}>
              {picking ? (
                data.templates.length ? data.templates.map((template) => (
                  <ListRow key={template.id} icon="play-circle-outline" title={template.name} subtitle={`${template.itemCount} ${t("points", "items")}${template.siteName ? ` · ${template.siteName}` : ""}`}
                    right={busy === template.id ? <Text style={styles.soft}>…</Text> : undefined} onPress={() => void start(template)} />
                )) : <Text style={styles.soft}>{t("Aucun modèle de liste. Votre responsable doit en créer un sur le site.", "No checklist templates. Your manager must create one on the website.")}</Text>
              ) : runs.length ? runs.map((run) => {
                const [labelFr, labelEn, tone] = RUN[run.status];
                const label = fr ? labelFr : labelEn;
                const pct = run.itemsTotal ? Math.round((run.itemsCompleted / run.itemsTotal) * 100) : 0;
                return (
                  <Pressable key={run.id} onPress={() => router.push({ pathname: "/daily-work/[runId]", params: { runId: run.id } })} style={({ pressed }) => ({ gap: 8, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: COLORS.line, backgroundColor: pressed ? "#eef2ee" : "#fff" })}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <Text style={{ flex: 1, fontSize: 16, fontWeight: "800", color: COLORS.ink }}>{run.templateName ?? t("Liste", "Checklist")}</Text>
                      <Pill tone={tone}>{label}</Pill>
                    </View>
                    <View style={{ height: 8, borderRadius: 4, backgroundColor: COLORS.line, overflow: "hidden" }}><View style={{ width: `${pct}%`, height: 8, backgroundColor: run.itemsFailed ? COLORS.warn : COLORS.brand }} /></View>
                    <Text style={styles.soft}>{run.itemsCompleted}/{run.itemsTotal} {t("points", "items")}{run.itemsFailed ? ` · ${run.itemsFailed} ${t("non conforme(s)", "failed")}` : ""}{run.siteName ? ` · ${run.siteName}` : ""}</Text>
                  </Pressable>
                );
              }) : <Text style={styles.soft}>{t("Aucune liste pour ce jour.", "No checklists for this day.")}{canStart ? t(" Touchez « + Commencer ».", " Tap “+ Start”.") : ""}</Text>}
            </Section>
          ) : null}

          {data ? (
            <Section icon="document-text-outline" title={t("Rapport du jour", "Daily report")}>
              {data.overview.reports.map((report) => {
                const [labelFr, labelEn, tone] = REPORT[report.status] ?? [report.status, report.status, "muted" as Tone];
                const label = fr ? labelFr : labelEn;
                return (
                  <View key={report.id} style={{ gap: 4, padding: 12, borderRadius: 12, backgroundColor: COLORS.page }}>
                    <Pill tone={tone}>{label}</Pill>
                    <Text style={styles.body}>{report.summary}</Text>
                    {report.reviewNote ? <Text style={styles.soft}>{t("Responsable : ", "Manager: ")}{report.reviewNote}</Text> : null}
                  </View>
                );
              })}
              {reporting ? (
                <View style={{ gap: 12 }}>
                  <TextField label={t("En bref, votre journée *", "Your day in short *")} value={summary} onChange={setSummary} placeholder={t("ex. nettoyage poulailler 2, distribution aliment", "e.g. cleaned poultry house 2, fed the birds")} multiline />
                  <TextField label={t("Travail fait", "Work done")} value={workDone} onChange={setWorkDone} multiline />
                  <TextField label={t("Problèmes", "Problems")} value={problems} onChange={setProblems} placeholder={t("ex. abreuvoir cassé", "e.g. broken drinker")} multiline />
                  <TextField label={t("Besoin d’aide", "Help needed")} value={helpNeeded} onChange={setHelpNeeded} multiline />
                  <View style={{ flexDirection: "row", gap: 10 }}>
                    <Button style={{ flex: 1 }} title={t("Annuler", "Cancel")} variant="secondary" onPress={() => setReporting(false)} />
                    <Button style={{ flex: 1 }} title={t("Envoyer", "Send")} onPress={() => void sendReport()} loading={busy === "report"} disabled={!summary.trim()} />
                  </View>
                </View>
              ) : <Button title={data.overview.reports.length ? t("Ajouter un rapport", "Add a report") : t("Écrire mon rapport", "Write my report")} onPress={() => { setMessage(null); setReporting(true); }} />}
            </Section>
          ) : null}

          {data ? (
            <Section icon="swap-horizontal-outline" title={t("Passations d’équipe", "Shift handovers")}>
              {data.overview.handovers.length ? data.overview.handovers.map((handover) => (
                <Card key={handover.id} style={{ gap: 6, padding: 12 }}>
                  <Text style={styles.soft}>{[handover.outgoingEmployeeName ? `${t("De", "From")} ${handover.outgoingEmployeeName}` : null, handover.siteName].filter(Boolean).join(" · ")}</Text>
                  <Text style={styles.body}>{handover.summary}</Text>
                  {handover.urgentItems ? <Text style={{ color: COLORS.bad, fontWeight: "700" }}>{t("Urgent : ", "Urgent: ")}{handover.urgentItems}</Text> : null}
                  {handover.outstandingWork ? <Text style={styles.soft}>{t("À finir : ", "To finish: ")}{handover.outstandingWork}</Text> : null}
                  {handover.acknowledgedAt ? <Pill tone="good">{t("Bien reçu", "Received")}</Pill> : pending.some((item) => item.path === org(`daily-work/handovers/${handover.id}/acknowledge`)) ? <Pill tone="warn">{t("⏳ Bien reçu · en attente de réseau", "⏳ Received · waiting for network")}</Pill> : handover.canAcknowledge ? <Button title={t("J’ai bien reçu", "I received it")} onPress={() => void acknowledge(handover)} loading={busy === handover.id} /> : null}
                </Card>
              )) : <Empty icon="swap-horizontal-outline" text={t("Aucune passation pour ce jour.", "No handovers for this day.")} />}
            </Section>
          ) : null}
        </ScrollView>
      </KeyboardSafe>
    </>
  );
}
