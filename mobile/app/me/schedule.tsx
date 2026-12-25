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
import { useT } from "@/lib/i18n";

const DAYS = ["", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
const DAYS_EN = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const hm = (value?: string | null) => (value ? value.slice(0, 5) : "—");

export default function ScheduleScreen() {
  const { account, offline, error, reload } = useMyAccount();
  const layout = useLayout();
  const insets = useSafeAreaInsets();
  const { t, fr } = useT();
  const schedule = account?.schedule;
  const isoToday = ((new Date().getDay() + 6) % 7) + 1;
  const week = schedule?.weeklySchedule?.length ? [...schedule.weeklySchedule].sort((a, b) => a.day - b.day)
    : [1, 2, 3, 4, 5].map((day) => ({ day, enabled: true, startsAt: schedule?.startsAt, endsAt: schedule?.endsAt, breakMinutes: 0 }));
  const upcoming = (schedule?.exceptions ?? []).filter((entry) => entry.workDate >= today() && entry.workDate <= addDays(today(), 30)).sort((a, b) => a.workDate.localeCompare(b.workDate));
  return (
    <>
      <Stack.Screen options={{ title: t("Mon planning", "My schedule") }} />
      <ScrollView contentContainerStyle={[{ padding: 16, gap: 14, paddingBottom: insets.bottom + 40 }, layout.content]} refreshControl={<RefreshControl refreshing={false} onRefresh={() => void reload()} />}>
        {offline ? <Banner tone="warn"><Text style={{ color: COLORS.ink }}>{t("Hors connexion : dernier planning enregistré.", "Offline: last saved schedule.")}</Text></Banner> : null}
        {error ? <Banner tone="bad"><Text style={{ color: COLORS.bad }}>{error}</Text></Banner> : null}
        {!account && !error ? <Loading /> : null}
        {account && !schedule ? <Empty icon="calendar-outline" text={t("Aucun horaire ne vous est attribué pour l’instant.", "No schedule assigned to you yet.")} /> : null}
        {schedule ? (
          <>
            <Card style={{ gap: 4 }}>
              <Text style={{ fontSize: 20, fontWeight: "800", color: COLORS.ink }}>{schedule.name}</Text>
              <Text style={styles.soft}>{schedule.siteName} · {t("depuis le", "since")} {shortDay(schedule.effectiveFrom)}{schedule.effectiveTo ? ` ${t("jusqu’au", "until")} ${shortDay(schedule.effectiveTo)}` : ""}</Text>
            </Card>
            <Section icon="calendar-outline" title={t("Ma semaine", "My week")}>
              {week.map((day) => (
                <View key={day.day} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 10, paddingHorizontal: 10, borderRadius: 12, backgroundColor: day.day === isoToday ? COLORS.goodBg : "transparent" }}>
                  <Text style={{ flex: 1, fontSize: 16, fontWeight: day.day === isoToday ? "800" : "600", color: COLORS.ink }}>{(fr ? DAYS : DAYS_EN)[day.day]}{day.day === isoToday ? ` · ${t("aujourd’hui", "today")}` : ""}</Text>
                  {day.enabled ? <Text style={{ fontSize: 17, fontWeight: "800", color: COLORS.ink }}>{hm(day.startsAt)} – {hm(day.endsAt)}</Text> : <Pill tone="muted">{t("Repos", "Day off")}</Pill>}
                </View>
              ))}
            </Section>
            <Section icon="alert-circle-outline" title={t("Changements à venir", "Upcoming changes")}>
              {upcoming.length ? upcoming.map((entry) => (
                <View key={entry.id} style={{ gap: 2, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: COLORS.line }}>
                  <View style={{ flexDirection: "row", alignItems: "center" }}>
                    <Text style={{ flex: 1, fontWeight: "800", color: COLORS.ink }}>{shortDay(entry.workDate)}</Text>
                    {entry.isWorking ? <Text style={{ fontWeight: "800", color: COLORS.ink }}>{hm(entry.startsAt)} – {hm(entry.endsAt)}</Text> : <Pill tone="muted">{t("Repos", "Day off")}</Pill>}
                  </View>
                  {entry.note ? <Text style={styles.soft}>{entry.note}</Text> : null}
                </View>
              )) : <Text style={styles.soft}>{t("Aucun changement dans les 30 prochains jours.", "No changes in the next 30 days.")}</Text>}
            </Section>
          </>
        ) : null}
      </ScrollView>
    </>
  );
}
