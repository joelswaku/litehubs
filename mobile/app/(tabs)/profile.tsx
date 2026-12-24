import { useEffect, useState } from "react";
import { Alert, Pressable, ScrollView, Text, View } from "react-native";
import Constants from "expo-constants";
import { useAuth } from "@/lib/auth";
import { cached, useOutbox } from "@/lib/outbox";
import { COLORS } from "@/lib/config";
import { Banner, Button, Card, styles } from "@/components/ui";
import { useLayout } from "@/lib/layout";
import { useDeviceMode, type DeviceMode } from "@/lib/device-mode";

export default function Profile() {
  const { user, orgSlug, signOut, switchOrganization } = useAuth();
  const { online, pending, failed, flush, dismiss, lastSync } = useOutbox();
  const hour = (value: string) => new Date(value).toLocaleString("fr-FR", { weekday: "short", hour: "2-digit", minute: "2-digit" });
  const layout = useLayout();
  const { api, org } = useAuth();
  const [loginId, setLoginId] = useState<string | null>(null);
  useEffect(() => {
    cached(`my-account.${orgSlug}`, () => api<{ account: { employee: { loginId?: string | null } } }>("GET", org("my-account")))
      .then((result) => setLoginId(result.data.account.employee.loginId ?? null)).catch(() => setLoginId(null));
  }, [api, org, orgSlug]);
  const { mode, setMode } = useDeviceMode();
  const choose = (next: DeviceMode) => {
    if (next === mode) return;
    Alert.alert(next === "service" ? "Appareil de l’entreprise" : "Mon téléphone",
      next === "service" ? "Cet appareil n’affichera que les outils de travail (tâches, travail du jour, rondes, véhicule, pointage)." : "Cet appareil n’affichera que vos informations personnelles (planning, congés, paie, contrats…).",
      [{ text: "Annuler", style: "cancel" }, { text: "Confirmer", onPress: () => void setMode(next) }]);
  };
  return (
    <ScrollView contentContainerStyle={[{ padding: 16, gap: 14, paddingBottom: 40 }, layout.content]}>
      <Card>
        <Text style={{ fontSize: 20, fontWeight: "800", color: COLORS.ink }}>{user?.fullName}</Text>
        <Text style={styles.soft}>{user?.email}</Text>
        {loginId ? <Text style={{ marginTop: 6, color: COLORS.ink }}>ID employé : <Text style={{ fontWeight: "800", letterSpacing: 2 }}>{loginId}</Text></Text> : null}
      </Card>
      {user && user.organizations.length > 1 ? (
        <View style={{ gap: 8 }}>
          <Text style={styles.h2}>Entreprise</Text>
          {user.organizations.map((organization) => (
            <Pressable key={organization.slug} onPress={() => void switchOrganization(organization.slug)}
              style={{ padding: 14, borderRadius: 14, borderWidth: 1.5, borderColor: organization.slug === orgSlug ? COLORS.brand : COLORS.line, backgroundColor: COLORS.card }}>
              <Text style={{ fontWeight: "700", color: COLORS.ink }}>{organization.displayName}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <Text style={styles.h2}>Cet appareil</Text>
      <View style={{ flexDirection: "row", gap: 10 }}>
        {([["personal", "Mon téléphone", "Mes infos"], ["service", "De l’entreprise", "Outils de travail"]] as const).map(([value, title, hint]) => (
          <Pressable key={value} onPress={() => choose(value)} style={{ flex: 1, padding: 14, borderRadius: 14, borderWidth: 2, borderColor: mode === value ? COLORS.brand : COLORS.line, backgroundColor: mode === value ? COLORS.goodBg : COLORS.card }}>
            <Text style={{ fontWeight: "800", color: COLORS.ink }}>{title}</Text>
            <Text style={styles.soft}>{hint}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.h2}>Connexion</Text>
      <Card style={{ gap: 6 }}>
        <Text style={styles.body}>{online ? "✅ Connecté" : "Pas de réseau : rien ne peut être enregistré pour l’instant."}</Text>
        {pending.length ? <Text style={styles.soft}>{pending.length} saisie(s) d’une ancienne version à envoyer{lastSync ? ` · dernier envoi ${new Date(lastSync).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}` : ""}</Text> : null}
        {pending.map((item) => (
          <Text key={item.id} style={{ color: COLORS.ink }}>⏳ {item.label} <Text style={styles.soft}>· {hour(item.createdAt)}</Text></Text>
        ))}
        {pending.length ? <Button title="Envoyer maintenant" variant="secondary" onPress={() => void flush()} /> : null}
      </Card>
      {failed.map((item) => (
        <Banner key={item.id} tone="bad">
          <Text style={{ fontWeight: "700", color: COLORS.ink }}>{item.label}</Text>
          <Text style={{ color: COLORS.bad }}>{item.error}</Text>
          <Pressable onPress={() => void dismiss(item.id)}><Text style={{ marginTop: 6, textDecorationLine: "underline", color: COLORS.inkSoft }}>Retirer</Text></Pressable>
        </Banner>
      ))}
      <Button
        title="Se déconnecter"
        variant="danger"
        onPress={() => {
          if (pending.length) Alert.alert("Éléments non envoyés", `${pending.length} élément(s) seront perdus si vous vous déconnectez. Reconnectez-vous d’abord au réseau.`, [
            { text: "Annuler", style: "cancel" },
            { text: "Se déconnecter", style: "destructive", onPress: () => void signOut() },
          ]);
          else void signOut();
        }}
      />
      <Text style={[styles.soft, { textAlign: "center", fontSize: 12 }]}>LiteHubs {Constants.expoConfig?.version}</Text>
    </ScrollView>
  );
}
