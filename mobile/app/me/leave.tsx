/** Mes congés — balances, my requests, and a simple request form. */
import { useCallback, useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { Stack } from "expo-router";
import { OfflineError, useAuth } from "@/lib/auth";
import { COLORS } from "@/lib/config";
import { useLayout } from "@/lib/layout";
import { KeyboardSafe } from "@/lib/keyboard";
import { useMyAccount } from "@/lib/account";
import { buzz, newId } from "@/lib/device";
import { cached, useOutbox } from "@/lib/outbox";
import { keys } from "@/lib/prefetch";
import { addDays, daysBetween, errorText, shortDay, today } from "@/lib/format";
import { Banner, Button, Card, styles } from "@/components/ui";
import { Chips, DateField, Empty, Loading, NumberField, Pill, Section, TextField, type Tone } from "@/components/form";

type LeaveType = { id: string; name: string; isPaid: boolean; isActive: boolean };
const STATUS: Record<string, [string, Tone]> = { pending: ["En attente", "warn"], approved: ["Accepté", "good"], rejected: ["Refusé", "bad"], cancelled: ["Annulé", "muted"], taken: ["Pris", "info"] };

export default function LeaveScreen() {
  const { api, org, orgSlug, can } = useAuth();
  const { add, pending } = useOutbox();
  const { account, offline, error, reload } = useMyAccount();
  const layout = useLayout();
  const [types, setTypes] = useState<LeaveType[]>([]);
  const [employeeId, setEmployeeId] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [typeId, setTypeId] = useState("");
  const [start, setStart] = useState(addDays(today(), 7));
  const [end, setEnd] = useState(addDays(today(), 7));
  const [days, setDays] = useState("1");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const loadForm = useCallback(async () => {
    try {
      const result = await cached(keys.leaveForm(orgSlug ?? ""), async () => {
        const [typeResult, me] = await Promise.all([
          api<{ leaveTypes: LeaveType[] }>("GET", org("leave-types")),
          api<{ employee: { id: string } | null }>("GET", org("leave-me")),
        ]);
        return { leaveTypes: typeResult.leaveTypes, employee: me.employee };
      });
      const active = result.data.leaveTypes.filter((type) => type.isActive);
      setTypes(active);
      setTypeId((current) => current || active[0]?.id || "");
      setEmployeeId(result.data.employee?.id ?? null);
    } catch { /* offline: the form says the network is needed */ }
  }, [api, org, orgSlug]);
  useEffect(() => { void loadForm(); }, [loadForm]);
  useEffect(() => { if (end < start) setEnd(start); setDays(String(Math.max(1, daysBetween(start, end < start ? start : end)))); }, [start, end]);

  const send = async () => {
    if (!employeeId) return;
    setBusy("send");
    setProblem(null);
    const body = { employeeId, leaveTypeId: typeId, startsOn: start, endsOn: end, requestedDays: Number(days.replace(",", ".")), reason: reason.trim() || undefined };
    const sendKey1 = newId();
    try {
      await api("POST", org("leave-requests"), body, { idempotencyKey: sendKey1 });
      void buzz.ok();
      setMessage("Demande envoyée. Vous serez prévenu de la réponse.");
      setAsking(false);
      setReason("");
      void reload();
    } catch (cause) {
      if (cause instanceof OfflineError) {
        await add({ id: sendKey1, kind: "record", label: `Demande de congé du ${shortDay(start)}`, path: org("leave-requests"), body });
        void buzz.ok();
        setMessage("Pas de réseau : la demande est gardée sur le téléphone et partira toute seule.");
        setAsking(false);
        setReason("");
      } else {
        void buzz.error();
        setProblem(errorText(cause));
      }
    } finally {
      setBusy(null);
    }
  };
  const cancel = async (id: string) => {
    setBusy(id);
    const sendKey0 = newId();
    try {
      await api("POST", org(`leave-requests/${id}/cancel`), { notes: null }, { idempotencyKey: sendKey0 });
      void reload();
    } catch (cause) {
      if (cause instanceof OfflineError) {
        await add({ id: sendKey0, kind: "record", label: "Annulation d’un congé", path: org(`leave-requests/${id}/cancel`), body: { notes: null } });
        setMessage("Pas de réseau : l’annulation partira au retour du réseau.");
      } else setProblem(errorText(cause));
    } finally {
      setBusy(null);
    }
  };

  const canAsk = can("leave.create");
  return (
    <>
      <Stack.Screen options={{ title: "Mes congés" }} />
      <KeyboardSafe>
        <ScrollView contentContainerStyle={[{ padding: 16, gap: 14, paddingBottom: 40 }, layout.content]} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={false} onRefresh={() => { void reload(); void loadForm(); }} />}>
          {offline ? <Banner tone="warn"><Text style={{ color: COLORS.ink }}>Hors connexion : dernières données enregistrées.</Text></Banner> : null}
          {error ? <Banner tone="bad"><Text style={{ color: COLORS.bad }}>{error}</Text></Banner> : null}
          {message ? <Banner tone="good"><Text style={{ color: COLORS.ink, fontWeight: "700" }}>{message}</Text></Banner> : null}
          {problem ? <Banner tone="bad"><Text style={{ color: COLORS.bad }}>{problem}</Text></Banner> : null}
          {!account && !error ? <Loading /> : null}

          {account?.leave.balances.length ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
              {account.leave.balances.map((balance) => (
                <View key={balance.id} style={{ flex: 1, minWidth: 150, backgroundColor: COLORS.card, borderRadius: 16, borderWidth: 1, borderColor: COLORS.line, padding: 14, gap: 2 }}>
                  <Text style={{ fontSize: 28, fontWeight: "800", color: COLORS.brand }}>{balance.remainingDays}</Text>
                  <Text style={{ fontWeight: "700", color: COLORS.ink }}>jours · {balance.type}</Text>
                  <Text style={styles.soft}>{balance.takenDays} pris sur {balance.entitledDays + balance.carriedOverDays}</Text>
                </View>
              ))}
            </View>
          ) : null}

          {canAsk && account ? (asking ? (
            <Section icon="airplane-outline" title="Nouvelle demande">
              {!employeeId ? <Text style={styles.soft}>Ouvrez cette page une fois avec du réseau pour pouvoir faire une demande.</Text> : (
                <>
                  <Text style={{ fontSize: 15, fontWeight: "700", color: COLORS.ink }}>Type de congé</Text>
                  <Chips options={types.map((type) => [type.id, type.name])} value={typeId} onChange={setTypeId} />
                  <DateField label="Premier jour" value={start} onChange={setStart} />
                  <DateField label="Dernier jour" value={end} onChange={(value) => setEnd(value < start ? start : value)} />
                  <NumberField label="Nombre de jours de travail" value={days} onChange={setDays} hint="Retirez les jours de repos si besoin (0,5 pour une demi-journée)." />
                  <TextField label="Motif (facultatif)" value={reason} onChange={setReason} multiline />
                  <View style={{ flexDirection: "row", gap: 10 }}>
                    <Button style={{ flex: 1 }} title="Annuler" variant="secondary" onPress={() => setAsking(false)} />
                    <Button style={{ flex: 1 }} title="Envoyer" onPress={() => void send()} loading={busy === "send"} disabled={!typeId || !(Number(days.replace(",", ".")) >= 0.5)} />
                  </View>
                </>
              )}
            </Section>
          ) : <Button big title="Demander un congé" onPress={() => { setMessage(null); setAsking(true); }} />) : null}

          {account ? (
            <Section icon="list-outline" title="Mes demandes">
              {account.leave.requests.length ? account.leave.requests.map((request) => {
                const [label, tone] = STATUS[request.status] ?? [request.status, "muted" as Tone];
                return (
                  <Card key={request.id} style={{ gap: 6, padding: 12 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <Text style={{ flex: 1, fontWeight: "800", color: COLORS.ink }}>{request.type}</Text>
                      <Pill tone={tone}>{label}</Pill>
                    </View>
                    <Text style={styles.soft}>{shortDay(request.startsOn)} → {shortDay(request.endsOn)} · {request.requestedDays} jour(s){request.isPaid ? " · payé" : ""}</Text>
                    {request.status === "pending" && pending.some((item) => item.path === org(`leave-requests/${request.id}/cancel`)) ? <Text style={styles.soft}>⏳ Annulation en attente de réseau</Text>
                    : request.status === "pending" && canAsk ? (
                      <Pressable onPress={() => void cancel(request.id)} disabled={busy === request.id}><Text style={{ color: COLORS.bad, fontWeight: "700" }}>{busy === request.id ? "…" : "Annuler la demande"}</Text></Pressable>
                    ) : null}
                  </Card>
                );
              }) : <Empty icon="airplane-outline" text="Aucune demande de congé." />}
            </Section>
          ) : null}
        </ScrollView>
      </KeyboardSafe>
    </>
  );
}
