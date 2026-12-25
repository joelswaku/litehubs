/** Mot de passe oublié — stays in the app: ask for a link, paste it (or open it), choose a new password. */
import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { API_URL, COLORS } from "@/lib/config";
import { KeyboardSafe } from "@/lib/keyboard";
import { useLayout } from "@/lib/layout";
import { Banner, Button, styles } from "@/components/ui";
import { Chips } from "@/components/form";
import { useT } from "@/lib/i18n";

const post = async (path: string, body: unknown) => {
  const response = await fetch(`${API_URL}/${path}`, { method: "POST", headers: { "Content-Type": "application/json", "X-LiteHubs-Client": "app" }, body: JSON.stringify(body) });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    const error = data?.error ?? data;
    throw new Error(error?.details?.[0]?.message ?? error?.message ?? "Error");
  }
};
const tokenFrom = (value: string) => {
  const text = value.trim();
  const match = text.match(/[?&]token=([^&\s#]+)/);
  return match ? decodeURIComponent(match[1]) : text;
};
const strong = (value: string) => value.length >= 10 && /[a-z]/.test(value) && /[A-Z]/.test(value) && /[0-9]/.test(value);

export default function ForgotPassword() {
  const params = useLocalSearchParams<{ token?: string }>();
  const router = useRouter();
  const layout = useLayout();
  const { t } = useT();
  const [step, setStep] = useState<"ask" | "reset" | "done">(params.token ? "reset" : "ask");
  const [method, setMethod] = useState("email");
  const [identifier, setIdentifier] = useState("");
  const [link, setLink] = useState(params.token ?? "");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (params.token) { setLink(params.token); setStep("reset"); } }, [params.token]);

  const ask = async () => {
    setBusy(true); setError(null);
    try {
      await post("auth/forgot-password", { identifier: identifier.trim(), deliveryMethod: method });
      setStep("reset");
    } catch (cause) { setError(cause instanceof TypeError ? t("Pas de connexion internet.", "No internet connection.") : String((cause as Error).message)); }
    finally { setBusy(false); }
  };
  const reset = async () => {
    setBusy(true); setError(null);
    try {
      await post("auth/reset-password", { token: tokenFrom(link), password });
      setStep("done");
    } catch (cause) {
      const message = String((cause as Error).message);
      setError(cause instanceof TypeError ? t("Pas de connexion internet.", "No internet connection.") : /expired/i.test(message) ? t("Ce lien a expiré : demandez-en un nouveau.", "This link has expired: ask for a new one.") : /used/i.test(message) ? t("Ce lien a déjà servi : demandez-en un nouveau.", "This link was already used: ask for a new one.") : /invalid/i.test(message) ? t("Lien invalide : collez le lien complet reçu.", "Invalid link: paste the full link you received.") : message);
    } finally { setBusy(false); }
  };

  return (
    <>
      <Stack.Screen options={{ title: t("Mot de passe oublié", "Forgot password") }} />
      <KeyboardSafe>
        <ScrollView contentContainerStyle={[{ padding: 20, gap: 14 }, layout.content, { maxWidth: 480 }]} keyboardShouldPersistTaps="handled">
          {step === "ask" ? (
            <>
              <Text style={styles.body}>{t("Recevez un lien pour choisir un nouveau mot de passe.", "Get a link to choose a new password.")}</Text>
              <Chips options={[["email", t("Par e-mail", "By email")], ["sms", t("Par SMS", "By SMS")]]} value={method} onChange={setMethod} />
              <TextInput style={styles.input} value={identifier} onChangeText={setIdentifier} autoCapitalize="none" autoCorrect={false}
                keyboardType={method === "email" ? "email-address" : "phone-pad"} placeholder={method === "email" ? t("Votre e-mail", "Your email") : t("Votre téléphone (ex. +243…)", "Your phone (e.g. +243…)")} />
              {error ? <Banner tone="bad"><Text style={{ color: COLORS.bad }}>{error}</Text></Banner> : null}
              <Button big title={t("Envoyer le lien", "Send the link")} onPress={() => void ask()} loading={busy} disabled={identifier.trim().length < 3} />
              <Pressable onPress={() => setStep("reset")}><Text style={[styles.soft, { textAlign: "center", textDecorationLine: "underline" }]}>{t("J’ai déjà reçu un lien", "I already have a link")}</Text></Pressable>
            </>
          ) : step === "reset" ? (
            <>
              <Banner tone="info"><Text style={{ color: COLORS.ink }}>{t("Si un compte existe, un lien a été envoyé. Copiez le lien reçu (appui long → Copier) et collez-le ci-dessous.", "If an account exists, a link was sent. Copy the link you received (long press → Copy) and paste it below.")}</Text></Banner>
              <TextInput style={[styles.input, { minHeight: 70, textAlignVertical: "top", paddingTop: 12 }]} multiline value={link} onChangeText={setLink} autoCapitalize="none" autoCorrect={false} placeholder={t("Collez le lien ici", "Paste the link here")} />
              <View style={[styles.input, { flexDirection: "row", alignItems: "center", paddingRight: 4 }]}>
                <TextInput style={{ flex: 1, fontSize: 17, color: COLORS.ink, minHeight: 50 }} placeholder={t("Nouveau mot de passe", "New password")} secureTextEntry={!visible} autoCapitalize="none" autoCorrect={false} value={password} onChangeText={setPassword} />
                <Pressable onPress={() => setVisible(!visible)} hitSlop={10} style={{ padding: 10 }}><Ionicons name={visible ? "eye-off-outline" : "eye-outline"} size={24} color={COLORS.inkSoft} /></Pressable>
              </View>
              <TextInput style={styles.input} placeholder={t("Confirmer le mot de passe", "Confirm password")} secureTextEntry={!visible} autoCapitalize="none" autoCorrect={false} value={confirm} onChangeText={setConfirm} />
              <Text style={[styles.soft, { color: password && !strong(password) ? COLORS.bad : COLORS.inkSoft }]}>{t("Au moins 10 caractères, avec une majuscule, une minuscule et un chiffre.", "At least 10 characters, with an uppercase letter, a lowercase letter and a number.")}</Text>
              {confirm && confirm !== password ? <Text style={{ color: COLORS.bad }}>{t("Les deux mots de passe ne sont pas identiques.", "The two passwords do not match.")}</Text> : null}
              {error ? <Banner tone="bad"><Text style={{ color: COLORS.bad }}>{error}</Text></Banner> : null}
              <Button big title={t("Changer le mot de passe", "Change password")} onPress={() => void reset()} loading={busy} disabled={!link.trim() || !strong(password) || password !== confirm} />
              <Pressable onPress={() => setStep("ask")}><Text style={[styles.soft, { textAlign: "center", textDecorationLine: "underline" }]}>{t("Demander un nouveau lien", "Ask for a new link")}</Text></Pressable>
            </>
          ) : (
            <>
              <Banner tone="good"><Text style={{ color: COLORS.ink, fontWeight: "700" }}>{t("Mot de passe changé. Connectez-vous avec le nouveau.", "Password changed. Sign in with the new one.")}</Text></Banner>
              <Button big title={t("Se connecter", "Sign in")} onPress={() => router.replace("/login")} />
            </>
          )}
        </ScrollView>
      </KeyboardSafe>
    </>
  );
}
