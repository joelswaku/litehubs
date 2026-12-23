/** Mon planning — my week, and the days that change. */
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { Stack } from "expo-router";
import { COLORS } from "@/lib/config";
import { useLayout } from "@/lib/layout";
import { useMyAccount } from "@/lib/account";
import { addDays, shortDay, today } from "@/lib/format";
import { Banner, Card, styles } from "@/components/ui";
import { Empty, Loading, Pill, Section } from "@/components/form";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const DAYS = ["", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
const t = (value?: string | null) => (value ? value.slice(0, 5) : "—");

export default function ScheduleScreen() {
  const { account, offline, error, reload } = useMyAccount();
  const layout = useLayout();
  const insets = useSafeAreaInsets();
  const schedule = account?.schedule;
  const isoToday = ((new Date().getDay() + 6) % 7) + 1;
  const week = schedule?.weeklySchedule?.length ? [...schedule.weeklySchedule].sort((a, b) => a.day - b.day)
    : [1, 2, 3, 4, 5].map((day) => ({ day, enabled: true, startsAt: schedule?.startsAt, endsAt: schedule?.endsAt, breakMinutes: 0 }));
  const upcoming = (schedule?.exceptions ?? []).filter((entry) => entry.workDate >= today() && entry.workDate <= addDays(today(), 30)).sort((a, b) => a.workDate.localeCompare(b.workDate));
  return (
    <>
      <Stack.Screen options={{ title: "Mon planning" }} />
      <ScrollView contentContainerStyle={[{ padding: 16, gap: 14, paddingBottom: insets.bottom + 40 }, layout.content]} refreshControl={<RefreshControl refreshing={false} onRefresh={() => void reload()} />}>
        {offline ? <Banner tone="warn"><Text style={{ color: COLORS.ink }}>Hors connexion : dernier planning enregistré.</Text></Banner> : null}
        {error ? <Banner tone="bad"><Text style={{ color: COLORS.bad }}>{error}</Text></Banner> : null}
        {!account && !error ? <Loading /> : null}
        {account && !schedule ? <Empty icon="calendar-outline" text="Aucun horaire ne vous est attribué pour l’instant." /> : null}
        {schedule ? (
          <>
            <Card style={{ gap: 4 }}>
              <Text style={{ fontSize: 20, fontWeight: "800", color: COLORS.ink }}>{schedule.name}</Text>
              <Text style={styles.soft}>{schedule.siteName} · depuis le {shortDay(schedule.effectiveFrom)}{schedule.effectiveTo ? ` jusqu’au ${shortDay(schedule.effectiveTo)}` : ""}</Text>
            </Card>
            <Section icon="calendar-outline" title="Ma semaine">
              {week.map((day) => (
                <View key={day.day} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 10, paddingHorizontal: 10, borderRadius: 12, backgroundColor: day.day === isoToday ? COLORS.goodBg : "transparent" }}>
                  <Text style={{ flex: 1, fontSize: 16, fontWeight: day.day === isoToday ? "800" : "600", color: COLORS.ink }}>{DAYS[day.day]}{day.day === isoToday ? " · aujourd’hui" : ""}</Text>
                  {day.enabled ? <Text style={{ fontSize: 17, fontWeight: "800", color: COLORS.ink }}>{t(day.startsAt)} – {t(day.endsAt)}</Text> : <Pill tone="muted">Repos</Pill>}
                </View>
              ))}
            </Section>
            <Section icon="alert-circle-outline" title="Changements à venir">
              {upcoming.length ? upcoming.map((entry) => (
                <View key={entry.id} style={{ gap: 2, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: COLORS.line }}>
                  <View style={{ flexDirection: "row", alignItems: "center" }}>
                    <Text style={{ flex: 1, fontWeight: "800", color: COLORS.ink }}>{shortDay(entry.workDate)}</Text>
                    {entry.isWorking ? <Text style={{ fontWeight: "800", color: COLORS.ink }}>{t(entry.startsAt)} – {t(entry.endsAt)}</Text> : <Pill tone="muted">Repos</Pill>}
                  </View>
                  {entry.note ? <Text style={styles.soft}>{entry.note}</Text> : null}
                </View>
              )) : <Text style={styles.soft}>Aucun changement dans les 30 prochains jours.</Text>}
            </Section>
          </>
        ) : null}
      </ScrollView>
    </>
  );
}
