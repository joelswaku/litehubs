/** Mes présences — clock in / out in one tap (kept offline), and my history. */
import { useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { Stack } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { OfflineError, useAuth } from "@/lib/auth";
import { useOutbox } from "@/lib/outbox";
import { COLORS } from "@/lib/config";
import { useLayout } from "@/lib/layout";
import { useMyAccount } from "@/lib/account";
import { useDeviceMode } from "@/lib/device-mode";
import { buzz, newId } from "@/lib/device";
import { errorText, hour, shortDay, today } from "@/lib/format";
import { Banner, Button, Card, styles } from "@/components/ui";
import { Empty, Loading, Pill, Section, Stat, type Tone } from "@/components/form";

const STATUS: Record<string, [string, Tone]> = { present: ["Présent", "good"], late: ["En retard", "warn"], absent: ["Absent", "bad"], leave: ["Congé", "info"] };

export default function AttendanceScreen() {
  const { api, org, can } = useAuth();
  const { add } = useOutbox();
  const { account, offline, error, reload } = useMyAccount();
  const layout = useLayout();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [local, setLocal] = useState<{ in?: string; out?: string }>({});

  const todayRow = account?.attendance.find((row) => row.workDate.slice(0, 10) === today());
  const clockedIn = local.in ?? todayRow?.clockInAt ?? null;
  const clockedOut = local.out ?? todayRow?.clockOutAt ?? null;
  const { mode } = useDeviceMode();
  const canClock = mode === "service" && can("attendance.clock_self") && Boolean(account);

  const clock = async (direction: "in" | "out") => {
    if (!account) return;
    const occurredAt = new Date().toISOString();
    const body = { employeeNumber: account.employee.employeeNumber, workDate: today(), occurredAt };
    const path = org(`attendance/clock-${direction}`);
    setBusy(true);
    setProblem(null);
    const sendKey = newId();
    try {
      await api("POST", path, body, { idempotencyKey: sendKey });
      setMessage(direction === "in" ? `Arrivée pointée à ${hour(occurredAt)}.` : `Départ pointé à ${hour(occurredAt)}. Bonne soirée !`);
      void buzz.ok();
      void reload();
    } catch (cause) {
      if (cause instanceof OfflineError) {
        await add({ id: sendKey, kind: "record", label: direction === "in" ? "Pointage arrivée" : "Pointage départ", path, body });
        setMessage(`Pas de réseau : pointage de ${hour(occurredAt)} gardé sur le téléphone, envoyé au retour du réseau.`);
        void buzz.ok();
      } else { setProblem(errorText(cause)); void buzz.error(); setBusy(false); return; }
    }
    setLocal((current) => ({ ...current, [direction]: occurredAt }));
    setBusy(false);
  };

  const month = (account?.attendance ?? []).filter((row) => row.workDate.slice(0, 7) === today().slice(0, 7));
  return (
    <>
      <Stack.Screen options={{ title: "Mes présences" }} />
      <ScrollView contentContainerStyle={[{ padding: 16, gap: 14, paddingBottom: insets.bottom + 40 }, layout.content]} refreshControl={<RefreshControl refreshing={false} onRefresh={() => void reload()} />}>
        {offline ? <Banner tone="warn"><Text style={{ color: COLORS.ink }}>Hors connexion : dernières données enregistrées.</Text></Banner> : null}
        {error ? <Banner tone="bad"><Text style={{ color: COLORS.bad }}>{error}</Text></Banner> : null}
        {!account && !error ? <Loading /> : null}
        {canClock ? (
          <Card style={{ gap: 12, alignItems: "stretch" }}>
            <Text style={{ fontSize: 15, color: COLORS.inkSoft, textAlign: "center" }}>{shortDay(today())}</Text>
            <View style={{ flexDirection: "row", justifyContent: "space-around" }}>
              <View style={{ alignItems: "center" }}><Text style={styles.soft}>Arrivée</Text><Text style={{ fontSize: 26, fontWeight: "800", color: COLORS.ink }}>{clockedIn ? hour(clockedIn) : "—"}</Text></View>
              <View style={{ alignItems: "center" }}><Text style={styles.soft}>Départ</Text><Text style={{ fontSize: 26, fontWeight: "800", color: COLORS.ink }}>{clockedOut ? hour(clockedOut) : "—"}</Text></View>
            </View>
            {message ? <Banner tone={message.startsWith("Pas") ? "warn" : "good"}><Text style={{ color: COLORS.ink, fontWeight: "700" }}>{message}</Text></Banner> : null}
            {problem ? <Banner tone="bad"><Text style={{ color: COLORS.bad }}>{problem}</Text></Banner> : null}
            {!clockedIn ? <Button big title="Pointer mon arrivée" icon={<Ionicons name="log-in-outline" size={24} color="#fff" />} onPress={() => void clock("in")} loading={busy} />
              : !clockedOut ? <Button big variant="danger" title="Pointer mon départ" icon={<Ionicons name="log-out-outline" size={24} color="#fff" />} onPress={() => void clock("out")} loading={busy} />
              : <Text style={{ textAlign: "center", fontWeight: "800", color: COLORS.good }}>Journée pointée ✓</Text>}
          </Card>
        ) : null}
        {account ? (
          <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap" }}>
            <Stat label="Jours ce mois" value={String(month.filter((row) => row.status === "present" || row.status === "late").length)} />
            <Stat label="Retards" value={String(month.filter((row) => row.status === "late").length)} tone="warn" />
            <Stat label="Heures" value={month.reduce((sum, row) => sum + Number(row.workedHours ?? 0), 0).toFixed(1)} />
          </View>
        ) : null}
        {account ? (
          <Section icon="time-outline" title="Historique">
            {account.attendance.length ? account.attendance.map((row) => {
              const [label, tone] = STATUS[row.status] ?? [row.status, "muted" as Tone];
              return (
                <View key={row.id} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: COLORS.line }}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={{ fontWeight: "800", color: COLORS.ink }}>{shortDay(row.workDate)}</Text>
                    <Text style={styles.soft}>{hour(row.clockInAt)} → {hour(row.clockOutAt)}{row.workedHours != null ? ` · ${Number(row.workedHours).toFixed(1)} h` : ""}</Text>
                  </View>
                  <Pill tone={tone}>{label}</Pill>
                </View>
              );
            }) : <Empty icon="time-outline" text="Aucune présence enregistrée." />}
          </Section>
        ) : null}
      </ScrollView>
    </>
  );
}
