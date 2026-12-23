import { Alert, Pressable, ScrollView, Text, View } from "react-native";
import Constants from "expo-constants";
import { useAuth } from "@/lib/auth";
import { useOutbox } from "@/lib/outbox";
import { COLORS } from "@/lib/config";
import { Banner, Button, Card, styles } from "@/components/ui";
import { useLayout } from "@/lib/layout";

export default function Profile() {
  const { user, orgSlug, signOut, switchOrganization } = useAuth();
  const { online, pending, failed, flush, dismiss, lastSync } = useOutbox();
  const layout = useLayout();
  return (
    <ScrollView contentContainerStyle={[{ padding: 16, gap: 14, paddingBottom: 40 }, layout.content]}>
      <Card>
        <Text style={{ fontSize: 20, fontWeight: "800", color: COLORS.ink }}>{user?.fullName}</Text>
        <Text style={styles.soft}>{user?.email}</Text>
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
      <Text style={styles.h2}>Synchronisation</Text>
      <Card style={{ gap: 6 }}>
        <Text style={styles.body}>{online ? "Connecté" : "Hors connexion"}</Text>
        <Text style={styles.soft}>{pending.length} en attente d’envoi{lastSync ? ` · dernier envoi ${new Date(lastSync).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}` : ""}</Text>
        <Button title="Envoyer maintenant" variant="secondary" onPress={() => void flush()} disabled={!pending.length} />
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
