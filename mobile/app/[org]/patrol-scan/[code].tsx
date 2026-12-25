/**
 * Opened when a tag or a QR code link is touched with the phone
 * (litehubs.com/<org>/patrol-scan/<code>): records the scan in the app.
 */
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuth } from "@/lib/auth";
import { useOutbox } from "@/lib/outbox";
import { COLORS } from "@/lib/config";
import { buzz } from "@/lib/device";
import { recordScan, type MyPatrol, type ScanOutcome } from "@/lib/patrol";
import { Outcome } from "@/components/patrol-parts";
import { Button, styles } from "@/components/ui";
import { useLayout } from "@/lib/layout";
import { useT } from "@/lib/i18n";

export default function LinkScan() {
  const { code, via } = useLocalSearchParams<{ org: string; code: string; via?: string }>();
  const { api, org, user, orgSlug } = useAuth();
  const { add } = useOutbox();
  const router = useRouter();
  const [outcome, setOutcome] = useState<ScanOutcome | null>(null);
  const sent = useRef(false);
  const layout = useLayout();
  const { t } = useT();
  useEffect(() => {
    if (sent.current || !user || !code) return;
    sent.current = true;
    void (async () => {
      const saved = await AsyncStorage.getItem(`lh.cache.patrol.${orgSlug}`);
      const patrol = saved ? (JSON.parse(saved).data as MyPatrol) : null;
      const result = await recordScan({
        api, orgPath: org, organizationId: user.activeOrganization?.id ?? "", userId: user.id,
        method: via === "qr" ? "qr" : "link", linkCode: String(code).toLowerCase(), fingerprints: patrol?.fingerprints ?? [], queue: add,
      });
      setOutcome(result);
      void (result.kind === "error" ? buzz.error() : buzz.ok());
    })();
  }, [api, org, user, code, via, orgSlug, add]);
  return (
    <ScrollView contentContainerStyle={[{ padding: 16, gap: 14 }, layout.content]}>
      {outcome ? <Outcome outcome={outcome} /> : (
        <View style={{ alignItems: "center", gap: 10, paddingVertical: 48 }}>
          <ActivityIndicator color={COLORS.brand} size="large" />
          <Text style={styles.soft}>{t("Enregistrement…", "Saving…")}</Text>
        </View>
      )}
      <Button title={t("Ouvrir ma ronde", "Open my patrol")} onPress={() => router.replace("/patrol")} />
    </ScrollView>
  );
}
