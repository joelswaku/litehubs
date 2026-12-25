/** Ma performance — my score and what to work on. */
import { useCallback, useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { Stack, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { OfflineError, useAuth } from "@/lib/auth";
import { cached } from "@/lib/outbox";
import { COLORS } from "@/lib/config";
import { useLayout } from "@/lib/layout";
import { errorText, shortDay } from "@/lib/format";
import { Banner, Card, styles } from "@/components/ui";
import { Empty, Loading, Pill, Section, Stat, type Tone } from "@/components/form";
import { useT } from "@/lib/i18n";

type Score = { score: number | null; level: string; provisional: boolean; issues: string[]; attendance: { scheduledDays: number; presentDays: number; lateDays: number }; dailyReports: { expected: number; submitted: number }; tasks: { assigned: number; completed: number } };
type Review = { id: string; periodStart: string; periodEnd: string; reviewType: string; overallRating?: number | null; strengths?: string | null; areasToImprove?: string | null; status: string; goalCount: number; achievedGoalCount: number };
type Data = { period: { from: string; to: string }; employees: Score[]; reviews: Review[] };
const LEVEL: Record<string, [string, string, Tone]> = { excellent: ["Excellent", "Excellent", "good"], good: ["Bon", "Good", "good"], medium: ["Moyen", "Average", "info"], needs_improvement: ["À améliorer", "Needs improvement", "warn"], critical: ["Critique", "Critical", "bad"], not_enough_data: ["Données à compléter", "Not enough data", "muted"] };
const ISSUE: Record<string, [string, string]> = {
  missing_attendance: ["Certaines journées prévues n’ont pas de présence enregistrée.", "Some scheduled days have no attendance recorded."],
  absent_days: ["Des absences influencent le score.", "Absences affect the score."],
  late_arrivals: ["Des retards influencent la ponctualité.", "Late arrivals affect punctuality."],
  missing_daily_reports: ["Des rapports du jour manquent.", "Some daily reports are missing."],
  overdue_tasks: ["Une ou plusieurs tâches sont en retard.", "One or more tasks are overdue."],
  disciplinary_actions: ["Une décision disciplinaire influence cette période.", "A disciplinary decision affects this period."],
  flagged_reports: ["Un rapport du jour demande un suivi.", "A daily report needs follow-up."],
};

export default function PerformanceScreen() {
  const { api, org, orgSlug } = useAuth();
  const layout = useLayout();
  const insets = useSafeAreaInsets();
  const { t, fr } = useT();
  const [data, setData] = useState<Data | null>(null);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const result = await cached(`my-performance.${orgSlug}`, () => api<Data>("GET", org("my-performance")));
      setData(result.data);
      setOffline(result.offline);
      setError(null);
    } catch (cause) {
      setError(cause instanceof OfflineError ? t("Pas de réseau.", "No network.") : errorText(cause));
    }
  }, [api, org, orgSlug]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  const score = data?.employees[0] ?? null;
  const [labelFr, labelEn, tone] = score ? LEVEL[score.level] ?? [score.level, score.level, "muted" as Tone] : ["", "", "muted" as Tone];
  const label = fr ? labelFr : labelEn;
  return (
    <>
      <Stack.Screen options={{ title: t("Ma performance", "My performance") }} />
      <ScrollView contentContainerStyle={[{ padding: 16, gap: 14, paddingBottom: insets.bottom + 40 }, layout.content]} refreshControl={<RefreshControl refreshing={false} onRefresh={() => void load()} />}>
        {offline ? <Banner tone="warn"><Text style={{ color: COLORS.ink }}>{t("Hors connexion : derniers chiffres enregistrés.", "Offline: last saved figures.")}</Text></Banner> : null}
        {error ? <Banner tone="bad"><Text style={{ color: COLORS.bad }}>{error}</Text></Banner> : null}
        {!data && !error ? <Loading /> : null}
        {data && !score ? <Empty icon="trending-up-outline" text={t("Votre score apparaîtra dès que vos présences, rapports ou tâches seront enregistrés.", "Your score will appear once your attendance, reports or tasks are recorded.")} /> : null}
        {data && score ? (
          <>
            <Card style={{ alignItems: "center", gap: 8, paddingVertical: 24 }}>
              <Text style={styles.soft}>{t("Du", "From")} {shortDay(data.period.from)} {t("au", "to")} {shortDay(data.period.to)}</Text>
              <Text style={{ fontSize: 56, fontWeight: "800", color: COLORS.brand }}>{score.score === null ? "—" : `${Math.round(score.score)}%`}</Text>
              <View style={{ flexDirection: "row", gap: 8 }}><Pill tone={tone}>{label}</Pill>{score.provisional ? <Pill tone="muted">{t("Provisoire", "Provisional")}</Pill> : null}</View>
            </Card>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
              <Stat label={t("Présence", "Attendance")} value={`${score.attendance.presentDays + score.attendance.lateDays}/${score.attendance.scheduledDays}`} />
              <Stat label={t("Retards", "Late arrivals")} value={String(score.attendance.lateDays)} tone={score.attendance.lateDays ? "warn" : undefined} />
              <Stat label={t("Rapports du jour", "Daily reports")} value={`${score.dailyReports.submitted}/${score.dailyReports.expected}`} />
              <Stat label={t("Tâches terminées", "Tasks completed")} value={`${score.tasks.completed}/${score.tasks.assigned}`} />
            </View>
            <Section icon="flag-outline" title={t("À surveiller", "To watch")}>
              {score.issues.length ? score.issues.map((issue) => (
                <View key={issue} style={{ flexDirection: "row", gap: 10 }}><Ionicons name="alert-circle" size={20} color={COLORS.warn} /><Text style={[styles.body, { flex: 1 }]}>{ISSUE[issue]?.[fr ? 0 : 1] ?? issue}</Text></View>
              )) : <Text style={styles.soft}>{t("Rien à signaler. Continuez comme ça !", "Nothing to report. Keep it up!")}</Text>}
            </Section>
          </>
        ) : null}
        {data?.reviews.length ? (
          <Section icon="ribbon-outline" title={t("Mes évaluations", "My reviews")}>
            {data.reviews.map((review) => (
              <View key={review.id} style={{ gap: 4, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: COLORS.line }}>
                <Text style={{ fontWeight: "800", color: COLORS.ink }}>{shortDay(review.periodStart)} – {shortDay(review.periodEnd)}{review.overallRating ? ` · ${review.overallRating}/5` : ""}</Text>
                {review.strengths ? <Text style={styles.body}><Text style={{ fontWeight: "700" }}>{t("Points forts : ", "Strengths: ")}</Text>{review.strengths}</Text> : null}
                {review.areasToImprove ? <Text style={styles.body}><Text style={{ fontWeight: "700" }}>{t("À améliorer : ", "To improve: ")}</Text>{review.areasToImprove}</Text> : null}
                {review.goalCount ? <Text style={styles.soft}>{review.achievedGoalCount}/{review.goalCount} {t("objectifs atteints", "goals achieved")}</Text> : null}
              </View>
            ))}
          </Section>
        ) : null}
      </ScrollView>
    </>
  );
}
