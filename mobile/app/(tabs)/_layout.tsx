import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "@/lib/auth";
import { COLORS } from "@/lib/config";
import { useDeviceMode } from "@/lib/device-mode";
import { useT } from "@/lib/i18n";

export default function TabsLayout() {
  const { can } = useAuth();
  const { mode } = useDeviceMode();
  const { t } = useT();
  const patrol = mode === "service" && (can("patrols.scan") || can("patrols.manage"));
  return (
    <Tabs screenOptions={{ tabBarActiveTintColor: COLORS.brand, headerTitleStyle: { fontWeight: "800" }, tabBarLabelStyle: { fontSize: 12, fontWeight: "600" } }}>
      <Tabs.Screen name="index" options={{ title: t("Accueil", "Home"), tabBarIcon: ({ color, size }) => <Ionicons name="home-outline" color={color} size={size} /> }} />
      <Tabs.Screen name="patrol" options={{ title: t("Ma ronde", "My patrol"), href: patrol ? undefined : null, tabBarIcon: ({ color, size }) => <Ionicons name="shield-checkmark-outline" color={color} size={size} /> }} />
      <Tabs.Screen name="profile" options={{ title: t("Profil", "Profile"), tabBarIcon: ({ color, size }) => <Ionicons name="person-outline" color={color} size={size} /> }} />
    </Tabs>
  );
}
