import { useEffect } from "react";
import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { DeviceModeProvider } from "@/lib/device-mode";
import { AuthProvider, useAuth } from "@/lib/auth";
import { OutboxProvider } from "@/lib/outbox";
import { WarmupProvider } from "@/lib/prefetch";
import { COLORS } from "@/lib/config";
import { LanguageProvider, useT } from "@/lib/i18n";

function Gate() {
  const { status } = useAuth();
  const { t } = useT();
  const segments = useSegments();
  const router = useRouter();
  useEffect(() => {
    if (status === "loading") return;
    const onLogin = segments[0] === "login" || segments[0] === "forgot-password" || segments[0] === "reset-password";
    if (status === "signedOut" && !onLogin) router.replace("/login");
    if (status === "signedIn" && segments[0] === "login") router.replace("/");
  }, [status, segments, router]);
  if (status === "loading")
    return <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: COLORS.page }}><ActivityIndicator color={COLORS.brand} size="large" /></View>;
  return (
    <Stack screenOptions={{ headerTintColor: COLORS.brand, contentStyle: { backgroundColor: COLORS.page } }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="login" options={{ headerShown: false }} />
      <Stack.Screen name="forgot-password" options={{ title: t("Mot de passe oublié", "Forgot password") }} />
      <Stack.Screen name="web" options={{ title: "" }} />
      <Stack.Screen name="poultry" options={{ title: t("Aviculture", "Poultry") }} />
      <Stack.Screen name="pigs" options={{ title: t("Porcs", "Pigs") }} />
      <Stack.Screen name="agriculture" options={{ title: "Agriculture" }} />
      <Stack.Screen name="notifications" options={{ title: "Notifications" }} />
      <Stack.Screen name="chat/index" options={{ title: t("Chat équipe", "Team chat") }} />
      <Stack.Screen name="chat/[id]" options={{ title: "" }} />
      <Stack.Screen name="tasks" options={{ title: t("Mes tâches", "My tasks") }} />
      <Stack.Screen name="daily-work/index" options={{ title: t("Travail du jour", "Today’s work") }} />
      <Stack.Screen name="daily-work/[runId]" options={{ title: t("Liste", "Checklist") }} />
      <Stack.Screen name="fleet" options={{ title: t("Mon véhicule / engin", "My vehicle / machine") }} />
      <Stack.Screen name="me/schedule" options={{ title: t("Mon planning", "My schedule") }} />
      <Stack.Screen name="me/attendance" options={{ title: t("Mes présences", "My attendance") }} />
      <Stack.Screen name="me/leave" options={{ title: t("Mes congés", "My leave") }} />
      <Stack.Screen name="me/payslips" options={{ title: t("Mes fiches de paie", "My payslips") }} />
      <Stack.Screen name="me/contracts" options={{ title: t("Mes contrats", "My contracts") }} />
      <Stack.Screen name="me/performance" options={{ title: t("Ma performance", "My performance") }} />
      <Stack.Screen name="me/trainings" options={{ title: t("Mes formations", "My training") }} />
      <Stack.Screen name="me/account" options={{ title: t("Mon compte", "My account") }} />
      <Stack.Screen name="me/training/[id]" options={{ title: t("Formation", "Training") }} />
      <Stack.Screen name="[org]/patrol-scan/[code]" options={{ title: t("Ronde", "Patrol") }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <LanguageProvider>
      <KeyboardProvider>
      <DeviceModeProvider>
      <AuthProvider>
        <OutboxProvider>
          <WarmupProvider>
            <StatusBar style="dark" />
            <Gate />
          </WarmupProvider>
        </OutboxProvider>
      </AuthProvider>
      </DeviceModeProvider>
      </KeyboardProvider>
      </LanguageProvider>
    </SafeAreaProvider>
  );
}
