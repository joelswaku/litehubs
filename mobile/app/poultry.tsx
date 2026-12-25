/**
 * Aviculture — the daily entry for a flock, made for the phone: big fields,
 * one screen, works without network (sent when the network is back).
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { Stack, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { ApiError, OfflineError, useAuth } from "@/lib/auth";
import { cached, useOutbox } from "@/lib/outbox";
import { keys } from "@/lib/prefetch";
import { COLORS } from "@/lib/config";
import { buzz, newId } from "@/lib/device";
import { Banner, Button, Card, styles } from "@/components/ui";
import { useLayout } from "@/lib/layout";
import { KeyboardSafe } from "@/lib/keyboard";
import { today, uuid } from "@/lib/format";
import { Chips, NumberField, Section } from "@/components/form";
import { dateLocale, tr, useT } from "@/lib/i18n";

type Flock = {
  id: string;
  code: string | null;
  name: string;
  birdType: string;
  productionType: string | null;
  status: string;
  houseName: string | null;
  siteName?: string | null;
  currentBirdCount: number | null;
};

const causes = (): Array<[string, string]> => [
  ["unknown", tr("Inconnue", "Unknown")], ["disease", tr("Maladie", "Disease")], ["heat_stress", tr("Chaleur", "Heat")], ["cold_stress", tr("Froid", "Cold")],
  ["injury", tr("Blessure", "Injury")], ["predation", tr("Prédateur", "Predator")], ["other", tr("Autre", "Other")],
];
const stages = (): Array<[string, string]> => [["starter", tr("Démarrage", "Starter")], ["grower", tr("Croissance", "Grower")], ["finisher", tr("Finition", "Finisher")], ["layer", tr("Ponte", "Layer")], ["other", tr("Autre", "Other")]];
const typeLabel = (flock: Flock) => ({ broiler: tr("Chair", "Broilers"), layer: tr("Pondeuses", "Layers"), breeder: tr("Reproducteurs", "Breeders") } as Record<string, string>)[flock.productionType ?? flock.birdType] ?? flock.birdType;
const laysEggs = (flock: Flock) => ["layer", "breeder"].includes(flock.productionType ?? flock.birdType);

export default function PoultryScreen() {
  const { api, org, orgSlug } = useAuth();
  const { add, online, pending } = useOutbox();
  const router = useRouter();
  const { t } = useT();
  const [flocks, setFlocks] = useState<Flock[] | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [flockId, setFlockId] = useState<string | null>(null);
  const [deaths, setDeaths] = useState("");
  const [cause, setCause] = useState("unknown");
  const [eggs, setEggs] = useState("");
  const [cracked, setCracked] = useState("");
  const [feedKg, setFeedKg] = useState("");
  const [feedName, setFeedName] = useState("");
  const [stage, setStage] = useState("other");
  const [water, setWater] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [copying, setCopying] = useState(false);
  const [lowFeed, setLowFeed] = useState<Array<{ itemName: string; warehouseName: string; days: number | null; status: string }>>([]);
  /** Yesterday's feed and water for this flock, to adjust instead of typing again. */
  const copyYesterday = async () => {
    if (!flockId) return;
    setCopying(true);
    try {
      const day = today(-1);
      const saved = await cached(keys.poultryDay(orgSlug ?? "", flockId, day), async () => {
        const [feedResult, waterResult] = await Promise.all([
          api<{ records: Array<{ quantityKg?: number | string; feedName?: string; feedStage?: string }> }>("GET", org(`poultry/feed?flockId=${flockId}&date=${day}`)),
          api<{ records: Array<{ volumeLiters?: number | string }> }>("GET", org(`poultry/water?flockId=${flockId}&date=${day}`)),
        ]);
        return { feed: feedResult.records, water: waterResult.records };
      });
      const feed = { records: saved.data.feed };
      const drink = { records: saved.data.water };
      const kg = feed.records.reduce((sum, row) => sum + Number(row.quantityKg ?? 0), 0);
      const liters = drink.records.reduce((sum, row) => sum + Number(row.volumeLiters ?? 0), 0);
      if (kg) { setFeedKg(String(kg)); if (feed.records[0]?.feedName) setFeedName(String(feed.records[0].feedName)); if (feed.records[0]?.feedStage) setStage(String(feed.records[0].feedStage)); }
      if (liters) setWater(String(liters));
      setDone(kg || liters ? t("Valeurs d’hier reprises : ajustez si besoin.", "Yesterday’s values copied: adjust if needed.") : t("Rien d’enregistré hier pour ce lot.", "Nothing recorded yesterday for this flock."));
    } catch (cause) {
      setError(cause instanceof OfflineError ? t("Pas de réseau, et les valeurs d’hier n’ont pas été téléchargées.", "No network, and yesterday’s values were not downloaded.") : cause instanceof Error ? cause.message : String(cause));
    } finally {
      setCopying(false);
    }
  };
  const layout = useLayout();

  const load = useCallback(async () => {
    try {
      const result = await cached(`poultry-flocks.${orgSlug}`, () => api<{ records: Flock[] }>("GET", org("poultry/flocks?status=active")));
      setFlocks(result.data.records);
      setSavedAt(result.offline ? result.savedAt : null);
      cached(`poultry-feed-autonomy.${orgSlug}`, () => api<{ autonomy: Array<{ itemName: string; warehouseName: string; days: number | null; status: string }> }>("GET", org("poultry/feed-autonomy")))
        .then((feed) => setLowFeed(feed.data.autonomy.filter((row) => row.status === "critical" || row.status === "low")))
        .catch(() => setLowFeed([]));
      setError(null);
    } catch (cause) {
      setError(cause instanceof OfflineError ? t("Pas de réseau et aucun lot enregistré sur ce téléphone. Ouvrez cet écran une fois avec le réseau.", "No network and no flock saved on this phone. Open this screen once with the network.")
        : cause instanceof ApiError && cause.status === 403 ? t("Votre rôle ne permet pas la saisie avicole.", "Your role does not allow poultry entries.") : cause instanceof Error ? cause.message : String(cause));
    }
  }, [api, org, orgSlug]);
  useEffect(() => { void load(); }, [load]);

  const flock = useMemo(() => flocks?.find((item) => item.id === flockId) ?? null, [flocks, flockId]);
  const reset = () => { setDeaths(""); setCause("unknown"); setEggs(""); setCracked(""); setFeedKg(""); setWater(""); setNotes(""); };
  const num = (value: string) => Number(value.replace(",", ".")) || 0;
  const nothing = !num(deaths) && !num(eggs) && !num(feedKg) && !num(water);

  const save = async () => {
    if (!flock) return;
    setBusy(true);
    setDone(null);
    const date = today();
    const note = notes.trim() || null;
    const items: Array<{ label: string; path: string; body: Record<string, unknown> }> = [];
    if (num(deaths)) items.push({ label: `${t("Mortalité", "Mortality")} ${flock.name}: ${num(deaths)}`, path: org("poultry/mortality"), body: { flockId: flock.id, mortalityDate: date, deathCount: Math.round(num(deaths)), causeCategory: cause, notes: note, offlineSyncKey: uuid() } });
    if (num(eggs) && laysEggs(flock)) items.push({ label: `${t("Œufs", "Eggs")} ${flock.name}: ${num(eggs)}`, path: org("poultry/eggs"), body: { flockId: flock.id, recordDate: date, totalEggs: Math.round(num(eggs)), crackedEggs: Math.round(num(cracked)), notes: note, offlineSyncKey: uuid() } });
    if (num(feedKg)) items.push({ label: `${t("Aliment", "Feed")} ${flock.name}: ${num(feedKg)} kg`, path: org("poultry/feed"), body: { flockId: flock.id, feedDate: date, feedName: feedName.trim() || t("Aliment", "Feed"), feedStage: stage, quantityKg: num(feedKg), notes: note, offlineSyncKey: uuid() } });
    if (num(water)) items.push({ label: `${t("Eau", "Water")} ${flock.name}: ${num(water)} L`, path: org("poultry/water"), body: { flockId: flock.id, waterDate: date, volumeLiters: num(water), notes: note } });
    let sent = 0;
    let queued = 0;
    const problems: string[] = [];
    for (const item of items) {
      // One key per entry, reused if it has to be sent again later.
      const sendKey = String(item.body.offlineSyncKey ?? newId());
      try {
        await api("POST", item.path, item.body, { idempotencyKey: sendKey });
        sent += 1;
      } catch (cause) {
        if (cause instanceof OfflineError) { problems.push(`${item.label} — ${t("Pas de réseau, non enregistré.", "No network, not saved.")}`); }
        else problems.push(`${item.label} — ${cause instanceof Error ? cause.message : String(cause)}`);
      }
    }
    setBusy(false);
    if (problems.length) { void buzz.error(); setError(problems.join("\n")); }
    else { setError(null); void buzz.ok(); }
    if (sent || queued) {
      setDone(t("Enregistré ✓", "Saved ✓"));
      reset();
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: flock ? flock.name : t("Aviculture", "Poultry"), headerLeft: flock ? () => (
        <Pressable onPress={() => { setFlockId(null); setDone(null); }} style={{ paddingRight: 12 }}><Ionicons name="arrow-back" size={24} color={COLORS.brand} /></Pressable>
      ) : undefined }} />
      <KeyboardSafe>
      <ScrollView contentContainerStyle={[{ padding: 16, gap: 14, paddingBottom: 48 }, layout.content]} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={false} onRefresh={() => void load()} />}>
        {!online || savedAt ? <Banner tone="warn"><Text style={{ color: COLORS.ink }}><Text style={{ fontWeight: "800" }}>{t("Pas de réseau. ", "No network. ")}</Text>{t("Rien ne peut être enregistré pour l’instant : attendez le retour du réseau.", "Nothing can be saved right now: wait for the network to come back.")}</Text></Banner> : null}
        {error ? <Banner tone="bad"><Text style={{ color: COLORS.bad }}>{error}</Text></Banner> : null}
        {done ? <Banner tone="good"><Text style={{ color: COLORS.ink, fontWeight: "700" }}>{done}</Text></Banner> : null}

        {!flock ? (
          <>
            {lowFeed.map((row) => (
              <Banner key={`${row.itemName}-${row.warehouseName}`} tone={row.status === "critical" ? "bad" : "warn"}>
                <Text style={{ color: COLORS.ink, fontWeight: "700" }}>{t(`Plus que ${row.days ?? "?"} jour(s) de ${row.itemName}`, `Only ${row.days ?? "?"} day(s) of ${row.itemName} left`)}</Text>
                <Text style={{ color: COLORS.inkSoft }}>{row.warehouseName} · {t("prévenez le responsable du stock.", "tell the stock manager.")}</Text>
              </Banner>
            ))}
            <Text style={styles.h2}>{t("Choisissez le lot", "Choose the flock")}</Text>
            {flocks && !flocks.length ? <Text style={styles.soft}>{t("Aucun lot actif.", "No active flock.")}</Text> : null}
            {(flocks ?? []).map((item) => (
              <Pressable key={item.id} onPress={() => { setFlockId(item.id); setStage(laysEggs(item) ? "layer" : "other"); }} style={({ pressed }) => [{ backgroundColor: COLORS.card, borderRadius: 18, borderWidth: 1, borderColor: COLORS.line, padding: 16, flexDirection: "row", alignItems: "center", gap: 14, opacity: pressed ? 0.85 : 1 }]}>
                <View style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: COLORS.goodBg, alignItems: "center", justifyContent: "center" }}><Ionicons name="egg-outline" size={26} color={COLORS.brand} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 18, fontWeight: "800", color: COLORS.ink }}>{item.name}</Text>
                  <Text style={styles.soft}>{[item.houseName, typeLabel(item)].filter(Boolean).join(" · ")}</Text>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={{ fontSize: 20, fontWeight: "900", color: COLORS.brand }}>{item.currentBirdCount ?? "—"}</Text>
                  <Text style={[styles.soft, { fontSize: 12 }]}>{t("oiseaux", "birds")}</Text>
                </View>
              </Pressable>
            ))}
            <Button title={t("Tout l’aviculture (site complet)", "All poultry (full website)")} variant="ghost" onPress={() => router.push({ pathname: "/web", params: { path: "poultry", title: t("Aviculture", "Poultry") } })} />
          </>
        ) : (
          <>
            <Text style={styles.soft}>{t("Saisie du", "Entry for")} {new Date().toLocaleDateString(dateLocale(), { weekday: "long", day: "numeric", month: "long" })} · {flock.currentBirdCount ?? "—"} {t("oiseaux", "birds")}</Text>
            <Button title={copying ? "…" : t("↺ Reprendre l’aliment et l’eau d’hier", "↺ Copy yesterday’s feed and water")} variant="secondary" onPress={() => void copyYesterday()} />
            <Section icon="skull-outline" title={t("Mortalité", "Mortality")}>
              <NumberField label={t("Oiseaux morts", "Dead birds")} value={deaths} onChange={setDeaths} big />
              {num(deaths) ? <Chips options={causes()} value={cause} onChange={setCause} /> : null}
            </Section>
            {laysEggs(flock) ? (
              <Section icon="egg-outline" title={t("Œufs", "Eggs")}>
                <NumberField label={t("Œufs ramassés", "Eggs collected")} value={eggs} onChange={setEggs} big />
                {num(eggs) ? <NumberField label={t("Dont cassés", "Of which cracked")} value={cracked} onChange={setCracked} /> : null}
              </Section>
            ) : null}
            <Section icon="nutrition-outline" title={t("Aliment", "Feed")}>
              <NumberField label={t("Quantité donnée", "Quantity given")} value={feedKg} onChange={setFeedKg} unit="kg" />
              {num(feedKg) ? (
                <>
                  <TextInput value={feedName} onChangeText={setFeedName} placeholder={t("Nom de l’aliment (facultatif)", "Feed name (optional)")} style={styles.input} />
                  <Chips options={stages()} value={stage} onChange={setStage} />
                </>
              ) : null}
            </Section>
            <Section icon="water-outline" title={t("Eau", "Water")}>
              <NumberField label={t("Eau consommée", "Water used")} value={water} onChange={setWater} unit="L" />
            </Section>
            <TextInput value={notes} onChangeText={setNotes} placeholder={t("Remarque (facultatif)", "Note (optional)")} multiline style={[styles.input, { minHeight: 80, textAlignVertical: "top", paddingTop: 12 }]} />
            <Button title={t("Enregistrer", "Save")} big onPress={() => void save()} loading={busy} disabled={nothing} icon={<Ionicons name="checkmark-circle" size={22} color="#fff" />} />
          </>
        )}
      </ScrollView>
      </KeyboardSafe>
    </>
  );
}
