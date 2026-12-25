/** Chat équipe — the team room, the private line to management, and (for management) the private threads. */
import { useCallback, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { Stack, useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { OfflineError, useAuth } from "@/lib/auth";
import { cached } from "@/lib/outbox";
import { COLORS } from "@/lib/config";
import { useLayout } from "@/lib/layout";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ago } from "@/lib/time";
import { Banner, styles } from "@/components/ui";
import { useT } from "@/lib/i18n";

type Overview = {
  me: { canReadDirection: boolean; blocked: boolean; directionLabel: string };
  team: { id: string; unread: number } | null;
  myDirection: { id: string; unread: number } | null;
  threads: Array<{ id: string; employee: { id: string; name: string }; lastMessageAt: string | null; preview: string; unread: number }>;
  members: Array<{ id: string; name: string }>;
};

function Row({ icon, title, subtitle, unread, onPress, color = COLORS.brand }: { icon: string; title: string; subtitle?: string; unread?: number; onPress: () => void; color?: string }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 14, padding: 14, borderRadius: 18, backgroundColor: pressed ? "#eef2ee" : COLORS.card, borderWidth: 1, borderColor: COLORS.line })}>
      <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: color, alignItems: "center", justifyContent: "center" }}>
        <Ionicons name={icon as never} size={24} color="#fff" />
      </View>
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ fontSize: 17, fontWeight: "800", color: COLORS.ink }}>{title}</Text>
        {subtitle ? <Text numberOfLines={1} style={{ fontSize: 14, color: COLORS.inkSoft }}>{subtitle}</Text> : null}
      </View>
      {unread ? (
        <View style={{ minWidth: 26, height: 26, borderRadius: 13, backgroundColor: COLORS.brand, alignItems: "center", justifyContent: "center", paddingHorizontal: 7 }}>
          <Text style={{ color: "#fff", fontWeight: "800", fontSize: 13 }}>{unread > 99 ? "99+" : unread}</Text>
        </View>
      ) : <Ionicons name="chevron-forward" size={20} color={COLORS.muted} />}
    </Pressable>
  );
}

export default function ChatList() {
  const { api, org, orgSlug } = useAuth();
  const router = useRouter();
  const layout = useLayout();
  const insets = useSafeAreaInsets();
  const { t } = useT();
  const [data, setData] = useState<Overview | null>(null);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);

  const load = useCallback(async () => {
    try {
      const result = await cached(`chat.${orgSlug}`, () => api<Overview>("GET", org("chat")));
      setData(result.data);
      setOffline(result.offline);
      setError(null);
    } catch (cause) {
      setError(cause instanceof OfflineError ? t("Pas de réseau.", "No network.") : cause instanceof Error ? cause.message : String(cause));
    }
  }, [api, org, orgSlug]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const openDirection = async (memberId?: string) => {
    try {
      const { id } = await api<{ id: string }>("POST", org("chat/direction"), memberId ? { memberId } : {});
      router.push({ pathname: "/chat/[id]", params: { id, title: memberId ? data?.members.find((m) => m.id === memberId)?.name ?? t("Message", "Message") : data?.me.directionLabel ?? t("Direction", "Management") } });
    } catch (cause) {
      setError(cause instanceof OfflineError ? t("Pas de réseau.", "No network.") : cause instanceof Error ? cause.message : String(cause));
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: t("Chat équipe", "Team chat") }} />
      <ScrollView contentContainerStyle={[{ padding: 16, gap: 12, paddingBottom: insets.bottom + 40 }, layout.content]} refreshControl={<RefreshControl refreshing={false} onRefresh={() => void load()} />}>
        {offline ? <Banner tone="warn"><Text style={{ color: COLORS.ink }}>{t("Hors connexion : les messages s’afficheront au retour du réseau.", "Offline: messages will appear when the network is back.")}</Text></Banner> : null}
        {error ? <Banner tone="bad"><Text style={{ color: COLORS.bad }}>{error}</Text></Banner> : null}
        {data?.team ? <Row icon="people" title={t("Équipe · tout le monde", "Team · everyone")} subtitle={t("Tous les employés", "All employees")} unread={data.team.unread} onPress={() => router.push({ pathname: "/chat/[id]", params: { id: data.team!.id, title: t("Équipe", "Team") } })} /> : null}
        {data && !data.me.canReadDirection ? (
          <Row icon="lock-closed" color="#1f2937" title={data.me.directionLabel || t("Direction", "Management")} subtitle={t("Message privé, en toute discrétion", "Private message, in confidence")} unread={data.myDirection?.unread} onPress={() => (data.myDirection ? router.push({ pathname: "/chat/[id]", params: { id: data.myDirection.id, title: data.me.directionLabel } }) : void openDirection())} />
        ) : null}
        {data?.me.canReadDirection ? (
          <>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 8 }}>
              <Text style={styles.h2}>{t("Messages privés", "Private messages")}</Text>
              <Pressable onPress={() => setPicking(!picking)}><Text style={{ color: COLORS.brand, fontWeight: "800" }}>{picking ? t("Fermer", "Close") : t("+ Nouveau", "+ New")}</Text></Pressable>
            </View>
            {picking ? data.members.map((member) => (
              <Pressable key={member.id} onPress={() => { setPicking(false); void openDirection(member.id); }} style={{ padding: 14, borderRadius: 14, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.line }}>
                <Text style={{ fontWeight: "700", color: COLORS.ink }}>{member.name}</Text>
              </Pressable>
            )) : null}
            {!picking && !data.threads.length ? <Text style={styles.soft}>{t("Aucun message privé pour l’instant.", "No private messages yet.")}</Text> : null}
            {!picking ? data.threads.map((thread) => (
              <Row key={thread.id} icon="person" color="#4b5563" title={thread.employee.name} subtitle={`${thread.preview}${thread.lastMessageAt ? ` · ${ago(thread.lastMessageAt)}` : ""}`} unread={thread.unread}
                onPress={() => router.push({ pathname: "/chat/[id]", params: { id: thread.id, title: thread.employee.name } })} />
            )) : null}
          </>
        ) : null}
      </ScrollView>
    </>
  );
}
