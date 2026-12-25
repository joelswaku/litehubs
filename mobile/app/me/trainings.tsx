/** Mes formations — what to follow, progress, and one tap to open the course. */
import { useCallback, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { Stack, useFocusEffect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { OfflineError, useAuth } from "@/lib/auth";
import { cached } from "@/lib/outbox";
import { COLORS } from "@/lib/config";
import { useLayout } from "@/lib/layout";
import { errorText, shortDay, today } from "@/lib/format";
import { Banner, styles } from "@/components/ui";
import { Empty, Loading, Pill, type Tone } from "@/components/form";
import { useT } from "@/lib/i18n";

type Assignment = { id: string; status: string; dueOn?: string | null; completedOn?: string | null; progressPercent: number; course: { name: string; category: string; description?: string | null; isMandatory: boolean } };
const STATUS: Record<string, [string, string, Tone]> = { assigned: ["À commencer", "To start", "info"], in_progress: ["En cours", "In progress", "info"], awaiting_review: ["En validation", "Under review", "warn"], completed: ["Terminée", "Completed", "good"], overdue: ["En retard", "Overdue", "bad"], waived: ["Dispensé", "Waived", "muted"] };

export default function TrainingsScreen() {
  const { api, org, orgSlug } = useAuth();
  const router = useRouter();
  const layout = useLayout();
  const insets = useSafeAreaInsets();
  const { t, fr } = useT();
  const [list, setList] = useState<Assignment[] | null>(null);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const result = await cached(`my-trainings.${orgSlug}`, () => api<{ assignments: Assignment[] }>("GET", org("my-trainings")));
      setList(result.data.assignments);
      setOffline(result.offline);
      setError(null);
    } catch (cause) {
      setError(cause instanceof OfflineError ? t("Pas de réseau.", "No network.") : errorText(cause));
    }
  }, [api, org, orgSlug]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const todo = (list ?? []).filter((item) => !["completed", "waived"].includes(item.status));
  const done = (list ?? []).filter((item) => ["completed", "waived"].includes(item.status));
  const row = (item: Assignment) => {
    const late = item.dueOn && item.dueOn.slice(0, 10) < today() && !["completed", "waived"].includes(item.status);
    const [labelFr, labelEn, tone] = late ? ["En retard", "Overdue", "bad" as Tone] : STATUS[item.status] ?? [item.status, item.status, "muted" as Tone];
    const label = fr ? labelFr : labelEn;
    const pct = Math.max(0, Math.min(100, Math.round(item.progressPercent ?? 0)));
    return (
      <Pressable key={item.id} onPress={() => router.push({ pathname: "/me/training/[id]", params: { id: item.id } })}
        style={({ pressed }) => ({ backgroundColor: pressed ? "#eef2ee" : COLORS.card, borderRadius: 16, borderWidth: 1, borderColor: late ? COLORS.bad : COLORS.line, padding: 14, gap: 8 })}>
        <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
          <Pill tone={tone}>{label}</Pill>
          {item.course.isMandatory ? <Pill tone="warn">{t("Obligatoire", "Mandatory")}</Pill> : null}
          <View style={{ flex: 1 }} />
          {item.dueOn && !["completed", "waived"].includes(item.status) ? <Text style={styles.soft}>{t("Avant le", "Due")} {shortDay(item.dueOn)}</Text> : null}
        </View>
        <Text style={{ fontSize: 17, fontWeight: "800", color: COLORS.ink }}>{item.course.name}</Text>
        <View style={{ height: 8, borderRadius: 4, backgroundColor: COLORS.line, overflow: "hidden" }}><View style={{ width: `${pct}%`, height: 8, backgroundColor: COLORS.brand }} /></View>
        <Text style={styles.soft}>{pct}% · {item.status === "completed" ? t("Revoir", "Review") : item.status === "assigned" ? t("Commencer", "Start") : t("Continuer", "Continue")} →</Text>
      </Pressable>
    );
  };
  return (
    <>
      <Stack.Screen options={{ title: t("Mes formations", "My training") }} />
      <ScrollView contentContainerStyle={[{ padding: 16, gap: 12, paddingBottom: insets.bottom + 40 }, layout.content]} refreshControl={<RefreshControl refreshing={false} onRefresh={() => void load()} />}>
        {offline ? <Banner tone="warn"><Text style={{ color: COLORS.ink }}>{t("Hors connexion : le réseau est nécessaire pour suivre une formation.", "Offline: a network connection is needed to follow a course.")}</Text></Banner> : null}
        {error ? <Banner tone="bad"><Text style={{ color: COLORS.bad }}>{error}</Text></Banner> : null}
        {list === null && !error ? <Loading /> : null}
        {list && !list.length ? <Empty icon="school-outline" text={t("Aucune formation pour l’instant.", "No training yet.")} /> : null}
        {todo.map(row)}
        {done.length ? <Text style={[styles.h2, { marginTop: 8 }]}>{t("Terminées", "Completed")}</Text> : null}
        {done.map(row)}
      </ScrollView>
    </>
  );
}
