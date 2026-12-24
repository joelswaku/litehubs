import { useCallback, useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { ApiError, useAuth } from "@/lib/auth";
import { cached, useOutbox } from "@/lib/outbox";
import { COLORS } from "@/lib/config";
import { EMPLOYEE_PAGES } from "@/lib/pages";
import { useDeviceMode } from "@/lib/device-mode";
import { Banner, styles } from "@/components/ui";
import { useLayout } from "@/lib/layout";

export default function Home() {
  const { user, api, org, can, orgSlug } = useAuth();
  const { online, pending, failed, flush } = useOutbox();
  const router = useRouter();
  const { mode } = useDeviceMode();
  const [employee, setEmployee] = useState<boolean | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const layout = useLayout();
  const gap = 10;
  const tileWidth = `${(100 - (layout.columns - 1) * 2) / layout.columns}%` as const;

  const load = useCallback(async () => {
    try {
      await cached(`my-account.${orgSlug}`, () => api("GET", org("my-account")));
      setEmployee(true);
    } catch (error) {
      if (error instanceof ApiError && (error.status === 403 || error.status === 404)) setEmployee(false);
    }
  }, [api, org, orgSlug]);
  useEffect(() => { void load(); }, [load]);

  const pages = EMPLOYEE_PAGES.filter((page) =>
    (page.area === "both" || (mode === "service" ? page.area === "work" : page.area === "personal")) &&
    (!page.employee || employee !== false) && (!page.permission || page.permission.some((code) => can(code))),
  );
  const patrol = mode === "service" && (can("patrols.scan") || can("patrols.manage"));
  const firstName = (user?.fullName ?? "").split(" ")[0];

  return (
    <ScrollView
      contentContainerStyle={[{ padding: 16, gap: 14, paddingBottom: 40 }, layout.content]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await Promise.all([load(), flush()]); setRefreshing(false); }} />}
    >
      <View>
        <Text style={styles.h1}>Bonjour {firstName}</Text>
        <Text style={styles.soft}>{user?.activeOrganization?.displayName}</Text>
      </View>
      {!online ? (
        <Banner tone="warn">
          <Text style={{ color: COLORS.warn, fontWeight: "700" }}>Pas de réseau</Text>
          <Text style={{ color: COLORS.ink, marginTop: 2 }}>LiteHubs fonctionne seulement avec du réseau : rien ne peut être enregistré pour l’instant.</Text>
        </Banner>
      ) : null}
      {pending.length || failed.length ? (
        <Pressable onPress={() => router.push("/profile")}>
          <Banner tone={failed.length ? "bad" : "info"}>
            <Text style={{ fontWeight: "700", color: COLORS.ink }}>
              {pending.length ? `${pending.length} élément(s) en attente d’envoi` : ""}{pending.length && failed.length ? " · " : ""}{failed.length ? `${failed.length} refusé(s)` : ""}
            </Text>
          </Banner>
        </Pressable>
      ) : null}
      {patrol ? (
        <Pressable onPress={() => router.push("/patrol")} style={({ pressed }) => [{ backgroundColor: COLORS.brand, borderRadius: 20, padding: 18, flexDirection: "row", alignItems: "center", gap: 14, opacity: pressed ? 0.9 : 1 }]}>
          <Ionicons name="shield-checkmark" size={34} color="#fff" />
          <View style={{ flex: 1 }}>
            <Text style={{ color: "#fff", fontSize: 19, fontWeight: "800" }}>Ma ronde</Text>
            <Text style={{ color: "#e5f3e9" }}>Scanner les points de contrôle</Text>
          </View>
          <Ionicons name="chevron-forward" size={22} color="#fff" />
        </Pressable>
      ) : null}
      <Text style={styles.h2}>{mode === "service" ? "Travail" : "Mon espace"}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: "2%", rowGap: gap }}>
        {pages.map((page) => (
          <Pressable
            key={page.path}
            onPress={() => (page.native ? router.push(page.native as never) : router.push({ pathname: "/web", params: { path: page.path, title: page.title } }))}
            style={({ pressed }) => [{ width: tileWidth, backgroundColor: COLORS.card, borderRadius: 16, borderWidth: 1, borderColor: COLORS.line, padding: 14, gap: 8, opacity: pressed ? 0.85 : 1 }]}
          >
            <Ionicons name={page.icon as never} size={26} color={COLORS.brand} />
            <Text style={{ fontSize: 15, fontWeight: "700", color: COLORS.ink }}>{page.title}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={[styles.soft, { fontSize: 12 }]}>{mode === "service" ? "Appareil de l’entreprise : outils de travail." : "Mon téléphone : mes informations personnelles."} Changer dans Profil.</Text>
    </ScrollView>
  );
}
