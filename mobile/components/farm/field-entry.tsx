/**
 * Saisie terrain (porcs, champs) — one screen for the phone: choose the place
 * (pen or field), the kind of record, fill big fields, save. Without network
 * the entry is kept on the phone with its own key and sent once, later.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { ApiError, OfflineError, useAuth } from "@/lib/auth";
import { cached, useOutbox } from "@/lib/outbox";
import { COLORS } from "@/lib/config";
import { buzz } from "@/lib/device";
import { useLayout } from "@/lib/layout";
import { KeyboardSafe } from "@/lib/keyboard";
import { today, uuid } from "@/lib/format";
import { Banner, Button, styles } from "@/components/ui";
import { Chips, Empty, NumberField, Section, TextField } from "@/components/form";

export type Place = Record<string, unknown> & { id: string };
export type FieldSpec = {
  key: string;
  label: string;
  kind: "int" | "dec" | "text" | "choice" | "planting";
  required?: boolean;
  options?: Array<[string, string]>;
  initial?: string;
  unit?: string;
  hint?: string;
};
export type RecordType = {
  resource: string;
  title: string;
  icon: string;
  /** Permission resource, e.g. "daily_records" for pigs.daily_records.create. */
  permission: string;
  dateKey: string;
  fields: FieldSpec[];
  /** Ids added to the body from the chosen place. */
  link: (place: Place) => Record<string, unknown>;
};
export type FieldModule = {
  module: "pigs" | "agriculture";
  title: string;
  placeWord: string;
  placesPath: string;
  placeIcon: string;
  placeTitle: (place: Place) => string;
  placeSubtitle: (place: Place) => string;
  /** Extra list kept offline (plantings for harvest). */
  plantingsPath?: string;
  types: RecordType[];
};

const str = (value: unknown) => (value == null ? "" : String(value));
const number = (value: string) => Number(value.replace(",", "."));

export function FieldEntryScreen({ config }: { config: FieldModule }) {
  const { api, org, orgSlug, can } = useAuth();
  const { add, online, pending } = useOutbox();
  const layout = useLayout();
  const params = useLocalSearchParams<{ record?: string }>();
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [plantings, setPlantings] = useState<Place[]>([]);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [placeId, setPlaceId] = useState<string | null>(null);
  const [typeKey, setTypeKey] = useState<string | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const types = useMemo(() => config.types.filter((type) => can(`${config.module}.${type.permission}.create`)), [config, can]);
  const load = useCallback(async () => {
    try {
      const result = await cached(`${config.module}-places.${orgSlug}`, () => api<{ records: Place[] }>("GET", org(config.placesPath)));
      setPlaces(result.data.records);
      setOffline(result.offline);
      setError(null);
      if (config.plantingsPath)
        cached(`${config.module}-plantings.${orgSlug}`, () => api<{ records: Place[] }>("GET", org(config.plantingsPath!)))
          .then((list) => setPlantings(list.data.records)).catch(() => null);
    } catch (cause) {
      setError(cause instanceof OfflineError ? "Pas de réseau, et la liste n’a pas encore été téléchargée sur ce téléphone."
        : cause instanceof ApiError && cause.status === 403 ? "Votre rôle ne permet pas cette saisie." : cause instanceof Error ? cause.message : String(cause));
    }
  }, [api, org, orgSlug, config]);
  useEffect(() => { void load(); }, [load]);
  // Opened from a checklist point: go straight to that kind of record.
  useEffect(() => { if (params.record && types.some((type) => type.resource === params.record)) setTypeKey(params.record); }, [params.record, types]);

  const place = places?.find((entry) => entry.id === placeId) ?? null;
  const type = types.find((entry) => entry.resource === typeKey) ?? null;
  const choose = (next: RecordType) => {
    setTypeKey(next.resource);
    setValues(Object.fromEntries(next.fields.filter((field) => field.initial !== undefined).map((field) => [field.key, field.initial!])));
    setDone(null);
    setError(null);
  };
  const placePlantings = plantings.filter((entry) => !place || str(entry.fieldId) === place.id);
  const missing = type ? type.fields.filter((field) => field.required && !str(values[field.key]).trim()) : [];

  const save = async () => {
    if (!type || !place) return;
    const body: Record<string, unknown> = { ...type.link(place), [type.dateKey]: today(), offlineSyncKey: uuid() };
    for (const field of type.fields) {
      const raw = str(values[field.key]).trim();
      if (!raw) continue;
      if (field.kind === "int") body[field.key] = Math.round(number(raw));
      else if (field.kind === "dec") body[field.key] = number(raw);
      else body[field.key] = raw;
    }
    const bad = type.fields.find((field) => (field.kind === "int" || field.kind === "dec") && body[field.key] !== undefined && !Number.isFinite(body[field.key] as number));
    if (bad) { setError(`« ${bad.label} » doit être un nombre.`); return; }
    const label = `${type.title} — ${config.placeTitle(place)}`;
    const path = org(`${config.module}/${type.resource}`);
    setBusy(true);
    try {
      await api("POST", path, body, { idempotencyKey: String(body.offlineSyncKey) });
      void buzz.ok();
      setDone(`${type.title} enregistré ✓`);
      setValues({});
      setTypeKey(null);
    } catch (cause) {
      if (cause instanceof OfflineError) {
        await add({ id: String(body.offlineSyncKey), kind: "record", label, path, body });
        void buzz.ok();
        setDone("Gardé sur le téléphone — envoyé au retour du réseau.");
        setValues({});
        setTypeKey(null);
      } else {
        void buzz.error();
        setError(cause instanceof Error ? cause.message : String(cause));
      }
    } finally {
      setBusy(false);
    }
  };

  const back = type ? () => setTypeKey(null) : place ? () => { setPlaceId(null); setDone(null); } : null;
  return (
    <>
      <Stack.Screen options={{ title: type ? type.title : place ? config.placeTitle(place) : config.title, headerLeft: back ? () => (
        <Pressable onPress={back} style={{ paddingRight: 12 }}><Ionicons name="arrow-back" size={24} color={COLORS.brand} /></Pressable>
      ) : undefined }} />
      <KeyboardSafe>
        <ScrollView contentContainerStyle={[{ padding: 16, gap: 14, paddingBottom: 48 }, layout.content]} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={false} onRefresh={() => void load()} />}>
          {!online || offline ? <Banner tone="warn"><Text style={{ color: COLORS.ink }}><Text style={{ fontWeight: "800" }}>Hors connexion. </Text>La saisie est gardée sur le téléphone{pending.length ? ` (${pending.length} en attente)` : ""}.</Text></Banner> : null}
          {error ? <Banner tone="bad"><Text style={{ color: COLORS.bad }}>{error}</Text></Banner> : null}
          {done ? <Banner tone="good"><Text style={{ color: COLORS.ink, fontWeight: "700" }}>{done}</Text></Banner> : null}

          {!place ? (
            <>
              <Text style={styles.h2}>Choisissez {config.placeWord}</Text>
              {places && !places.length ? <Empty icon={config.placeIcon} text={`Aucun(e) ${config.placeWord} pour l’instant.`} /> : null}
              {(places ?? []).map((entry) => (
                <Pressable key={entry.id} onPress={() => { setPlaceId(entry.id); setDone(null); }} style={({ pressed }) => [{ backgroundColor: COLORS.card, borderRadius: 18, borderWidth: 1, borderColor: COLORS.line, padding: 16, flexDirection: "row", alignItems: "center", gap: 14, opacity: pressed ? 0.85 : 1 }]}>
                  <View style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: COLORS.goodBg, alignItems: "center", justifyContent: "center" }}><Ionicons name={config.placeIcon as never} size={26} color={COLORS.brand} /></View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 18, fontWeight: "800", color: COLORS.ink }}>{config.placeTitle(entry)}</Text>
                    <Text style={styles.soft}>{config.placeSubtitle(entry)}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={22} color={COLORS.muted} />
                </Pressable>
              ))}
            </>
          ) : !type ? (
            <>
              <Text style={styles.h2}>Que voulez-vous noter ?</Text>
              {!types.length ? <Text style={styles.soft}>Votre rôle ne permet aucune saisie ici.</Text> : null}
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                {types.map((entry) => (
                  <Pressable key={entry.resource} onPress={() => choose(entry)} style={({ pressed }) => [{ width: layout.columns > 2 ? "31.5%" : "48%", minHeight: 96, backgroundColor: COLORS.card, borderRadius: 18, borderWidth: 1, borderColor: COLORS.line, padding: 14, gap: 8, justifyContent: "center", opacity: pressed ? 0.85 : 1 }]}>
                    <Ionicons name={entry.icon as never} size={28} color={COLORS.brand} />
                    <Text style={{ fontSize: 16, fontWeight: "800", color: COLORS.ink }}>{entry.title}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : (
            <Section icon={type.icon} title={`${type.title} · aujourd’hui`}>
              {type.fields.map((field) => {
                const value = str(values[field.key]);
                const set = (next: string) => setValues((current) => ({ ...current, [field.key]: next }));
                const label = `${field.label}${field.required ? " *" : ""}`;
                if (field.kind === "choice") return (
                  <View key={field.key} style={{ gap: 6 }}>
                    <Text style={{ fontSize: 15, fontWeight: "700", color: COLORS.ink }}>{label}</Text>
                    <Chips options={field.options ?? []} value={value} onChange={set} />
                  </View>
                );
                if (field.kind === "planting") return (
                  <View key={field.key} style={{ gap: 6 }}>
                    <Text style={{ fontSize: 15, fontWeight: "700", color: COLORS.ink }}>{label}</Text>
                    {placePlantings.length ? <Chips options={placePlantings.map((entry) => [entry.id, [str(entry.cropName), str(entry.plotName)].filter(Boolean).join(" · ") || str(entry.code)])} value={value} onChange={set} />
                      : <Text style={styles.soft}>Aucune culture en place sur ce champ.</Text>}
                  </View>
                );
                if (field.kind === "text") return <TextField key={field.key} label={label} value={value} onChange={set} multiline={field.key === "notes" || field.key === "description"} />;
                return <NumberField key={field.key} label={label} value={value} onChange={set} unit={field.unit} hint={field.hint} big={field.required} />;
              })}
              <Button big title="Enregistrer" onPress={() => void save()} loading={busy} disabled={missing.length > 0} />
              {missing.length ? <Text style={styles.soft}>À remplir : {missing.map((field) => field.label).join(", ")}</Text> : null}
            </Section>
          )}
        </ScrollView>
      </KeyboardSafe>
    </>
  );
}
