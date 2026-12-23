/** Mon compte — who I am, company rules to read and sign, my documents, change my password. */
import { useCallback, useState } from "react";
import { Alert, Linking, Modal, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { Stack, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { OfflineError, useAuth } from "@/lib/auth";
import { cached, useOutbox } from "@/lib/outbox";
import { COLORS, SITE_URL } from "@/lib/config";
import { useLayout } from "@/lib/layout";
import { KeyboardSafe } from "@/lib/keyboard";
import { useMyAccount } from "@/lib/account";
import { buzz, newId } from "@/lib/device";
import { errorText, shortDay } from "@/lib/format";
import { Banner, Button, Card, styles } from "@/components/ui";
import { Loading, Pill, Section } from "@/components/form";

type Rules = {
  version: { id: string; number: number; title: string; content: string; publishedAt: string } | null;
  employee: { id: string; name: string } | null;
  acknowledgement: { method: "electronic" | "paper"; signedName: string; signedAt: string } | null;
  consentText?: string;
};
const strong = (value: string) => value.length >= 10 && /[a-z]/.test(value) && /[A-Z]/.test(value) && /[0-9]/.test(value);

export default function AccountScreen() {
  const { api, org, orgSlug, user, signOut } = useAuth();
  const { account, offline, error, reload } = useMyAccount();
  const { add } = useOutbox();
  const layout = useLayout();
  const insets = useSafeAreaInsets();
  const [rules, setRules] = useState<Rules | null>(null);
  const [reading, setReading] = useState(false);
  const [readToEnd, setReadToEnd] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [visible, setVisible] = useState(false);

  const loadRules = useCallback(async () => {
    try {
      const result = await cached(`my-rules.${orgSlug}`, () => api<Rules>("GET", org("company-rules/my-acknowledgement")));
      setRules(result.data);
    } catch { /* shown as unavailable */ }
  }, [api, org, orgSlug]);
  useFocusEffect(useCallback(() => { void loadRules(); }, [loadRules]));

  const sign = async () => {
    if (!rules?.version) return;
    setBusy("sign"); setProblem(null);
    const body = { versionId: rules.version.id, signedName: name.trim(), accepted: true };
    try {
      const result = await api<Rules>("POST", org("company-rules/my-acknowledgement"), body);
      setRules(result?.version ? result : { ...rules, acknowledgement: { method: "electronic", signedName: name.trim(), signedAt: new Date().toISOString() } });
      setReading(false);
      setMessage("Règlement signé. Merci !");
      void buzz.ok();
    } catch (cause) {
      if (cause instanceof OfflineError) {
        await add({ id: newId(), kind: "record", label: "Signature du règlement intérieur", path: org("company-rules/my-acknowledgement"), body });
        setRules({ ...rules, acknowledgement: { method: "electronic", signedName: name.trim(), signedAt: new Date().toISOString() } });
        setReading(false);
        setMessage("Pas de réseau : votre signature est gardée sur le téléphone et partira toute seule.");
        void buzz.ok();
      } else {
        setProblem(errorText(cause));
        void buzz.error();
      }
    } finally { setBusy(null); }
  };

  /** PDFs open in the phone's PDF viewer through a one-time secure link. */
  const openPdf = async (path: string, key: string) => {
    setBusy(key); setProblem(null);
    try {
      const { code } = await api<{ code: string }>("POST", "auth/handoff");
      await Linking.openURL(`${SITE_URL}/api/v1/auth/handoff/${code}?next=${encodeURIComponent(`/api/v1/${org(path)}`)}`);
    } catch (cause) {
      setProblem(cause instanceof OfflineError ? "Le réseau est nécessaire pour ouvrir le document." : errorText(cause));
    } finally { setBusy(null); }
  };

  const changePassword = async () => {
    setBusy("password"); setProblem(null);
    try {
      await api("POST", "auth/change-password", { currentPassword: current, newPassword: next });
      void buzz.ok();
      Alert.alert("Mot de passe changé", "Reconnectez-vous avec le nouveau mot de passe.", [{ text: "OK", onPress: () => void signOut() }]);
    } catch (cause) {
      setProblem(cause instanceof OfflineError ? "Le réseau est nécessaire." : errorText(cause));
      void buzz.error();
    } finally { setBusy(null); }
  };

  const employee = account?.employee;
  const signed = rules?.acknowledgement;
  return (
    <>
      <Stack.Screen options={{ title: "Mon compte" }} />
      <KeyboardSafe>
        <ScrollView contentContainerStyle={[{ padding: 16, gap: 14, paddingBottom: 40 }, layout.content]} keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={false} onRefresh={() => { void reload(); void loadRules(); }} />}>
          {offline ? <Banner tone="warn"><Text style={{ color: COLORS.ink }}>Hors connexion : dernières données enregistrées.</Text></Banner> : null}
          {error ? <Banner tone="bad"><Text style={{ color: COLORS.bad }}>{error}</Text></Banner> : null}
          {message ? <Banner tone="good"><Text style={{ color: COLORS.ink, fontWeight: "700" }}>{message}</Text></Banner> : null}
          {problem ? <Banner tone="bad"><Text style={{ color: COLORS.bad }}>{problem}</Text></Banner> : null}
          {!account && !error ? <Loading /> : null}

          {employee ? (
            <View style={{ backgroundColor: COLORS.brand, borderRadius: 22, padding: 20, flexDirection: "row", gap: 14, alignItems: "center" }}>
              <View style={{ width: 56, height: 56, borderRadius: 18, backgroundColor: "rgba(255,255,255,.15)", alignItems: "center", justifyContent: "center" }}><Ionicons name="person" size={30} color="#fff" /></View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: "#fff", fontSize: 21, fontWeight: "800" }}>{employee.fullName}</Text>
                <Text style={{ color: "#dcfce7" }}>{employee.jobTitle}</Text>
                <Text style={{ color: "#fff", marginTop: 6, fontWeight: "800", letterSpacing: 2 }}>N° {employee.employeeNumber}</Text>
              </View>
            </View>
          ) : null}

          {rules?.version ? (
            <Section icon="document-text-outline" title={`Règlement · v${rules.version.number}`}>
              {signed ? (
                <>
                  <Pill tone="good">{signed.method === "paper" ? "Signé sur papier" : "Signé"} · {shortDay(signed.signedAt)}</Pill>
                  <Button title="Relire" variant="secondary" onPress={() => { setReadToEnd(true); setReading(true); }} />
                </>
              ) : (
                <>
                  <Text style={styles.soft}>À lire et signer : confirmez que vous l’avez reçu et compris.</Text>
                  <Button title="Lire et signer" onPress={() => { setReadToEnd(false); setAccepted(false); setName(employee?.fullName ?? user?.fullName ?? ""); setReading(true); }} />
                </>
              )}
            </Section>
          ) : null}

          <Section icon="folder-open-outline" title="Mes documents">
            <Button title="Ma fiche employé (PDF)" variant="secondary" loading={busy === "file"} icon={<Ionicons name="download-outline" size={20} color={COLORS.ink} />} onPress={() => void openPdf("my-account/employee-file.pdf", "file")} />
            <Button title="Attestation de travail (PDF)" variant="secondary" loading={busy === "cert"} icon={<Ionicons name="download-outline" size={20} color={COLORS.ink} />} onPress={() => void openPdf("my-account/work-certificate.pdf", "cert")} />
          </Section>

          <Section icon="person-circle-outline" title="Informations">
            {[["Nom complet", employee?.fullName ?? user?.fullName ?? "—"], ["E-mail", user?.email ?? "—"], ["Numéro employé", employee ? employee.employeeNumber : "—"], ["Site", employee?.site?.name ?? "—"], ["Service", employee?.department?.name ?? "—"], ["Depuis le", shortDay(employee?.employment.startDate)]].map(([label, value]) => (
              <View key={label} style={{ flexDirection: "row", paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: COLORS.line }}>
                <Text style={[styles.soft, { width: 130 }]}>{label}</Text>
                <Text style={{ flex: 1, fontWeight: "700", color: COLORS.ink }}>{value}</Text>
              </View>
            ))}
          </Section>

          <Section icon="lock-closed-outline" title="Changer mon mot de passe">
            <TextInput style={styles.input} placeholder="Mot de passe actuel" secureTextEntry={!visible} autoCapitalize="none" value={current} onChangeText={setCurrent} />
            <View style={[styles.input, { flexDirection: "row", alignItems: "center", paddingRight: 4 }]}>
              <TextInput style={{ flex: 1, fontSize: 17, color: COLORS.ink, minHeight: 50 }} placeholder="Nouveau mot de passe" secureTextEntry={!visible} autoCapitalize="none" value={next} onChangeText={setNext} />
              <Pressable onPress={() => setVisible(!visible)} hitSlop={10} style={{ padding: 10 }}><Ionicons name={visible ? "eye-off-outline" : "eye-outline"} size={24} color={COLORS.inkSoft} /></Pressable>
            </View>
            <TextInput style={styles.input} placeholder="Confirmer le nouveau mot de passe" secureTextEntry={!visible} autoCapitalize="none" value={confirm} onChangeText={setConfirm} />
            <Text style={[styles.soft, { color: next && !strong(next) ? COLORS.bad : COLORS.inkSoft }]}>Au moins 10 caractères, avec une majuscule, une minuscule et un chiffre.</Text>
            <Button title="Changer le mot de passe" onPress={() => void changePassword()} loading={busy === "password"} disabled={!current || !strong(next) || next !== confirm || next === current} />
          </Section>
        </ScrollView>
      </KeyboardSafe>

      <Modal visible={reading} animationType="slide" onRequestClose={() => setReading(false)}>
        <View style={{ flex: 1, backgroundColor: COLORS.page, paddingTop: insets.top }}>
          <View style={{ flexDirection: "row", alignItems: "center", padding: 16, gap: 10, borderBottomWidth: 1, borderBottomColor: COLORS.line }}>
            <Text style={{ flex: 1, fontSize: 18, fontWeight: "800", color: COLORS.ink }}>{rules?.version?.title ?? "Règlement"}</Text>
            <Pressable onPress={() => setReading(false)} hitSlop={10}><Ionicons name="close" size={28} color={COLORS.ink} /></Pressable>
          </View>
          <KeyboardSafe>
            <ScrollView contentContainerStyle={[{ padding: 18, gap: 8 }, layout.content]} keyboardShouldPersistTaps="handled"
              onScroll={({ nativeEvent }) => { if (nativeEvent.layoutMeasurement.height + nativeEvent.contentOffset.y >= nativeEvent.contentSize.height - 60) setReadToEnd(true); }} scrollEventThrottle={200}>
              {(rules?.version?.content ?? "").split(/\r?\n/).map((raw, index) => {
                const line = raw.trim();
                if (!line) return <View key={index} style={{ height: 4 }} />;
                return /^\d+\.\s/.test(line)
                  ? <Text key={index} style={{ fontSize: 17, fontWeight: "800", color: COLORS.ink, marginTop: 10 }}>{line}</Text>
                  : <Text key={index} style={{ fontSize: 16, lineHeight: 24, color: COLORS.inkSoft }}>{line}</Text>;
              })}
              {!signed ? (
                <Card style={{ gap: 12, marginTop: 16 }}>
                  {!readToEnd ? <Text style={styles.soft}>Faites défiler jusqu’en bas pour signer.</Text> : null}
                  <Pressable disabled={!readToEnd} onPress={() => setAccepted(!accepted)} style={{ flexDirection: "row", gap: 10, opacity: readToEnd ? 1 : 0.4 }}>
                    <Ionicons name={accepted ? "checkbox" : "square-outline"} size={26} color={COLORS.brand} />
                    <Text style={[styles.body, { flex: 1 }]}>{rules?.consentText ?? "J’ai lu et compris le règlement de l’entreprise et je m’engage à le respecter."}</Text>
                  </Pressable>
                  <TextInput style={styles.input} placeholder="Votre nom complet" value={name} onChangeText={setName} editable={readToEnd} />
                  {problem ? <Text style={{ color: COLORS.bad }}>{problem}</Text> : null}
                  <Button big title="Signer" onPress={() => void sign()} loading={busy === "sign"} disabled={!readToEnd || !accepted || name.trim().length < 3} />
                </Card>
              ) : null}
            </ScrollView>
          </KeyboardSafe>
        </View>
      </Modal>
    </>
  );
}
