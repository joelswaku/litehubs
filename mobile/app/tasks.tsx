/** Mes tâches — what I must do, with a one-tap status update (network needed). */
import { useCallback, useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { Stack, useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { OfflineError, useAuth } from "@/lib/auth";
import { cached, useOutbox } from "@/lib/outbox";
import { COLORS } from "@/lib/config";
import { useLayout } from "@/lib/layout";
import { KeyboardSafe } from "@/lib/keyboard";
import { buzz, newId } from "@/lib/device";
import { errorText, shortDay, today } from "@/lib/format";
import { Banner, Button, Card, styles } from "@/components/ui";
import { Chips, Empty, Loading, Pill, Stat, TextField, type Tone } from "@/components/form";
import { useT } from "@/lib/i18n";

type Task = {
  id: string;
  code?: string | null;
  title: string;
  description?: string | null;
  status: "not_started" | "in_progress" | "blocked" | "waiting_approval" | "completed" | "cancelled";
  priority?: string | null;
  dueDate?: string | null;
  blockedReason?: string | null;
  notes?: string | null;
  projectName?: string | null;
  phaseName?: string | null;
  siteName?: string | null;
};
const STATUS: Record<Task["status"], [string, string, Tone]> = {
  not_started: ["À faire", "To do", "muted"],
  in_progress: ["En cours", "In progress", "info"],
  blocked: ["Bloquée", "Blocked", "bad"],
  waiting_approval: ["À valider", "Awaiting approval", "warn"],
  completed: ["Terminée", "Done", "good"],
  cancelled: ["Annulée", "Cancelled", "muted"],
};
const PRIORITY: Record<string, [string, string]> = { low: ["Faible", "Low"], medium: ["Moyenne", "Medium"], high: ["Élevée", "High"], critical: ["Critique", "Critical"] };
const statusOf = (status: Task["status"], fr: boolean): [string, Tone] => { const [french, english, tone] = STATUS[status]; return [fr ? french : english, tone]; };
const priorityOf = (priority: string, fr: boolean) => PRIORITY[priority]?.[fr ? 0 : 1] ?? priority;

export default function TasksScreen() {
  const { api, org, orgSlug } = useAuth();
  const { add } = useOutbox();
  const router = useRouter();
  const layout = useLayout();
  const { t, fr } = useT();
  const CHOICES: Array<[string, string]> = [["in_progress", t("En cours", "In progress")], ["blocked", t("Bloquée", "Blocked")], ["waiting_approval", t("À valider", "Awaiting approval")], ["completed", t("Terminée", "Done")]];
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [status, setStatus] = useState("in_progress");
  const [blocker, setBlocker] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const result = await cached(`my-tasks.${orgSlug}`, () => api<{ records: Task[] }>("GET", org("my-tasks")));
      setTasks(result.data.records);
      setOffline(result.offline);
      setError(null);
    } catch (cause) {
      setError(cause instanceof OfflineError ? t("Pas de réseau.", "No network.") : errorText(cause));
    }
  }, [api, org, orgSlug]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const task = tasks?.find((item) => item.id === openId) ?? null;
  useEffect(() => {
    if (!task) return;
    setStatus(["in_progress", "blocked", "waiting_approval", "completed"].includes(task.status) ? task.status : "in_progress");
    setBlocker(task.blockedReason ?? "");
    setNotes(task.notes ?? "");
    setSaved(null);
  }, [task?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    if (!task) return;
    const body = { status, blockedReason: status === "blocked" ? blocker.trim() || null : null, notes: notes.trim() || null };
    setBusy(true);
    const sendKey = newId();
    try {
      await api("PATCH", org(`my-tasks/${task.id}`), body, { idempotencyKey: sendKey });
      setSaved(t("Mise à jour enregistrée.", "Update saved."));
      void buzz.ok();
      void load();
    } catch (cause) {
      if (cause instanceof OfflineError) { setError(t("Pas de réseau : rien n’a été enregistré. Réessayez quand le réseau revient.", "No network: nothing was saved. Try again when the network is back.")); return; } else { setSaved(null); setError(errorText(cause)); void buzz.error(); }
    } finally {
      setBusy(false);
    }
  };

  const open = (tasks ?? []).filter((item) => !["completed", "cancelled"].includes(item.status));
  const done = (tasks ?? []).filter((item) => ["completed", "cancelled"].includes(item.status));
  const late = open.filter((item) => item.dueDate && item.dueDate.slice(0, 10) < today()).length;

  if (task) {
    const [label, tone] = statusOf(task.status, fr);
    return (
      <>
        <Stack.Screen options={{ title: t("Tâche", "Task"), headerLeft: () => <Pressable onPress={() => setOpenId(null)} style={{ paddingRight: 12 }}><Ionicons name="arrow-back" size={24} color={COLORS.brand} /></Pressable> }} />
        <KeyboardSafe>
          <ScrollView contentContainerStyle={[{ padding: 16, gap: 14, paddingBottom: 40 }, layout.content]} keyboardShouldPersistTaps="handled">
            <Card style={{ gap: 8 }}>
              <Pill tone={tone}>{label}</Pill>
              <Text style={{ fontSize: 22, fontWeight: "800", color: COLORS.ink }}>{task.title}</Text>
              {task.projectName ? <Text style={styles.soft}>{task.projectName}{task.phaseName ? ` · ${task.phaseName}` : ""}</Text> : null}
              <Text style={styles.soft}>{[task.siteName, task.dueDate ? `${t("Échéance", "Due")} ${shortDay(task.dueDate)}` : null, task.priority ? `${t("Priorité", "Priority")} ${priorityOf(task.priority, fr)}` : null].filter(Boolean).join(" · ")}</Text>
              {task.description ? <Text style={[styles.body, { marginTop: 6 }]}>{task.description}</Text> : null}
            </Card>
            {saved ? <Banner tone={saved.startsWith("Pas") || saved.startsWith("No ") ? "warn" : "good"}><Text style={{ color: COLORS.ink, fontWeight: "700" }}>{saved}</Text></Banner> : null}
            {error ? <Banner tone="bad"><Text style={{ color: COLORS.bad }}>{error}</Text></Banner> : null}
            {task.status === "cancelled" ? null : (
              <Card style={{ gap: 14 }}>
                <Text style={{ fontSize: 17, fontWeight: "800", color: COLORS.ink }}>{t("Où en êtes-vous ?", "Where are you at?")}</Text>
                <Chips options={CHOICES} value={status} onChange={setStatus} />
                {status === "blocked" ? <TextField label={t("Qu’est-ce qui bloque ?", "What is blocking?")} value={blocker} onChange={setBlocker} placeholder={t("ex. il manque du ciment", "e.g. cement is missing")} multiline /> : null}
                <TextField label={t("Note (facultatif)", "Note (optional)")} value={notes} onChange={setNotes} placeholder={t("Ce qui a été fait…", "What was done…")} multiline />
                <Button big title={t("Enregistrer", "Save")} onPress={() => void save()} loading={busy} disabled={status === "blocked" && !blocker.trim()} />
              </Card>
            )}
            <Button title={t("Ajouter une photo de preuve", "Add a proof photo")} variant="secondary" icon={<Ionicons name="camera-outline" size={20} color={COLORS.ink} />}
              onPress={() => router.push({ pathname: "/web", params: { path: "my-tasks", title: t("Mes tâches", "My tasks") } })} />
          </ScrollView>
        </KeyboardSafe>
      </>
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: t("Mes tâches", "My tasks"), headerLeft: undefined }} />
      <KeyboardSafe>
        <ScrollView contentContainerStyle={[{ padding: 16, gap: 12, paddingBottom: 40 }, layout.content]} refreshControl={<RefreshControl refreshing={false} onRefresh={() => void load()} />}>
          {offline ? <Banner tone="warn"><Text style={{ color: COLORS.ink }}>{t("Hors connexion : dernière liste enregistrée.", "Offline: last saved list.")}</Text></Banner> : null}
          {error ? <Banner tone="bad"><Text style={{ color: COLORS.bad }}>{error}</Text></Banner> : null}
          {tasks === null && !error ? <Loading /> : null}
          {tasks ? (
            <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap" }}>
              <Stat label={t("À faire", "To do")} value={String(open.length)} />
              <Stat label={t("Bloquées", "Blocked")} value={String(open.filter((item) => item.status === "blocked").length)} tone="bad" />
              <Stat label={t("En retard", "Overdue")} value={String(late)} tone={late ? "warn" : undefined} />
            </View>
          ) : null}
          {tasks && !open.length ? <Empty icon="checkmark-done-circle-outline" text={t("Aucune tâche à faire. Bravo !", "No tasks to do. Well done!")} /> : null}
          {open.map((item) => <TaskRow key={item.id} task={item} onPress={() => setOpenId(item.id)} />)}
          {done.length ? (
            <Pressable onPress={() => setShowDone(!showDone)} style={{ paddingVertical: 10 }}>
              <Text style={{ color: COLORS.brand, fontWeight: "800" }}>{showDone ? t("Masquer les tâches terminées", "Hide completed tasks") : t("Voir les tâches terminées", "Show completed tasks")} ({done.length})</Text>
            </Pressable>
          ) : null}
          {showDone ? done.map((item) => <TaskRow key={item.id} task={item} onPress={() => setOpenId(item.id)} />) : null}
        </ScrollView>
      </KeyboardSafe>
    </>
  );
}

function TaskRow({ task, onPress }: { task: Task; onPress: () => void }) {
  const { t, fr } = useT();
  const [label, tone] = statusOf(task.status, fr);
  const late = task.dueDate && task.dueDate.slice(0, 10) < today() && !["completed", "cancelled"].includes(task.status);
  return (
    <Pressable onPress={onPress} style={({ pressed }) => ({ backgroundColor: pressed ? "#eef2ee" : COLORS.card, borderRadius: 16, borderWidth: 1, borderColor: late ? COLORS.warn : COLORS.line, padding: 14, gap: 6 })}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Pill tone={tone}>{label}</Pill>
        {task.priority === "high" || task.priority === "critical" ? <Pill tone="bad">{priorityOf(task.priority, fr)}</Pill> : null}
        <View style={{ flex: 1 }} />
        {task.dueDate ? <Text style={{ color: late ? COLORS.warn : COLORS.inkSoft, fontWeight: late ? "800" : "500" }}>{late ? t("En retard · ", "Overdue · ") : ""}{shortDay(task.dueDate)}</Text> : null}
      </View>
      <Text style={{ fontSize: 17, fontWeight: "800", color: COLORS.ink }}>{task.title}</Text>
      {task.projectName || task.siteName ? <Text style={styles.soft}>{[task.projectName, task.siteName].filter(Boolean).join(" · ")}</Text> : null}
    </Pressable>
  );
}
