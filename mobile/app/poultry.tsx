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
import { COLORS } from "@/lib/config";
import { buzz, newId } from "@/lib/device";
import { Banner, Button, Card, styles } from "@/components/ui";
import { useLayout } from "@/lib/layout";
import { KeyboardSafe } from "@/lib/keyboard";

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

const today = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const uuid = () => {
  const hex = newId().padEnd(32, "0").slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
};
const CAUSES: Array<[string, string]> = [
  ["unknown", "Inconnue"], ["disease", "Maladie"], ["heat_stress", "Chaleur"], ["cold_stress", "Froid"],
  ["injury", "Blessure"], ["predation", "Prédateur"], ["other", "Autre"],
];
const STAGES: Array<[string, string]> = [["starter", "Démarrage"], ["grower", "Croissance"], ["finisher", "Finition"], ["layer", "Ponte"], ["other", "Autre"]];
const typeLabel = (flock: Flock) => ({ broiler: "Chair", layer: "Pondeuses", breeder: "Reproducteurs" } as Record<string, string>)[flock.productionType ?? flock.birdType] ?? flock.birdType;
const laysEggs = (flock: Flock) => ["layer", "breeder"].includes(flock.productionType ?? flock.birdType);

function NumberField({ label, value, onChange, unit, big }: { label: string; value: string; onChange: (value: string) => void; unit?: string; big?: boolean }) {
  const number = Number(value.replace(",", ".")) || 0;
  const step = (delta: number) => onChange(String(Math.max(0, number + delta)));
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontSize: 15, fontWeight: "700", color: COLORS.ink }}>{label}</Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {big ? <Pressable onPress={() => step(-1)} style={stepper}><Ionicons name="remove" size={24} color={COLORS.ink} /></Pressable> : null}
        <View style={{ flex: 1, flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: COLORS.line, borderRadius: 14, backgroundColor: "#fff", paddingHorizontal: 14 }}>
          <TextInput value={value} onChangeText={(text) => onChange(text.replace(/[^0-9.,]/g, ""))} keyboardType="decimal-pad" placeholder="0" style={{ flex: 1, minHeight: 54, fontSize: 22, fontWeight: "800", color: COLORS.ink, textAlign: big ? "center" : "left" }} />
          {unit ? <Text style={{ fontSize: 16, color: COLORS.inkSoft, fontWeight: "600" }}>{unit}</Text> : null}
        </View>
        {big ? <Pressable onPress={() => step(1)} style={stepper}><Ionicons name="add" size={24} color={COLORS.ink} /></Pressable> : null}
      </View>
    </View>
  );
}
const stepper = { width: 54, height: 54, borderRadius: 14, borderWidth: 1, borderColor: COLORS.line, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" } as const;

function Chips({ options, value, onChange }: { options: Array<[string, string]>; value: string; onChange: (value: string) => void }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {options.map(([key, label]) => (
        <Pressable key={key} onPress={() => onChange(key)} style={{ paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999, borderWidth: 1.5, borderColor: value === key ? COLORS.brand : COLORS.line, backgroundColor: value === key ? COLORS.goodBg : "#fff" }}>
          <Text style={{ fontWeight: value === key ? "800" : "600", color: COLORS.ink }}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function Section({ icon, title, children }: { icon: string; title: string; children: React.ReactNode }) {
  return (
    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: COLORS.goodBg, alignItems: "center", justifyContent: "center" }}>
          <Ionicons name={icon as never} size={20} color={COLORS.brand} />
        </View>
        <Text style={{ fontSize: 18, fontWeight: "800", color: COLORS.ink }}>{title}</Text>
      </View>
      {children}
    </Card>
  );
}

export default function PoultryScreen() {
  const { api, org, orgSlug } = useAuth();
  const { add, online, pending } = useOutbox();
  const router = useRouter();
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
  const layout = useLayout();

  const load = useCallback(async () => {
    try {
      const result = await cached(`poultry-flocks.${orgSlug}`, () => api<{ records: Flock[] }>("GET", org("poultry/flocks?status=active")));
      setFlocks(result.data.records);
      setSavedAt(result.offline ? result.savedAt : null);
      setError(null);
    } catch (cause) {
      setError(cause instanceof OfflineError ? "Pas de réseau et aucun lot enregistré sur ce téléphone. Ouvrez cet écran une fois avec le réseau."
        : cause instanceof ApiError && cause.status === 403 ? "Votre rôle ne permet pas la saisie avicole." : cause instanceof Error ? cause.message : String(cause));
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
    if (num(deaths)) items.push({ label: `Mortalité ${flock.name}: ${num(deaths)}`, path: org("poultry/mortality"), body: { flockId: flock.id, mortalityDate: date, deathCount: Math.round(num(deaths)), causeCategory: cause, notes: note, offlineSyncKey: uuid() } });
    if (num(eggs) && laysEggs(flock)) items.push({ label: `Œufs ${flock.name}: ${num(eggs)}`, path: org("poultry/eggs"), body: { flockId: flock.id, recordDate: date, totalEggs: Math.round(num(eggs)), crackedEggs: Math.round(num(cracked)), notes: note, offlineSyncKey: uuid() } });
    if (num(feedKg)) items.push({ label: `Aliment ${flock.name}: ${num(feedKg)} kg`, path: org("poultry/feed"), body: { flockId: flock.id, feedDate: date, feedName: feedName.trim() || "Aliment", feedStage: stage, quantityKg: num(feedKg), notes: note, offlineSyncKey: uuid() } });
    if (num(water)) items.push({ label: `Eau ${flock.name}: ${num(water)} L`, path: org("poultry/water"), body: { flockId: flock.id, waterDate: date, volumeLiters: num(water), notes: note } });
    let sent = 0;
    let queued = 0;
    const problems: string[] = [];
    for (const item of items) {
      try {
        await api("POST", item.path, item.body);
        sent += 1;
      } catch (cause) {
        if (cause instanceof OfflineError) { await add({ id: String(item.body.offlineSyncKey ?? newId()), kind: "record", label: item.label, path: item.path, body: item.body }); queued += 1; }
        else problems.push(`${item.label} — ${cause instanceof Error ? cause.message : String(cause)}`);
      }
    }
    setBusy(false);
    if (problems.length) { void buzz.error(); setError(problems.join("\n")); }
    else { setError(null); void buzz.ok(); }
    if (sent || queued) {
      setDone(queued ? `Gardé sur le téléphone (${queued}) — envoyé au retour du réseau.` : "Enregistré ✓");
      reset();
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: flock ? flock.name : "Aviculture", headerLeft: flock ? () => (
        <Pressable onPress={() => { setFlockId(null); setDone(null); }} style={{ paddingRight: 12 }}><Ionicons name="arrow-back" size={24} color={COLORS.brand} /></Pressable>
      ) : undefined }} />
      <KeyboardSafe>
      <ScrollView contentContainerStyle={[{ padding: 16, gap: 14, paddingBottom: 48 }, layout.content]} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={false} onRefresh={() => void load()} />}>
        {!online || savedAt ? <Banner tone="warn"><Text style={{ color: COLORS.ink }}><Text style={{ fontWeight: "800" }}>Hors connexion. </Text>La saisie est gardée sur le téléphone{pending.length ? ` (${pending.length} en attente)` : ""}.</Text></Banner> : null}
        {error ? <Banner tone="bad"><Text style={{ color: COLORS.bad }}>{error}</Text></Banner> : null}
        {done ? <Banner tone="good"><Text style={{ color: COLORS.ink, fontWeight: "700" }}>{done}</Text></Banner> : null}

        {!flock ? (
          <>
            <Text style={styles.h2}>Choisissez le lot</Text>
            {flocks && !flocks.length ? <Text style={styles.soft}>Aucun lot actif.</Text> : null}
            {(flocks ?? []).map((item) => (
              <Pressable key={item.id} onPress={() => { setFlockId(item.id); setStage(laysEggs(item) ? "layer" : "other"); }} style={({ pressed }) => [{ backgroundColor: COLORS.card, borderRadius: 18, borderWidth: 1, borderColor: COLORS.line, padding: 16, flexDirection: "row", alignItems: "center", gap: 14, opacity: pressed ? 0.85 : 1 }]}>
                <View style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: COLORS.goodBg, alignItems: "center", justifyContent: "center" }}><Ionicons name="egg-outline" size={26} color={COLORS.brand} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 18, fontWeight: "800", color: COLORS.ink }}>{item.name}</Text>
                  <Text style={styles.soft}>{[item.houseName, typeLabel(item)].filter(Boolean).join(" · ")}</Text>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={{ fontSize: 20, fontWeight: "900", color: COLORS.brand }}>{item.currentBirdCount ?? "—"}</Text>
                  <Text style={[styles.soft, { fontSize: 12 }]}>oiseaux</Text>
                </View>
              </Pressable>
            ))}
            <Button title="Tout l’aviculture (site complet)" variant="ghost" onPress={() => router.push({ pathname: "/web", params: { path: "poultry", title: "Aviculture" } })} />
          </>
        ) : (
          <>
            <Text style={styles.soft}>Saisie du {new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })} · {flock.currentBirdCount ?? "—"} oiseaux</Text>
            <Section icon="skull-outline" title="Mortalité">
              <NumberField label="Oiseaux morts" value={deaths} onChange={setDeaths} big />
              {num(deaths) ? <Chips options={CAUSES} value={cause} onChange={setCause} /> : null}
            </Section>
            {laysEggs(flock) ? (
              <Section icon="egg-outline" title="Œufs">
                <NumberField label="Œufs ramassés" value={eggs} onChange={setEggs} big />
                {num(eggs) ? <NumberField label="Dont cassés" value={cracked} onChange={setCracked} /> : null}
              </Section>
            ) : null}
            <Section icon="nutrition-outline" title="Aliment">
              <NumberField label="Quantité donnée" value={feedKg} onChange={setFeedKg} unit="kg" />
              {num(feedKg) ? (
                <>
                  <TextInput value={feedName} onChangeText={setFeedName} placeholder="Nom de l’aliment (facultatif)" style={styles.input} />
                  <Chips options={STAGES} value={stage} onChange={setStage} />
                </>
              ) : null}
            </Section>
            <Section icon="water-outline" title="Eau">
              <NumberField label="Eau consommée" value={water} onChange={setWater} unit="L" />
            </Section>
            <TextInput value={notes} onChangeText={setNotes} placeholder="Remarque (facultatif)" multiline style={[styles.input, { minHeight: 80, textAlignVertical: "top", paddingTop: 12 }]} />
            <Button title="Enregistrer" big onPress={() => void save()} loading={busy} disabled={nothing} icon={<Ionicons name="checkmark-circle" size={22} color="#fff" />} />
          </>
        )}
      </ScrollView>
      </KeyboardSafe>
    </>
  );
}
