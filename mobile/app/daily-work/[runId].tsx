/** One checklist: answer each point with big buttons, then finish. */
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { OfflineError, useAuth } from "@/lib/auth";
import { cached, useOutbox } from "@/lib/outbox";
import { keys } from "@/lib/prefetch";
import { COLORS } from "@/lib/config";
import { useLayout } from "@/lib/layout";
import { KeyboardSafe } from "@/lib/keyboard";
import { buzz, newId } from "@/lib/device";
import { errorText, num } from "@/lib/format";
import { Banner, Button, Card, styles } from "@/components/ui";
import { Loading, Pill } from "@/components/form";
import { useT } from "@/lib/i18n";

type Item = { id: string; position: number; prompt: string; responseType: "boolean" | "number" | "text" | "choice" | "photo" | "record"; unit: string | null; isRequired: boolean; guidance?: string | null; recordModule?: "poultry" | "pigs" | "agriculture" | null; recordResource?: string | null;
  booleanValue?: boolean | null; numberValue?: string | number | null; textValue?: string | null; passed?: boolean | null; comment?: string | null };
type Run = { id: string; templateName?: string; siteName?: string | null; workDate: string; status: string; items?: Item[] };

export default function RunScreen() {
  const { runId } = useLocalSearchParams<{ runId: string }>();
  const { api, org, orgSlug } = useAuth();
  const { add, pending } = useOutbox();
  const router = useRouter();
  const layout = useLayout();
  const { t } = useT();
  const [run, setRun] = useState<Run | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pendingRef = useRef(pending);
  pendingRef.current = pending;

  const load = useCallback(async () => {
    try {
      const result = await cached(keys.dailyRun(orgSlug ?? "", String(runId)), () => api<{ run: Run }>("GET", org(`daily-work/runs/${runId}`)));
      const current = result.data.run;
      setRun(current);
      setError(null);
    } catch (cause) {
      setError(cause instanceof OfflineError ? t("Pas de réseau.", "No network.") : errorText(cause));
    }
  }, [api, org, orgSlug, runId]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const answer = async (item: Item, body: Record<string, unknown>) => {
    setRun((current) => current && { ...current, items: current.items?.map((entry) => (entry.id === item.id ? { ...entry, ...body } as Item : entry)) });
    const path = org(`daily-work/runs/${runId}/items/${item.id}/response`);
    const sendKey0 = newId();
    try {
      await api("PUT", path, body, { idempotencyKey: sendKey0 });
      void buzz.ok();
    } catch (cause) {
      if (cause instanceof OfflineError) { setError(t("Pas de réseau : rien n’a été enregistré. Réessayez quand le réseau revient.", "No network: nothing was saved. Try again when the network is back.")); void load(); return; } else { setError(errorText(cause)); void buzz.error(); void load(); }
    }
  };
  const finish = async () => {
    setBusy(true);
    const sendKey1 = newId();
    try {
      await api("POST", org(`daily-work/runs/${runId}/complete`), undefined, { idempotencyKey: sendKey1 });
      void buzz.ok();
      router.back();
    } catch (cause) {
      if (cause instanceof OfflineError) { setError(t("Pas de réseau : rien n’a été enregistré. Réessayez quand le réseau revient.", "No network: nothing was saved. Try again when the network is back.")); void buzz.error(); return; }
      setError(errorText(cause));
      void buzz.error();
    } finally {
      setBusy(false);
    }
  };

  const items = [...(run?.items ?? [])].sort((a, b) => a.position - b.position);
  const missing = items.filter((item) => item.isRequired && item.passed == null).length;
  const locked = run ? run.status !== "in_progress" : true;
  return (
    <>
      <Stack.Screen options={{ title: run?.templateName ?? t("Liste", "Checklist") }} />
      <KeyboardSafe>
        <ScrollView contentContainerStyle={[{ padding: 16, gap: 12, paddingBottom: 40 }, layout.content]} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={false} onRefresh={() => void load()} />}>
          {error ? <Banner tone="bad"><Text style={{ color: COLORS.bad }}>{error}</Text></Banner> : null}
          {message ? <Banner tone="warn"><Text style={{ color: COLORS.ink }}>{message}</Text></Banner> : null}
          {!run && !error ? <Loading /> : null}
          {run && locked ? <Banner tone="good"><Text style={{ color: COLORS.ink, fontWeight: "700" }}>{t("Liste terminée.", "Checklist completed.")}</Text></Banner> : null}
          {items.map((item, index) => item.responseType === "record"
            ? <RecordItem key={item.id} item={item} index={index + 1} locked={locked} onAnswer={(body) => void answer(item, body)} />
            : <ItemCard key={item.id} item={item} index={index + 1} locked={locked} onAnswer={(body) => void answer(item, body)} />)}
          {run && !locked ? (
            <>
              <Text style={[styles.soft, { textAlign: "center" }]}>{missing ? t(`Encore ${missing} point(s) obligatoire(s).`, `${missing} required item(s) left.`) : t("Tous les points obligatoires sont faits.", "All required items are done.")}</Text>
              <Button big title={t("Terminer la liste", "Finish the checklist")} onPress={() => void finish()} loading={busy} disabled={missing > 0} />
            </>
          ) : null}
        </ScrollView>
      </KeyboardSafe>
    </>
  );
}

function ItemCard({ item, index, locked, onAnswer }: { item: Item; index: number; locked: boolean; onAnswer: (body: Record<string, unknown>) => void }) {
  const [value, setValue] = useState(item.responseType === "number" ? String(item.numberValue ?? "") : item.textValue ?? "");
  const [comment, setComment] = useState(item.comment ?? "");
  const { t } = useT();
  const answered = item.passed != null;
  const send = (passed: boolean) => {
    const base = { passed, comment: comment.trim() || null };
    if (item.responseType === "boolean") return onAnswer({ ...base, booleanValue: passed });
    if (item.responseType === "number") { const parsed = num(value); if (parsed === null) return; return onAnswer({ ...base, numberValue: parsed }); }
    if (!value.trim()) return;
    onAnswer({ ...base, textValue: value.trim() });
  };
  const choice = (passed: boolean) => {
    const selected = answered && item.passed === passed;
    const color = passed ? COLORS.brand : COLORS.bad;
    return (
      <Pressable disabled={locked} onPress={() => send(passed)} style={{ flex: 1, minHeight: 54, borderRadius: 14, borderWidth: 2, borderColor: selected ? color : COLORS.line, backgroundColor: selected ? (passed ? COLORS.goodBg : COLORS.badBg) : "#fff", alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 6 }}>
        <Ionicons name={passed ? "checkmark-circle" : "close-circle"} size={22} color={selected ? color : COLORS.muted} />
        <Text style={{ fontSize: 16, fontWeight: "800", color: selected ? color : COLORS.ink }}>{item.responseType === "boolean" ? (passed ? t("Oui", "Yes") : t("Non", "No")) : passed ? t("Conforme", "OK") : t("Problème", "Problem")}</Text>
      </Pressable>
    );
  };
  return (
    <Card style={{ gap: 10, borderColor: answered ? (item.passed ? COLORS.good : COLORS.bad) : COLORS.line }}>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
        <Text style={{ fontWeight: "800", color: COLORS.muted }}>{index}.</Text>
        <Text style={{ flex: 1, fontSize: 16, fontWeight: "700", color: COLORS.ink }}>{item.prompt}{item.isRequired ? " *" : ""}</Text>
        {answered ? <Pill tone={item.passed ? "good" : "bad"}>{item.passed ? "OK" : t("Problème", "Problem")}</Pill> : null}
      </View>
      {item.guidance ? <Text style={styles.soft}>{item.guidance}</Text> : null}
      {item.responseType !== "boolean" ? (
        <View style={{ flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: COLORS.line, borderRadius: 14, backgroundColor: "#fff", paddingHorizontal: 14 }}>
          <TextInput editable={!locked} value={value} onChangeText={setValue} keyboardType={item.responseType === "number" ? "decimal-pad" : "default"} placeholder={item.responseType === "number" ? "0" : t("Votre réponse", "Your answer")}
            style={{ flex: 1, minHeight: 52, fontSize: 18, color: COLORS.ink }} />
          {item.unit ? <Text style={styles.soft}>{item.unit}</Text> : null}
        </View>
      ) : null}
      <View style={{ flexDirection: "row", gap: 10 }}>{choice(true)}{choice(false)}</View>
      {answered && item.passed === false || comment ? (
        <TextInput editable={!locked} value={comment} onChangeText={setComment} onEndEditing={() => answered && send(Boolean(item.passed))} placeholder={t("Commentaire (qu’est-ce qui ne va pas ?)", "Comment (what is wrong?)")} multiline
          style={[styles.input, { minHeight: 70, textAlignVertical: "top", paddingTop: 10, fontSize: 15 }]} />
      ) : null}
    </Card>
  );
}

const RECORD_NAMES: Record<string, [string, string]> = {
  "daily-records": ["Comptage", "Head count"], mortality: ["Mortalité", "Mortality"], feed: ["Aliment", "Feed"], water: ["Eau", "Water"], eggs: ["Œufs", "Eggs"], weights: ["Poids", "Weights"], health: ["Santé", "Health"],
  vaccinations: ["Vaccination", "Vaccination"], treatments: ["Traitement", "Treatment"], sanitation: ["Assainissement", "Sanitation"], biosecurity: ["Biosécurité", "Biosecurity"], losses: ["Perte", "Loss"],
  movements: ["Mouvement", "Movement"], breeding: ["Reproduction", "Breeding"], farrowing: ["Mise bas", "Farrowing"], piglets: ["Porcelets", "Piglets"], quarantine: ["Quarantaine", "Quarantine"], veterinary: ["Vétérinaire", "Veterinary"],
  operations: ["Travaux", "Field work"], irrigation: ["Irrigation", "Irrigation"], fertilizer: ["Fertilisation", "Fertilizer"], pesticides: ["Traitement phyto", "Crop protection"], scouting: ["Observation", "Scouting"], weather: ["Météo", "Weather"], harvest: ["Récolte", "Harvest"],
};
const MODULE_NAMES = { poultry: ["Volailles", "Poultry"], pigs: ["Porcs", "Pigs"], agriculture: ["Agriculture", "Crops"] } as const;

/** A farm-record point: the value goes to the register; it ticks itself once recorded. */
function RecordItem({ item, index, locked, onAnswer }: { item: Item; index: number; locked: boolean; onAnswer: (body: Record<string, unknown>) => void }) {
  const router = useRouter();
  const { t, fr } = useT();
  const done = Boolean(item.textValue);
  const module = item.recordModule ?? "poultry";
  const resource = item.recordResource ?? "";
  const nativePoultry = module === "poultry" && ["mortality", "feed", "water", "eggs"].includes(resource);
  const nativeField = (module === "pigs" && ["daily-records", "mortality", "feed", "water", "weights", "health", "vaccinations", "treatments", "losses"].includes(resource))
    || (module === "agriculture" && ["operations", "irrigation", "fertilizer", "pesticides", "scouting", "weather", "harvest", "losses"].includes(resource));
  const open = () => nativePoultry
    ? router.push("/poultry")
    : nativeField
      ? router.push({ pathname: module === "pigs" ? "/pigs" : "/agriculture", params: { record: resource } })
      : router.push({ pathname: "/web", params: { path: `${module}?record=${resource}`, title: MODULE_NAMES[module][fr ? 0 : 1] } });
  return (
    <Card style={{ gap: 10, borderColor: done ? COLORS.good : COLORS.line }}>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
        <Text style={{ fontWeight: "800", color: COLORS.muted }}>{index}.</Text>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontSize: 16, fontWeight: "700", color: COLORS.ink }}>{item.prompt}{item.isRequired ? " *" : ""}</Text>
          <Text style={styles.soft}>{t("Registre", "Register")} {MODULE_NAMES[module][fr ? 0 : 1]} · {RECORD_NAMES[resource]?.[fr ? 0 : 1] ?? resource}</Text>
        </View>
        {done ? <Pill tone="good">OK</Pill> : null}
      </View>
      {item.guidance ? <Text style={styles.soft}>{item.guidance}</Text> : null}
      {done ? <Text style={{ color: COLORS.good, fontWeight: "700" }}>✓ {item.textValue}</Text> : !locked ? (
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Pressable onPress={open} style={{ flex: 1, minHeight: 50, borderRadius: 14, backgroundColor: COLORS.brand, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 6 }}>
            <Ionicons name="create-outline" size={20} color="#fff" />
            <Text style={{ color: "#fff", fontWeight: "800" }}>{t("Saisir", "Enter")}</Text>
          </Pressable>
          <Pressable onPress={() => onAnswer({ textValue: t("Rien à signaler", "Nothing to report"), passed: true, comment: null })} style={{ flex: 1, minHeight: 50, borderRadius: 14, borderWidth: 1.5, borderColor: COLORS.line, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontWeight: "800", color: COLORS.ink }}>{t("Rien à signaler", "Nothing to report")}</Text>
          </Pressable>
        </View>
      ) : null}
      {!done && !locked ? <Text style={styles.soft}>{t("Déjà saisi ailleurs ? Il se coche tout seul en revenant ici.", "Already entered elsewhere? It ticks itself when you come back here.")}</Text> : null}
    </Card>
  );
}
