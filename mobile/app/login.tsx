import { useEffect, useState } from "react";
import { Image, Linking, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { KeyboardSafe } from "@/lib/keyboard";
import { ApiError, OfflineError, useAuth } from "@/lib/auth";
import { COLORS, SITE_URL } from "@/lib/config";
import { useDeviceMode } from "@/lib/device-mode";
import { Banner, Button, styles } from "@/components/ui";
import { useLayout } from "@/lib/layout";

export default function Login() {
  const { signIn } = useAuth();
  const { company: savedCompany, setCompany, mode } = useDeviceMode();
  const [method, setMethod] = useState<"id" | "email">("id");
  const [company, setCompanyText] = useState(savedCompany);
  const [employeeId, setEmployeeId] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const layout = useLayout();
  useEffect(() => { if (savedCompany && !company) setCompanyText(savedCompany); }, [savedCompany]); // eslint-disable-line react-hooks/exhaustive-deps

  const ready = method === "id" ? company.trim() && employeeId.trim() && password : email.trim() && password;
  const submit = async () => {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      if (method === "id") {
        await signIn({ organization: company.trim().toLowerCase(), employeeId: employeeId.trim(), password });
        await setCompany(company);
      } else await signIn({ email: email.trim(), password });
    } catch (cause) {
      setError(
        cause instanceof OfflineError ? "Pas de connexion internet. La première connexion demande le réseau."
          : cause instanceof ApiError && cause.status === 401 ? (method === "id" ? "Code entreprise, ID employé ou mot de passe incorrect." : "E-mail ou mot de passe incorrect.")
          : cause instanceof ApiError && cause.status === 423 ? "Trop d’essais : compte bloqué quelques minutes."
          : cause instanceof ApiError && cause.status === 400 ? "Vérifiez les champs."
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
            <Text style={styles.soft}>{mode === "service" ? "Appareil de l’entreprise" : "Espace employé"}</Text>
          </View>

          <View style={{ flexDirection: "row", backgroundColor: COLORS.line, borderRadius: 14, padding: 4 }}>
            {([["id", "ID employé"], ["email", "E-mail"]] as const).map(([value, label]) => (
              <Pressable key={value} onPress={() => { setMethod(value); setError(null); }} style={{ flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: "center", backgroundColor: method === value ? "#fff" : "transparent" }}>
                <Text style={{ fontWeight: "800", color: method === value ? COLORS.brand : COLORS.inkSoft }}>{label}</Text>
              </Pressable>
            ))}
          </View>

          {method === "id" ? (
            <>
              <TextInput style={styles.input} placeholder="Code entreprise (ex. kins)" autoCapitalize="none" autoCorrect={false} value={company} onChangeText={setCompanyText} />
              <TextInput style={styles.input} placeholder="ID employé (ex. EMP-0012)" autoCapitalize="characters" autoCorrect={false} textContentType="username" value={employeeId} onChangeText={setEmployeeId} />
            </>
          ) : (
            <TextInput style={styles.input} placeholder="E-mail" autoCapitalize="none" autoCorrect={false} autoComplete="email" keyboardType="email-address" textContentType="username" value={email} onChangeText={setEmail} />
          )}
          <View style={[styles.input, { flexDirection: "row", alignItems: "center", paddingRight: 4 }]}>
            <TextInput style={{ flex: 1, fontSize: 17, color: COLORS.ink, minHeight: 50 }} placeholder="Mot de passe" secureTextEntry={!visible} autoCapitalize="none" autoCorrect={false} autoComplete="password" textContentType="password"
              value={password} onChangeText={setPassword} onSubmitEditing={() => void submit()} />
            <Pressable onPress={() => setVisible(!visible)} hitSlop={10} style={{ padding: 10 }} accessibilityLabel={visible ? "Cacher le mot de passe" : "Afficher le mot de passe"}>
              <Ionicons name={visible ? "eye-off-outline" : "eye-outline"} size={24} color={COLORS.inkSoft} />
            </Pressable>
          </View>
          {error ? <Banner tone="bad"><Text style={{ color: COLORS.bad, fontWeight: "600" }}>{error}</Text></Banner> : null}
          <Button title="Se connecter" big onPress={() => void submit()} loading={busy} disabled={!ready} />
          {method === "id" ? <Text style={[styles.soft, { textAlign: "center" }]}>Votre ID employé est sur votre fiche ou votre badge. Demandez-le à votre responsable.</Text> : null}
          <Pressable onPress={() => void Linking.openURL(`${SITE_URL}/forgot-password`)}>
            <Text style={[styles.soft, { textAlign: "center", textDecorationLine: "underline" }]}>Mot de passe oublié ?</Text>
          </Pressable>
        </ScrollView>
      </KeyboardSafe>
    </SafeAreaView>
  );
}
