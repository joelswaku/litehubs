import { useState } from "react";
import { Image, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { KeyboardSafe } from "@/lib/keyboard";
import { ApiError, OfflineError, useAuth } from "@/lib/auth";
import { COLORS } from "@/lib/config";
import { useDeviceMode } from "@/lib/device-mode";
import { Banner, Button, styles } from "@/components/ui";
import { useLayout } from "@/lib/layout";
import { useT } from "@/lib/i18n";

export default function Login() {
  const { signIn } = useAuth();
  const { mode } = useDeviceMode();
  const { t } = useT();
  const router = useRouter();
  const [method, setMethod] = useState<"id" | "email">("id");
  const [employeeId, setEmployeeId] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const layout = useLayout();

  const ready = method === "id" ? /^[0-9]{6}$/.test(employeeId.trim()) && password : email.trim() && password;
  const submit = async () => {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      if (method === "id") await signIn({ employeeId: employeeId.trim(), password });
      else await signIn({ email: email.trim(), password });
    } catch (cause) {
      setError(
        cause instanceof OfflineError ? t("Pas de connexion internet. La première connexion demande le réseau.", "No internet connection. The first sign-in needs the network.")
          : cause instanceof ApiError && cause.status === 401 ? (method === "id" ? t("ID employé ou mot de passe incorrect.", "Wrong employee ID or password.") : t("E-mail ou mot de passe incorrect.", "Wrong email or password."))
          : cause instanceof ApiError && cause.status === 423 ? t("Trop d’essais : compte bloqué quelques minutes.", "Too many attempts: account locked for a few minutes.")
          : cause instanceof ApiError && cause.status === 400 ? t("Vérifiez les champs.", "Check the fields.")
          : cause instanceof Error ? cause.message : String(cause),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.page }}>
      <KeyboardSafe inset={false}>
        <ScrollView contentContainerStyle={[{ padding: 24, gap: 14, flexGrow: 1, justifyContent: "center" }, layout.content, { maxWidth: 460 }]} keyboardShouldPersistTaps="handled">
          <View style={{ alignItems: "center", gap: 10, marginBottom: 8 }}>
            <Image source={require("../assets/icon.png")} style={{ width: 84, height: 84, borderRadius: 20 }} />
            <Text style={styles.h1}>LiteHubs</Text>
            <Text style={styles.soft}>{mode === "service" ? t("Appareil de l’entreprise", "Company device") : t("Espace employé", "Employee space")}</Text>
          </View>

          <View style={{ flexDirection: "row", backgroundColor: COLORS.line, borderRadius: 14, padding: 4 }}>
            {([["id", t("ID employé", "Employee ID")], ["email", t("E-mail", "Email")]] as const).map(([value, label]) => (
              <Pressable key={value} onPress={() => { setMethod(value); setError(null); }} style={{ flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: "center", backgroundColor: method === value ? "#fff" : "transparent" }}>
                <Text style={{ fontWeight: "800", color: method === value ? COLORS.brand : COLORS.inkSoft }}>{label}</Text>
              </Pressable>
            ))}
          </View>

          {method === "id" ? (
            <TextInput style={[styles.input, { fontSize: 24, letterSpacing: 6, textAlign: "center", fontWeight: "800" }]} placeholder={t("ID employé", "Employee ID")} keyboardType="number-pad" maxLength={6} autoCorrect={false} textContentType="username"
              value={employeeId} onChangeText={(text) => setEmployeeId(text.replace(/[^0-9]/g, ""))} />
          ) : (
            <TextInput style={styles.input} placeholder={t("E-mail", "Email")} autoCapitalize="none" autoCorrect={false} autoComplete="email" keyboardType="email-address" textContentType="username" value={email} onChangeText={setEmail} />
          )}
          <View style={[styles.input, { flexDirection: "row", alignItems: "center", paddingRight: 4 }]}>
            <TextInput style={{ flex: 1, fontSize: 17, color: COLORS.ink, minHeight: 50 }} placeholder={t("Mot de passe", "Password")} secureTextEntry={!visible} autoCapitalize="none" autoCorrect={false} autoComplete="password" textContentType="password"
              value={password} onChangeText={setPassword} onSubmitEditing={() => void submit()} />
            <Pressable onPress={() => setVisible(!visible)} hitSlop={10} style={{ padding: 10 }} accessibilityLabel={visible ? t("Cacher le mot de passe", "Hide password") : t("Afficher le mot de passe", "Show password")}>
              <Ionicons name={visible ? "eye-off-outline" : "eye-outline"} size={24} color={COLORS.inkSoft} />
            </Pressable>
          </View>
          {error ? <Banner tone="bad"><Text style={{ color: COLORS.bad, fontWeight: "600" }}>{error}</Text></Banner> : null}
          <Button title={t("Se connecter", "Sign in")} big onPress={() => void submit()} loading={busy} disabled={!ready} />
          {method === "id" ? <Text style={[styles.soft, { textAlign: "center" }]}>{t("Votre ID employé a 6 chiffres. Demandez-le à votre responsable.", "Your employee ID has 6 digits. Ask your manager for it.")}</Text> : null}
          <Pressable onPress={() => router.push("/forgot-password")}>
            <Text style={[styles.soft, { textAlign: "center", textDecorationLine: "underline" }]}>{t("Mot de passe oublié ?", "Forgot password?")}</Text>
          </Pressable>
        </ScrollView>
      </KeyboardSafe>
    </SafeAreaView>
  );
}
