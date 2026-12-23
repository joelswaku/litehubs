import { useState } from "react";
import { Image, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ApiError, OfflineError, useAuth } from "@/lib/auth";
import { COLORS, SITE_URL } from "@/lib/config";
import { Banner, Button, styles } from "@/components/ui";
import { useLayout } from "@/lib/layout";

export default function Login() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const layout = useLayout();
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await signIn(email.trim(), password);
    } catch (cause) {
      setError(
        cause instanceof OfflineError ? "Pas de connexion internet. La première connexion demande le réseau."
          : cause instanceof ApiError && cause.status === 401 ? "E-mail ou mot de passe incorrect."
          : cause instanceof ApiError && cause.status === 423 ? "Trop d’essais : compte bloqué quelques minutes."
          : cause instanceof Error ? cause.message : String(cause),
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.page }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={[{ padding: 24, gap: 16, flexGrow: 1, justifyContent: "center" }, layout.content, { maxWidth: 460 }]} keyboardShouldPersistTaps="handled">
          <View style={{ alignItems: "center", gap: 10, marginBottom: 12 }}>
            <Image source={require("../assets/icon.png")} style={{ width: 84, height: 84, borderRadius: 20 }} />
            <Text style={styles.h1}>LiteHubs</Text>
            <Text style={styles.soft}>Espace employé</Text>
          </View>
          <TextInput style={styles.input} placeholder="E-mail" autoCapitalize="none" autoCorrect={false} autoComplete="email" keyboardType="email-address" textContentType="username" value={email} onChangeText={setEmail} />
          <TextInput style={styles.input} placeholder="Mot de passe" secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="password" textContentType="password" value={password} onChangeText={setPassword} onSubmitEditing={() => void submit()} />
          {error ? <Banner tone="bad"><Text style={{ color: COLORS.bad, fontWeight: "600" }}>{error}</Text></Banner> : null}
          <Button title="Se connecter" big onPress={() => void submit()} loading={busy} disabled={!email.trim() || !password} />
          <Pressable onPress={() => void Linking.openURL(`${SITE_URL}/forgot-password`)}>
            <Text style={[styles.soft, { textAlign: "center", textDecorationLine: "underline" }]}>Mot de passe oublié ?</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
