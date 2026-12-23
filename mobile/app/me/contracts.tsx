/** Mes contrats — status at a glance, sign the ones waiting for me. */
import { useCallback, useState } from "react";
import { Alert, RefreshControl, ScrollView, Text, View } from "react-native";
import { Stack, useFocusEffect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { OfflineError, useAuth } from "@/lib/auth";
import { cached, useOutbox } from "@/lib/outbox";
import { COLORS } from "@/lib/config";
import { useLayout } from "@/lib/layout";
import { buzz, newId } from "@/lib/device";
import { errorText, shortDay } from "@/lib/format";
import { Banner, Button, Card, styles } from "@/components/ui";
import { Empty, Loading, Pill, type Tone } from "@/components/form";

type Contract = { id: string; reference: string; title: string; startsOn: string; endsOn?: string | null; status: string; signedAt?: string | null; signedOn?: string | null };
const STATUS: Record<string, [string, Tone]> = { pending_signature: ["À signer", "warn"], active: ["En vigueur", "good"], signed: ["Signé", "good"], draft: ["Brouillon", "muted"], expired: ["Expiré", "muted"], terminated: ["Terminé", "bad"] };

export default function ContractsScreen() {
  const { api, org, orgSlug } = useAuth();
  const { add, pending } = useOutbox();
  const router = useRouter();
  const layout = useLayout();
  const insets = useSafeAreaInsets();
  const [contracts, setContracts] = useState<Contract[] | null>(null);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const result = await cached(`my-contracts.${orgSlug}`, () => api<{ contracts: Contract[] }>("GET", org("my-contracts")));
      setContracts(result.data.contracts);
      setOffline(result.offline);
      setError(null);
    } catch (cause) {
      setError(cause instanceof OfflineError ? "Pas de réseau." : errorText(cause));
    }
  }, [api, org, orgSlug]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const sign = (contract: Contract) => Alert.alert("Signer le contrat", `Je confirme avoir lu et j’accepte « ${contract.title} ».`, [
    { text: "Annuler", style: "cancel" },
    { text: "Je signe", onPress: async () => {
      setBusy(contract.id);
      const sendKey = newId();
      try {
        await api("PATCH", org(`my-contracts/${contract.id}/sign`), { acknowledged: true }, { idempotencyKey: sendKey });
        void buzz.ok();
        void load();
      } catch (cause) {
        if (cause instanceof OfflineError) {
          await add({ id: sendKey, kind: "update", method: "PATCH", label: `Signature — ${contract.title}`, path: org(`my-contracts/${contract.id}/sign`), body: { acknowledged: true } });
          void buzz.ok();
        } else setError(errorText(cause));
      } finally {
        setBusy(null);
      }
    } },
  ]);

  return (
    <>
      <Stack.Screen options={{ title: "Mes contrats" }} />
      <ScrollView contentContainerStyle={[{ padding: 16, gap: 12, paddingBottom: insets.bottom + 40 }, layout.content]} refreshControl={<RefreshControl refreshing={false} onRefresh={() => void load()} />}>
        {offline ? <Banner tone="warn"><Text style={{ color: COLORS.ink }}>Hors connexion : dernière liste enregistrée.</Text></Banner> : null}
        {error ? <Banner tone="bad"><Text style={{ color: COLORS.bad }}>{error}</Text></Banner> : null}
        {contracts === null && !error ? <Loading /> : null}
        {contracts && !contracts.length ? <Empty icon="document-lock-outline" text="Aucun contrat pour l’instant." /> : null}
        {contracts?.map((contract) => {
          const [label, tone] = STATUS[contract.status] ?? [contract.status, "muted" as Tone];
          return (
            <Card key={contract.id} style={{ gap: 8 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Text style={{ flex: 1, fontSize: 17, fontWeight: "800", color: COLORS.ink }}>{contract.title}</Text>
                <Pill tone={tone}>{label}</Pill>
              </View>
              <Text style={styles.soft}>{contract.reference} · du {shortDay(contract.startsOn)}{contract.endsOn ? ` au ${shortDay(contract.endsOn)}` : " (durée indéterminée)"}</Text>
              {contract.signedAt || contract.signedOn ? <Text style={styles.soft}>Signé le {shortDay(contract.signedAt ?? contract.signedOn)}</Text> : null}
              <View style={{ flexDirection: "row", gap: 10 }}>
                <Button style={{ flex: 1 }} title="Lire" variant="secondary" onPress={() => router.push({ pathname: "/web", params: { path: "my-contracts", title: "Mes contrats" } })} />
                {contract.status === "pending_signature" && pending.some((item) => item.path === org(`my-contracts/${contract.id}/sign`)) ? <Pill tone="warn">⏳ Signature en attente de réseau</Pill>
                : contract.status === "pending_signature" ? <Button style={{ flex: 1 }} title="Signer" onPress={() => sign(contract)} loading={busy === contract.id} /> : null}
              </View>
            </Card>
          );
        })}
      </ScrollView>
    </>
  );
}
