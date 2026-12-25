/** Mon compte — who I am, company rules to read and sign, my documents, change my password. */
import { useCallback, useState } from "react";
import { Alert, Modal, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { Stack, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { OfflineError, useAuth } from "@/lib/auth";
import { cached, useOutbox } from "@/lib/outbox";
import { API_URL, COLORS } from "@/lib/config";
import { useLayout } from "@/lib/layout";
import { KeyboardSafe } from "@/lib/keyboard";
import { useMyAccount } from "@/lib/account";
import { buzz, newId } from "@/lib/device";
import { openDocument } from "@/lib/offline-files";
import { errorText, shortDay } from "@/lib/format";
import { Banner, Button, Card, styles } from "@/components/ui";
import { Loading, Pill, Section } from "@/components/form";
import { useT } from "@/lib/i18n";

type Rules = {
  version: { id: string; number: number; title: string; content: string; publishedAt: string } | null;
  employee: { id: string; name: string } | null;
  acknowledgement: { method: "electronic" | "paper"; signedName: string; signedAt: string } | null;
  consentText?: string;
};
const strong = (value: string) => value.length >= 10 && /[a-z]/.test(value) && /[A-Z]/.test(value) && /[0-9]/.test(value);

export default function AccountScreen() {
  const { api, org, orgSlug, user, signOut, authHeaders } = useAuth();
  const { account, offline, error, reload } = useMyAccount();
  const { add, online } = useOutbox();
  const layout = useLayout();
  const insets = useSafeAreaInsets();
  const { t } = useT();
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
    const sendKey = newId();
    try {
      const result = await api<Rules>("POST", org("company-rules/my-acknowledgement"), body, { idempotencyKey: sendKey });
      setRules(result?.version ? result : { ...rules, acknowledgement: { method: "electronic", signedName: name.trim(), signedAt: new Date().toISOString() } });
      setReading(false);
      setMessage(t("Règlement signé. Merci !", "Company rules signed. Thank you!"));
      void buzz.ok();
    } catch (cause) {
      if (cause instanceof OfflineError) { setProblem(t("Pas de réseau : rien n’a été enregistré. Réessayez quand le réseau revient.", "No network: nothing was saved. Try again when the network is back.")); void buzz.error(); return; } else {
        setProblem(errorText(cause));
        void buzz.error();
      }
    } finally { setBusy(null); }
  };

  /** PDFs open in the phone's PDF viewer through a one-time secure link. */
  const openPdf = async (path: string, key: string) => {
    setBusy(key); setProblem(null);
    try {
      if (online) await api("GET", "auth/me").catch(() => null);
      await openDocument(`${API_URL}/${org(path)}`, `${orgSlug}.${path}`, authHeaders(), online);
    } catch (cause) {
      setProblem(errorText(cause));
    } finally { setBusy(null); }
  };

  const changePassword = async () => {
    setBusy("password"); setProblem(null);
    try {
      await api("POST", "auth/change-password", { currentPassword: current, newPassword: next });
      void buzz.ok();
      Alert.alert(t("Mot de passe changé", "Password changed"), t("Reconnectez-vous avec le nouveau mot de passe.", "Sign in again with the new password."), [{ text: "OK", onPress: () => void signOut() }]);
    } catch (cause) {
      setProblem(cause instanceof OfflineError ? t("Le réseau est nécessaire.", "A network connection is needed.") : errorText(cause));
      void buzz.error();
    } finally { setBusy(null); }
  };

  const employee = account?.employee;
  const signed = rules?.acknowledgement;
  return (
    <>
      <Stack.Screen options={{ title: t("Mon compte", "My account") }} />
      <KeyboardSafe>
        <ScrollView contentContainerStyle={[{ padding: 16, gap: 14, paddingBottom: 40 }, layout.content]} keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={false} onRefresh={() => { void reload(); void loadRules(); }} />}>
          {offline ? <Banner tone="warn"><Text style={{ color: COLORS.ink }}>{t("Hors connexion : dernières données enregistrées.", "Offline: last saved data.")}</Text></Banner> : null}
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
            <Section icon="document-text-outline" title={`${t("Règlement", "Company rules")} · v${rules.version.number}`}>
              {signed ? (
                <>
                  <Pill tone="good">{signed.method === "paper" ? t("Signé sur papier", "Signed on paper") : t("Signé", "Signed")} · {shortDay(signed.signedAt)}</Pill>
                  <Button title={t("Relire", "Read again")} variant="secondary" onPress={() => { setReadToEnd(true); setReading(true); }} />
                </>
              ) : (
                <>
                  <Text style={styles.soft}>{t("À lire et signer : confirmez que vous l’avez reçu et compris.", "To read and sign: confirm that you received and understood it.")}</Text>
                  <Button title={t("Lire et signer", "Read and sign")} onPress={() => { setReadToEnd(false); setAccepted(false); setName(employee?.fullName ?? user?.fullName ?? ""); setReading(true); }} />
                </>
              )}
            </Section>
          ) : null}

          <Section icon="folder-open-outline" title={t("Mes documents", "My documents")}>
            <Button title={t("Ma fiche employé (PDF)", "My employee record (PDF)")} variant="secondary" loading={busy === "file"} icon={<Ionicons name="download-outline" size={20} color={COLORS.ink} />} onPress={() => void openPdf("my-account/employee-file.pdf", "file")} />
            <Button title={t("Attestation de travail (PDF)", "Employment certificate (PDF)")} variant="secondary" loading={busy === "cert"} icon={<Ionicons name="download-outline" size={20} color={COLORS.ink} />} onPress={() => void openPdf("my-account/work-certificate.pdf", "cert")} />
          </Section>

          <Section icon="person-circle-outline" title={t("Informations", "Information")}>
            {[[t("Nom complet", "Full name"), employee?.fullName ?? user?.fullName ?? "—"], [t("E-mail", "Email"), user?.email ?? "—"], [t("Numéro employé", "Employee number"), employee ? employee.employeeNumber : "—"], [t("Site", "Site"), employee?.site?.name ?? "—"], [t("Service", "Department"), employee?.department?.name ?? "—"], [t("Depuis le", "Since"), shortDay(employee?.employment.startDate)]].map(([label, value]) => (
              <View key={label} style={{ flexDirection: "row", paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: COLORS.line }}>
                <Text style={[styles.soft, { width: 130 }]}>{label}</Text>
                <Text style={{ flex: 1, fontWeight: "700", color: COLORS.ink }}>{value}</Text>
              </View>
            ))}
          </Section>

          <Section icon="lock-closed-outline" title={t("Changer mon mot de passe", "Change my password")}>
            <TextInput style={styles.input} placeholder={t("Mot de passe actuel", "Current password")} secureTextEntry={!visible} autoCapitalize="none" value={current} onChangeText={setCurrent} />
            <View style={[styles.input, { flexDirection: "row", alignItems: "center", paddingRight: 4 }]}>
              <TextInput style={{ flex: 1, fontSize: 17, color: COLORS.ink, minHeight: 50 }} placeholder={t("Nouveau mot de passe", "New password")} secureTextEntry={!visible} autoCapitalize="none" value={next} onChangeText={setNext} />
              <Pressable onPress={() => setVisible(!visible)} hitSlop={10} style={{ padding: 10 }}><Ionicons name={visible ? "eye-off-outline" : "eye-outline"} size={24} color={COLORS.inkSoft} /></Pressable>
            </View>
            <TextInput style={styles.input} placeholder={t("Confirmer le nouveau mot de passe", "Confirm the new password")} secureTextEntry={!visible} autoCapitalize="none" value={confirm} onChangeText={setConfirm} />
            <Text style={[styles.soft, { color: next && !strong(next) ? COLORS.bad : COLORS.inkSoft }]}>{t("Au moins 10 caractères, avec une majuscule, une minuscule et un chiffre.", "At least 10 characters, with an uppercase letter, a lowercase letter and a number.")}</Text>
            <Button title={t("Changer le mot de passe", "Change password")} onPress={() => void changePassword()} loading={busy === "password"} disabled={!current || !strong(next) || next !== confirm || next === current} />
          </Section>
        </ScrollView>
      </KeyboardSafe>

      <Modal visible={reading} animationType="slide" onRequestClose={() => setReading(false)}>
        <View style={{ flex: 1, backgroundColor: COLORS.page, paddingTop: insets.top }}>
          <View style={{ flexDirection: "row", alignItems: "center", padding: 16, gap: 10, borderBottomWidth: 1, borderBottomColor: COLORS.line }}>
            <Text style={{ flex: 1, fontSize: 18, fontWeight: "800", color: COLORS.ink }}>{rules?.version?.title ?? t("Règlement", "Company rules")}</Text>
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
                  {!readToEnd ? <Text style={styles.soft}>{t("Faites défiler jusqu’en bas pour signer.", "Scroll to the bottom to sign.")}</Text> : null}
                  <Pressable disabled={!readToEnd} onPress={() => setAccepted(!accepted)} style={{ flexDirection: "row", gap: 10, opacity: readToEnd ? 1 : 0.4 }}>
                    <Ionicons name={accepted ? "checkbox" : "square-outline"} size={26} color={COLORS.brand} />
                    <Text style={[styles.body, { flex: 1 }]}>{rules?.consentText ?? t("J’ai lu et compris le règlement de l’entreprise et je m’engage à le respecter.", "I have read and understood the company rules and agree to follow them.")}</Text>
                  </Pressable>
                  <TextInput style={styles.input} placeholder={t("Votre nom complet", "Your full name")} value={name} onChangeText={setName} editable={readToEnd} />
                  {problem ? <Text style={{ color: COLORS.bad }}>{problem}</Text> : null}
                  <Button big title={t("Signer", "Sign")} onPress={() => void sign()} loading={busy === "sign"} disabled={!readToEnd || !accepted || name.trim().length < 3} />
                </Card>
              ) : null}
            </ScrollView>
          </KeyboardSafe>
        </View>
      </Modal>
    </>
  );
}
