/** Mes fiches de paie — net pay first, details on tap. */
import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { Stack } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { COLORS } from "@/lib/config";
import { useLayout } from "@/lib/layout";
import { useMyAccount } from "@/lib/account";
import { money, shortDay } from "@/lib/format";
import { dateLocale, useT } from "@/lib/i18n";
import { Banner, Card, styles } from "@/components/ui";
import { Empty, Loading, Pill, type Tone } from "@/components/form";

const STATUS: Record<string, [string, string, Tone]> = { paid: ["Payée", "Paid", "good"], approved: ["Validée", "Approved", "info"], draft: ["Brouillon", "Draft", "muted"], issued: ["Émise", "Issued", "info"], cancelled: ["Annulée", "Cancelled", "muted"] };
const month = (value: string) => new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString(dateLocale(), { month: "long", year: "numeric" });

export default function PayslipsScreen() {
  const { account, offline, error, reload } = useMyAccount();
  const layout = useLayout();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState<string | null>(null);
  const { t, fr } = useT();
  return (
    <>
      <Stack.Screen options={{ title: t("Mes fiches de paie", "My payslips") }} />
      <ScrollView contentContainerStyle={[{ padding: 16, gap: 12, paddingBottom: insets.bottom + 40 }, layout.content]} refreshControl={<RefreshControl refreshing={false} onRefresh={() => void reload()} />}>
        {offline ? <Banner tone="warn"><Text style={{ color: COLORS.ink }}>{t("Hors connexion : dernières fiches enregistrées.", "Offline: last saved payslips.")}</Text></Banner> : null}
        {error ? <Banner tone="bad"><Text style={{ color: COLORS.bad }}>{error}</Text></Banner> : null}
        {!account && !error ? <Loading /> : null}
        {account && !account.payslips.length ? <Empty icon="document-text-outline" text={t("Aucune fiche de paie pour l’instant.", "No payslips yet.")} /> : null}
        {account?.payslips.map((slip) => {
          const [labelFr, labelEn, tone] = STATUS[slip.status] ?? [slip.status, slip.status, "muted" as Tone];
          const label = fr ? labelFr : labelEn;
          const expanded = open === slip.id;
          const group = (type: string) => slip.lines.filter((line) => line.type === type);
          return (
            <Pressable key={slip.id} onPress={() => setOpen(expanded ? null : slip.id)}>
              <Card style={{ gap: 10 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Text style={{ flex: 1, fontSize: 17, fontWeight: "800", color: COLORS.ink, textTransform: "capitalize" }}>{month(slip.periodEnd)}</Text>
                  <Pill tone={tone}>{label}</Pill>
                  <Ionicons name={expanded ? "chevron-up" : "chevron-down"} size={20} color={COLORS.muted} />
                </View>
                <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" }}>
                  <View><Text style={styles.soft}>{t("Net à payer", "Net pay")}</Text><Text style={{ fontSize: 26, fontWeight: "800", color: COLORS.brand }}>{money(slip.netPay, slip.currency)}</Text></View>
                  <Text style={styles.soft}>{t("Payé le", "Paid on")} {shortDay(slip.payDate)}</Text>
                </View>
                {expanded ? (
                  <View style={{ gap: 10, borderTopWidth: 1, borderTopColor: COLORS.line, paddingTop: 10 }}>
                    <Text style={styles.soft}>{slip.reference} · {t("du", "from")} {shortDay(slip.periodStart)} {t("au", "to")} {shortDay(slip.periodEnd)}{slip.paymentMethod ? ` · ${slip.paymentMethod}` : ""}</Text>
                    {([["earning", t("Gains", "Earnings")], ["deduction", t("Retenues", "Deductions")]] as const).map(([type, title]) => group(type).length ? (
                      <View key={type} style={{ gap: 4 }}>
                        <Text style={styles.h2}>{title}</Text>
                        {group(type).map((line) => (
                          <View key={line.id} style={{ flexDirection: "row", gap: 8 }}>
                            <Text style={{ flex: 1, color: COLORS.ink }}>{line.name}</Text>
                            <Text style={{ fontWeight: "700", color: type === "deduction" ? COLORS.bad : COLORS.ink }}>{type === "deduction" ? "−" : ""}{money(line.amount, slip.currency)}</Text>
                          </View>
                        ))}
                      </View>
                    ) : null)}
                    <View style={{ flexDirection: "row" }}><Text style={{ flex: 1, fontWeight: "700", color: COLORS.ink }}>{t("Brut", "Gross")}</Text><Text style={{ fontWeight: "700", color: COLORS.ink }}>{money(slip.grossPay, slip.currency)}</Text></View>
                    <View style={{ flexDirection: "row" }}><Text style={{ flex: 1, fontWeight: "700", color: COLORS.ink }}>{t("Total retenues", "Total deductions")}</Text><Text style={{ fontWeight: "700", color: COLORS.bad }}>−{money(slip.totalDeductions, slip.currency)}</Text></View>
                  </View>
                ) : null}
              </Card>
            </Pressable>
          );
        })}
      </ScrollView>
    </>
  );
}
