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
import { dateLocale, useT } from "@/lib/i18n";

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
const RUN: Record<string, [string, string, Tone]> = { open: ["En route", "On the road", "info"], returned: ["Rentré", "Returned", "good"], rejected: ["Refusé", "Rejected", "bad"], cancelled: ["Annulé", "Cancelled", "muted"] };

export default function FleetScreen() {
  const { api, org, orgSlug } = useAuth();
  const { pending } = useOutbox();
  const layout = useLayout();
  const { t, fr } = useT();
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
      setError(cause instanceof OfflineError ? t("Pas de réseau.", "No network.") : errorText(cause));
    }
  }, [api, org, orgSlug]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  if (mode) {
    const run = data?.runs.find((item) => item.id === mode.profile.openRunId) ?? null;
    return <SheetForm kind={mode.kind} profile={mode.profile} run={run} onClose={(done) => { setMode(null); if (done) { setMessage(done); void load(); } }} />;
  }

  return (
    <>
      <Stack.Screen options={{ title: t("Mon véhicule / engin", "My vehicle / machine"), headerLeft: undefined }} />
      <ScrollView contentContainerStyle={[{ padding: 16, gap: 14, paddingBottom: 40 }, layout.content]} refreshControl={<RefreshControl refreshing={false} onRefresh={() => void load()} />}>
        {offline ? <Banner tone="warn"><Text style={{ color: COLORS.ink }}>{t("Hors connexion : dernières données enregistrées. Le réseau est nécessaire pour un départ ou un retour.", "Offline: last saved data. A network connection is needed for a departure or a return.")}</Text></Banner> : null}
        {error ? <Banner tone="bad"><Text style={{ color: COLORS.bad }}>{error}</Text></Banner> : null}
        {message ? <Banner tone="good"><Text style={{ color: COLORS.ink, fontWeight: "700" }}>{message}</Text></Banner> : null}
        {!data && !error ? <Loading /> : null}
        {data && !data.profiles.length ? <Empty icon="car-outline" text={t("Aucun véhicule ou engin ne vous est confié. Votre responsable flotte doit vous l’attribuer.", "No vehicle or machine is assigned to you. Your fleet manager must assign one.")} /> : null}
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
                  <Text style={styles.soft}>{[profile.assetNumber, profile.siteName, unit && profile.currentMeterReading != null ? `${Number(profile.currentMeterReading).toLocaleString(dateLocale())} ${unit}` : null].filter(Boolean).join(" · ")}</Text>
                </View>
                {open ? <Pill tone="info">{t("En route", "On the road")}</Pill> : <Pill tone="good">{t("Disponible", "Available")}</Pill>}
              </View>
              {profile.openAlertCount ? <Banner tone="warn"><Text style={{ color: COLORS.ink }}>{t(`${profile.openAlertCount} alerte(s) ouverte(s) sur cet engin.`, `${profile.openAlertCount} open alert(s) on this machine.`)}</Text></Banner> : null}
              {waitingStart || waitingReturn ? (
                <Banner tone="warn"><Text style={{ color: COLORS.ink, fontWeight: "700" }}>⏳ {waitingStart ? t("Départ enregistré sur le téléphone : il partira au retour du réseau.", "Departure saved on the phone: it will be sent when the network is back.") : t("Retour enregistré sur le téléphone : il partira au retour du réseau.", "Return saved on the phone: it will be sent when the network is back.")}</Text></Banner>
              ) : open ? (
                <>
                  <Text style={styles.body}>{t("Parti", "Left")} {open.dispatchedAt ? `${t("à", "at")} ${hour(open.dispatchedAt)}` : ""} · {open.purpose}{open.destination ? ` → ${open.destination}` : ""}</Text>
                  <Button big title={t("Enregistrer le retour", "Record the return")} icon={<Ionicons name="return-down-back" size={22} color="#fff" />} onPress={() => { setMessage(null); setMode({ kind: "return", profile }); }} />
                </>
              ) : (
                <Button big title={t("Départ : fiche du jour", "Departure: today’s sheet")} icon={<Ionicons name="play" size={22} color="#fff" />} onPress={() => { setMessage(null); setMode({ kind: "start", profile }); }} />
              )}
            </Card>
          );
        })}
        {data?.runs.length ? (
          <Section icon="time-outline" title={t("Dernières sorties", "Recent trips")}>
            {data.runs.slice(0, 15).map((run) => {
              const [labelFr, labelEn, tone] = RUN[run.status] ?? [run.status, run.status, "muted" as Tone];
              const label = fr ? labelFr : labelEn;
              return (
                <View key={run.id} style={{ gap: 4, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: COLORS.line }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Text style={{ flex: 1, fontWeight: "800", color: COLORS.ink }}>{run.assetName}</Text>
                    <Pill tone={tone}>{label}</Pill>
                  </View>
                  <Text style={styles.soft}>{shortDay(run.runDate ?? run.dispatchedAt)} · {run.purpose}{run.operatorName ? ` · ${run.operatorName}` : ""}</Text>
                  {run.startMeter != null ? <Text style={styles.soft}>{t("Compteur", "Meter")} {run.startMeter}{run.endMeter != null ? ` → ${run.endMeter}` : ""}</Text> : null}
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
  const { t } = useT();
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
        onClose(t("Départ enregistré. Bonne route !", "Departure saved. Safe trip!"));
      } else if (run) {
        await api("PATCH", org(`my-fleet/runs/${run.id}/return`), returnBody, { idempotencyKey: sendKey1 });
        void buzz.ok();
        onClose(t("Retour enregistré. Merci !", "Return saved. Thank you!"));
      }
    } catch (cause) {
      if (cause instanceof OfflineError) { setError(t("Pas de réseau : rien n’a été enregistré. Réessayez quand le réseau revient.", "No network: nothing was saved. Try again when the network is back.")); void buzz.error(); return; }
      void buzz.error();
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: kind === "start" ? t("Départ", "Departure") : t("Retour", "Return"), headerLeft: () => <Pressable onPress={() => onClose()} style={{ paddingRight: 12 }}><Ionicons name="close" size={26} color={COLORS.brand} /></Pressable> }} />
      <KeyboardSafe>
        <ScrollView contentContainerStyle={[{ padding: 16, gap: 14, paddingBottom: 40 }, layout.content]} keyboardShouldPersistTaps="handled">
          <Text style={styles.h1}>{profile.assetName}</Text>
          {kind === "start" ? (
            <Section icon="navigate-outline" title={t("La sortie", "The trip")}>
              <TextField label={t("Pour quoi faire ? *", "Purpose *")} value={purpose} onChange={setPurpose} placeholder={t("ex. livraison d’aliment au site B", "e.g. feed delivery to site B")} />
              <TextField label={t("Destination", "Destination")} value={destination} onChange={setDestination} />
            </Section>
          ) : run ? <Text style={styles.soft}>{t("Sortie : ", "Trip: ")}{run.purpose}{run.startMeter != null ? ` · ${t("compteur au départ", "start meter")} ${run.startMeter}` : ""}</Text> : null}

          {checks.length ? (
            <Section icon="shield-checkmark-outline" title={kind === "start" ? t("Contrôle avant départ", "Pre-trip check") : t("Contrôle au retour", "Return check")}>
              {checks.map((check) => {
                const answer = answers[check.itemCode];
                const pick = (result: Answer) => setAnswers((current) => ({ ...current, [check.itemCode]: { result, notes: current[check.itemCode]?.notes ?? "" } }));
                return (
                  <View key={check.itemCode} style={{ gap: 8, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: COLORS.line }}>
                    <Text style={{ fontSize: 16, fontWeight: "700", color: COLORS.ink }}>{check.itemLabel}{check.isRequired ? " *" : ""}</Text>
                    {check.guidance ? <Text style={styles.soft}>{check.guidance}</Text> : null}
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      {([["pass", "OK", COLORS.brand, COLORS.goodBg], ["fail", t("Problème", "Problem"), COLORS.bad, COLORS.badBg], ["not_applicable", "N/A", COLORS.inkSoft, "#f3f4f6"]] as const).map(([value, label, color, bg]) => (
                        <Pressable key={value} onPress={() => pick(value)} style={{ flex: value === "not_applicable" ? 0.6 : 1, minHeight: 48, borderRadius: 12, borderWidth: 2, alignItems: "center", justifyContent: "center", borderColor: answer?.result === value ? color : COLORS.line, backgroundColor: answer?.result === value ? bg : "#fff" }}>
                          <Text style={{ fontWeight: "800", color: answer?.result === value ? color : COLORS.ink }}>{label}</Text>
                        </Pressable>
                      ))}
                    </View>
                    {answer?.result === "fail" ? <TextField value={answer.notes} onChange={(text) => setAnswers((current) => ({ ...current, [check.itemCode]: { ...current[check.itemCode], notes: text } }))} placeholder={t("Qu’est-ce qui ne va pas ?", "What is wrong?")} /> : null}
                  </View>
                );
              })}
              {failures ? <Banner tone="warn"><Text style={{ color: COLORS.ink }}>{t(`${failures} problème(s) : votre responsable flotte sera prévenu.`, `${failures} problem(s): your fleet manager will be notified.`)}</Text></Banner> : null}
            </Section>
          ) : null}

          <Section icon="speedometer-outline" title={t("Compteur et carburant", "Meter and fuel")}>
            {unit ? <NumberField label={`${kind === "start" ? t("Compteur au départ", "Start meter") : t("Compteur au retour", "End meter")}${meterNeeded ? " *" : ""}`} value={meter} onChange={setMeter} unit={unit}
              hint={profile.currentMeterReading != null ? `${t("Dernier relevé : ", "Last reading: ")}${profile.currentMeterReading} ${unit}` : undefined} /> : null}
            <NumberField label={kind === "start" ? t("Carburant dans le réservoir", "Fuel in the tank") : t("Carburant restant", "Fuel left")} value={fuel} onChange={setFuel} unit="L" />
            {kind === "return" ? (
              <>
                <NumberField label={t("Carburant ajouté pendant la sortie", "Fuel added during the trip")} value={fuelAdded} onChange={setFuelAdded} unit="L" />
                {num(fuelAdded) ? (
                  <>
                    <NumberField label={t("Montant payé", "Amount paid")} value={fuelAmount} onChange={setFuelAmount} unit={currency} />
                    <Chips options={[["USD", "USD"], ["CDF", "CDF"], ["EUR", "EUR"]]} value={currency} onChange={setCurrency} />
                  </>
                ) : null}
                <TextField label={t("Remarques", "Notes")} value={notes} onChange={setNotes} multiline />
              </>
            ) : null}
          </Section>

          {kind === "start" && profile.requiresGateCheck ? (
            <Section icon="lock-open-outline" title={t("Contrôle à la barrière *", "Gate check *")}>
              {gates.length ? <Chips options={gates.map((entry) => [entry.memberId, entry.memberName])} value={gate} onChange={setGate} /> : <Text style={styles.soft}>{t("Aucun contrôleur de barrière n’est désigné : demandez à votre responsable.", "No gate checker is assigned: ask your manager.")}</Text>}
            </Section>
          ) : null}

          {error ? <Banner tone="bad"><Text style={{ color: COLORS.bad }}>{error}</Text></Banner> : null}
          {!ready ? <Text style={[styles.soft, { textAlign: "center" }]}>{t("Remplissez les champs marqués d’une *.", "Fill in the fields marked with *.")}</Text> : null}
          <Button big title={kind === "start" ? t("Valider le départ", "Confirm departure") : t("Valider le retour", "Confirm return")} onPress={() => void submit()} loading={busy} disabled={!ready} />
        </ScrollView>
      </KeyboardSafe>
    </>
  );
}
