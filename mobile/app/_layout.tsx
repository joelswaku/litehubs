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

function Gate() {
  const { status } = useAuth();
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
      <Stack.Screen name="forgot-password" options={{ title: "Mot de passe oublié" }} />
      <Stack.Screen name="web" options={{ title: "" }} />
      <Stack.Screen name="poultry" options={{ title: "Aviculture" }} />
      <Stack.Screen name="pigs" options={{ title: "Porcs" }} />
      <Stack.Screen name="agriculture" options={{ title: "Agriculture" }} />
      <Stack.Screen name="notifications" options={{ title: "Notifications" }} />
      <Stack.Screen name="chat/index" options={{ title: "Chat équipe" }} />
      <Stack.Screen name="chat/[id]" options={{ title: "" }} />
      <Stack.Screen name="tasks" options={{ title: "Mes tâches" }} />
      <Stack.Screen name="daily-work/index" options={{ title: "Travail du jour" }} />
      <Stack.Screen name="daily-work/[runId]" options={{ title: "Liste" }} />
      <Stack.Screen name="fleet" options={{ title: "Mon véhicule / engin" }} />
      <Stack.Screen name="me/schedule" options={{ title: "Mon planning" }} />
      <Stack.Screen name="me/attendance" options={{ title: "Mes présences" }} />
      <Stack.Screen name="me/leave" options={{ title: "Mes congés" }} />
      <Stack.Screen name="me/payslips" options={{ title: "Mes fiches de paie" }} />
      <Stack.Screen name="me/contracts" options={{ title: "Mes contrats" }} />
      <Stack.Screen name="me/performance" options={{ title: "Ma performance" }} />
      <Stack.Screen name="me/trainings" options={{ title: "Mes formations" }} />
      <Stack.Screen name="me/account" options={{ title: "Mon compte" }} />
      <Stack.Screen name="me/training/[id]" options={{ title: "Formation" }} />
      <Stack.Screen name="[org]/patrol-scan/[code]" options={{ title: "Ronde" }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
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
    </SafeAreaProvider>
  );
}
