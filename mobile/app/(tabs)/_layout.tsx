import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "@/lib/auth";
import { COLORS } from "@/lib/config";
import { useDeviceMode } from "@/lib/device-mode";

export default function TabsLayout() {
  const { can } = useAuth();
  const { mode } = useDeviceMode();
  const patrol = mode === "service" && (can("patrols.scan") || can("patrols.manage"));
  return (
    <Tabs screenOptions={{ tabBarActiveTintColor: COLORS.brand, headerTitleStyle: { fontWeight: "800" }, tabBarLabelStyle: { fontSize: 12, fontWeight: "600" } }}>
      <Tabs.Screen name="index" options={{ title: "Accueil", tabBarIcon: ({ color, size }) => <Ionicons name="home-outline" color={color} size={size} /> }} />
      <Tabs.Screen name="patrol" options={{ title: "Ma ronde", href: patrol ? undefined : null, tabBarIcon: ({ color, size }) => <Ionicons name="shield-checkmark-outline" color={color} size={size} /> }} />
      <Tabs.Screen name="profile" options={{ title: "Profil", tabBarIcon: ({ color, size }) => <Ionicons name="person-outline" color={color} size={size} /> }} />
    </Tabs>
  );
}
