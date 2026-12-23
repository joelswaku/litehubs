/** Mon véhicule / engin — departure sheet (checks, meter, fuel) and return sheet, in big steps. */
import { useCallback, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { Stack, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { OfflineError, useAuth } from "@/lib/auth";
import { cached, useOutbox } from "@/lib/outbox";
import { keys } from "@/lib/prefetch";
import { COLORS } from "@/lib/config";
import { useLayout } from "@/lib/layout";
import { KeyboardSafe } from "@/lib/keyboard";
import { buzz, newId } from "@/lib/device";
import { errorText, hour, num, shortDay, today } from "@/lib/format";
import { Banner, Button, Card, styles } from "@/components/ui";
import { Chips, Empty, Loading, NumberField, Pill, Section, TextField, type Tone } from "@/components/form";

type Check = { itemCode: string; itemLabel: string; guidance?: string | null; isRequired: boolean };
type Profile = {
  id: string; assetName: string; assetNumber?: string | null; siteName?: string | null; meterType: string; currentMeterReading?: string | number | null;
  requiresGateCheck?: boolean; dailyMeterRequired?: boolean; openRunId?: string | null; openAlertCount?: number;
  authorizations: Array<{ memberId: string; memberName: string; responsibility: string }>;
  preTripChecklist: Check[]; postTripChecklist: Check[];
};
type Run = { id: string; fleetProfileId: string; assetName: string; status: string; runDate?: string; purpose: string; destination?: string | null; startMeter?: string | number | null; endMeter?: string | number | null; dispatchedAt?: string; returnedAt?: string | null; operatorName?: string; preTripFailures?: number; postTripFailures?: number };
type Answer = "pass" | "fail" | "not_applicable";
const METER: Record<string, string> = { mileage_km: "km", engine_hours: "h", operating_hours: "h", cycles: "cycles" };
const RUN: Record<string, [string, Tone]> = { open: ["En route", "info"], returned: ["Rentré", "good"], rejected: ["Refusé", "bad"], cancelled: ["Annulé", "muted"] };

export default function FleetScreen() {
  const { api, org, orgSlug } = useAuth();
  const { pending } = useOutbox();
  const layout = useLayout();
  const [data, setData] = useState<{ profiles: Profile[]; runs: Run[] } | null>(null);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [mode, setMode] = useState<{ kind: "start" | "return"; profile: Profile } | null>(null);

  const load = useCallback(async () => {
    try {
      const result = await cached(keys.fleet(orgSlug ?? ""), () => api<{ fleet: { profiles: Profile[]; runs: Run[] } }>("GET", org("my-fleet")));
      setData(result.data.fleet);
      setOffline(result.offline);
      setError(null);
    } catch (cause) {
      setError(cause instanceof OfflineError ? "Pas de réseau." : errorText(cause));
    }
  }, [api, org, orgSlug]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  if (mode) {
    const run = data?.runs.find((item) => item.id === mode.profile.openRunId) ?? null;
    return <SheetForm kind={mode.kind} profile={mode.profile} run={run} onClose={(done) => { setMode(null); if (done) { setMessage(done); void load(); } }} />;
  }

  return (
    <>
      <Stack.Screen options={{ title: "Mon véhicule / engin", headerLeft: undefined }} />
      <ScrollView contentContainerStyle={[{ padding: 16, gap: 14, paddingBottom: 40 }, layout.content]} refreshControl={<RefreshControl refreshing={false} onRefresh={() => void load()} />}>
        {offline ? <Banner tone="warn"><Text style={{ color: COLORS.ink }}>Hors connexion : dernières données enregistrées. Le réseau est nécessaire pour un départ ou un retour.</Text></Banner> : null}
        {error ? <Banner tone="bad"><Text style={{ color: COLORS.bad }}>{error}</Text></Banner> : null}
        {message ? <Banner tone="good"><Text style={{ color: COLORS.ink, fontWeight: "700" }}>{message}</Text></Banner> : null}
        {!data && !error ? <Loading /> : null}
        {data && !data.profiles.length ? <Empty icon="car-outline" text="Aucun véhicule ou engin ne vous est confié. Votre responsable flotte doit vous l’attribuer." /> : null}
        {data?.profiles.map((profile) => {
          const open = profile.openRunId ? data.runs.find((run) => run.id === profile.openRunId) : null;
          // Sheets kept on the phone without network, not yet on the server.
          const waitingStart = pending.some((item) => item.path === org("my-fleet/runs/start") && item.body.profileId === profile.id);
          const waitingReturn = Boolean(open && pending.some((item) => item.path === org(`my-fleet/runs/${open.id}/return`)));
          const unit = METER[profile.meterType];
          return (
            <Card key={profile.id} style={{ gap: 12 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: COLORS.goodBg, alignItems: "center", justifyContent: "center" }}><Ionicons name="car-sport" size={28} color={COLORS.brand} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 19, fontWeight: "800", color: COLORS.ink }}>{profile.assetName}</Text>
                  <Text style={styles.soft}>{[profile.assetNumber, profile.siteName, unit && profile.currentMeterReading != null ? `${Number(profile.currentMeterReading).toLocaleString("fr-FR")} ${unit}` : null].filter(Boolean).join(" · ")}</Text>
                </View>
                {open ? <Pill tone="info">En route</Pill> : <Pill tone="good">Disponible</Pill>}
              </View>
              {profile.openAlertCount ? <Banner tone="warn"><Text style={{ color: COLORS.ink }}>{profile.openAlertCount} alerte(s) ouverte(s) sur cet engin.</Text></Banner> : null}
              {waitingStart || waitingReturn ? (
                <Banner tone="warn"><Text style={{ color: COLORS.ink, fontWeight: "700" }}>⏳ {waitingStart ? "Départ" : "Retour"} enregistré sur le téléphone : il partira au retour du réseau.</Text></Banner>
              ) : open ? (
                <>
                  <Text style={styles.body}>Parti {open.dispatchedAt ? `à ${hour(open.dispatchedAt)}` : ""} · {open.purpose}{open.destination ? ` → ${open.destination}` : ""}</Text>
                  <Button big title="Enregistrer le retour" icon={<Ionicons name="return-down-back" size={22} color="#fff" />} onPress={() => { setMessage(null); setMode({ kind: "return", profile }); }} />
                </>
              ) : (
                <Button big title="Départ : fiche du jour" icon={<Ionicons name="play" size={22} color="#fff" />} onPress={() => { setMessage(null); setMode({ kind: "start", profile }); }} />
              )}
            </Card>
          );
        })}
        {data?.runs.length ? (
          <Section icon="time-outline" title="Dernières sorties">
            {data.runs.slice(0, 15).map((run) => {
              const [label, tone] = RUN[run.status] ?? [run.status, "muted" as Tone];
              return (
                <View key={run.id} style={{ gap: 4, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: COLORS.line }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Text style={{ flex: 1, fontWeight: "800", color: COLORS.ink }}>{run.assetName}</Text>
                    <Pill tone={tone}>{label}</Pill>
                  </View>
                  <Text style={styles.soft}>{shortDay(run.runDate ?? run.dispatchedAt)} · {run.purpose}{run.operatorName ? ` · ${run.operatorName}` : ""}</Text>
                  {run.startMeter != null ? <Text style={styles.soft}>Compteur {run.startMeter}{run.endMeter != null ? ` → ${run.endMeter}` : ""}</Text> : null}
                </View>
              );
            })}
          </Section>
        ) : null}
      </ScrollView>
    </>
  );
}

function SheetForm({ kind, profile, run, onClose }: { kind: "start" | "return"; profile: Profile; run: Run | null; onClose: (done?: string) => void }) {
  const { api, org } = useAuth();
  const { add } = useOutbox();
  const layout = useLayout();
  const checks = kind === "start" ? profile.preTripChecklist : profile.postTripChecklist;
  const unit = METER[profile.meterType];
  const [answers, setAnswers] = useState<Record<string, { result: Answer; notes: string }>>({});
  const [purpose, setPurpose] = useState("");
  const [destination, setDestination] = useState("");
  const [meter, setMeter] = useState("");
  const [fuel, setFuel] = useState("");
  const [fuelAdded, setFuelAdded] = useState("");
  const [fuelAmount, setFuelAmount] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [notes, setNotes] = useState("");
  const gates = profile.authorizations.filter((entry) => entry.responsibility === "gate_verifier");
  const [gate, setGate] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const missing = checks.filter((check) => check.isRequired && !answers[check.itemCode]).length;
  const failures = Object.values(answers).filter((answer) => answer.result === "fail").length;
  const meterNeeded = Boolean(unit) && (kind === "return" || profile.dailyMeterRequired);
  const ready = !missing && (kind === "return" || purpose.trim().length >= 3) && (!meterNeeded || num(meter) !== null) && (kind === "return" || !profile.requiresGateCheck || gate);
  const responses = checks.filter((check) => answers[check.itemCode]).map((check) => ({ itemCode: check.itemCode, itemLabel: check.itemLabel, result: answers[check.itemCode].result, notes: answers[check.itemCode].notes.trim() || null }));

  const submit = async () => {
    setBusy(true);
    setError(null);
    const startBody = {
      profileId: profile.id, runDate: today(), purpose: purpose.trim(), destination: destination.trim() || null,
      startMeter: num(meter), openingFuelLitres: num(fuel), gateVerifierMemberId: gate || null, preTripResponses: responses,
    };
    const returnBody = {
      endMeter: num(meter), closingFuelLitres: num(fuel), fuelAddedLitres: num(fuelAdded) || null, fuelAmount: num(fuelAdded) ? num(fuelAmount) : null,
      fuelCurrencyCode: num(fuelAdded) && num(fuelAmount) ? currency : null, returnNotes: notes.trim() || null, postTripResponses: responses,
    };
    const sendKey0 = newId();
    const sendKey1 = newId();
    try {
      if (kind === "start") {
        await api("POST", org("my-fleet/runs/start"), startBody, { idempotencyKey: sendKey0 });
        void buzz.ok();
        onClose("Départ enregistré. Bonne route !");
      } else if (run) {
        await api("PATCH", org(`my-fleet/runs/${run.id}/return`), returnBody, { idempotencyKey: sendKey1 });
        void buzz.ok();
        onClose("Retour enregistré. Merci !");
      }
    } catch (cause) {
      if (cause instanceof OfflineError) {
        if (kind === "start") await add({ id: sendKey0, kind: "record", label: `Départ — ${profile.assetName}`, path: org("my-fleet/runs/start"), body: startBody });
        else if (run) await add({ id: sendKey1, kind: "update", method: "PATCH", label: `Retour — ${profile.assetName}`, path: org(`my-fleet/runs/${run.id}/return`), body: returnBody });
        void buzz.ok();
        onClose("Pas de réseau : la fiche est gardée sur le téléphone et partira toute seule.");
        return;
      }
      void buzz.error();
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: kind === "start" ? "Départ" : "Retour", headerLeft: () => <Pressable onPress={() => onClose()} style={{ paddingRight: 12 }}><Ionicons name="close" size={26} color={COLORS.brand} /></Pressable> }} />
      <KeyboardSafe>
        <ScrollView contentContainerStyle={[{ padding: 16, gap: 14, paddingBottom: 40 }, layout.content]} keyboardShouldPersistTaps="handled">
          <Text style={styles.h1}>{profile.assetName}</Text>
          {kind === "start" ? (
            <Section icon="navigate-outline" title="La sortie">
              <TextField label="Pour quoi faire ? *" value={purpose} onChange={setPurpose} placeholder="ex. livraison d’aliment au site B" />
              <TextField label="Destination" value={destination} onChange={setDestination} />
            </Section>
          ) : run ? <Text style={styles.soft}>Sortie : {run.purpose}{run.startMeter != null ? ` · compteur au départ ${run.startMeter}` : ""}</Text> : null}

          {checks.length ? (
            <Section icon="shield-checkmark-outline" title={kind === "start" ? "Contrôle avant départ" : "Contrôle au retour"}>
              {checks.map((check) => {
                const answer = answers[check.itemCode];
                const pick = (result: Answer) => setAnswers((current) => ({ ...current, [check.itemCode]: { result, notes: current[check.itemCode]?.notes ?? "" } }));
                return (
                  <View key={check.itemCode} style={{ gap: 8, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: COLORS.line }}>
                    <Text style={{ fontSize: 16, fontWeight: "700", color: COLORS.ink }}>{check.itemLabel}{check.isRequired ? " *" : ""}</Text>
                    {check.guidance ? <Text style={styles.soft}>{check.guidance}</Text> : null}
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      {([["pass", "OK", COLORS.brand, COLORS.goodBg], ["fail", "Problème", COLORS.bad, COLORS.badBg], ["not_applicable", "N/A", COLORS.inkSoft, "#f3f4f6"]] as const).map(([value, label, color, bg]) => (
                        <Pressable key={value} onPress={() => pick(value)} style={{ flex: value === "not_applicable" ? 0.6 : 1, minHeight: 48, borderRadius: 12, borderWidth: 2, alignItems: "center", justifyContent: "center", borderColor: answer?.result === value ? color : COLORS.line, backgroundColor: answer?.result === value ? bg : "#fff" }}>
                          <Text style={{ fontWeight: "800", color: answer?.result === value ? color : COLORS.ink }}>{label}</Text>
                        </Pressable>
                      ))}
                    </View>
                    {answer?.result === "fail" ? <TextField value={answer.notes} onChange={(text) => setAnswers((current) => ({ ...current, [check.itemCode]: { ...current[check.itemCode], notes: text } }))} placeholder="Qu’est-ce qui ne va pas ?" /> : null}
                  </View>
                );
              })}
              {failures ? <Banner tone="warn"><Text style={{ color: COLORS.ink }}>{failures} problème(s) : votre responsable flotte sera prévenu.</Text></Banner> : null}
            </Section>
          ) : null}

          <Section icon="speedometer-outline" title="Compteur et carburant">
            {unit ? <NumberField label={`Compteur ${kind === "start" ? "au départ" : "au retour"}${meterNeeded ? " *" : ""}`} value={meter} onChange={setMeter} unit={unit}
              hint={profile.currentMeterReading != null ? `Dernier relevé : ${profile.currentMeterReading} ${unit}` : undefined} /> : null}
            <NumberField label={kind === "start" ? "Carburant dans le réservoir" : "Carburant restant"} value={fuel} onChange={setFuel} unit="L" />
            {kind === "return" ? (
              <>
                <NumberField label="Carburant ajouté pendant la sortie" value={fuelAdded} onChange={setFuelAdded} unit="L" />
                {num(fuelAdded) ? (
                  <>
                    <NumberField label="Montant payé" value={fuelAmount} onChange={setFuelAmount} unit={currency} />
                    <Chips options={[["USD", "USD"], ["CDF", "CDF"], ["EUR", "EUR"]]} value={currency} onChange={setCurrency} />
                  </>
                ) : null}
                <TextField label="Remarques" value={notes} onChange={setNotes} multiline />
              </>
            ) : null}
          </Section>

          {kind === "start" && profile.requiresGateCheck ? (
            <Section icon="lock-open-outline" title="Contrôle à la barrière *">
              {gates.length ? <Chips options={gates.map((entry) => [entry.memberId, entry.memberName])} value={gate} onChange={setGate} /> : <Text style={styles.soft}>Aucun contrôleur de barrière n’est désigné : demandez à votre responsable.</Text>}
            </Section>
          ) : null}

          {error ? <Banner tone="bad"><Text style={{ color: COLORS.bad }}>{error}</Text></Banner> : null}
          {!ready ? <Text style={[styles.soft, { textAlign: "center" }]}>Remplissez les champs marqués d’une *.</Text> : null}
          <Button big title={kind === "start" ? "Valider le départ" : "Valider le retour"} onPress={() => void submit()} loading={busy} disabled={!ready} />
        </ScrollView>
      </KeyboardSafe>
    </>
  );
}
