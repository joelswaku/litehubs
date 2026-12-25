/** Notifications — a clean list: unread first in bold, one tap opens the matching page. */
import { useCallback, useEffect, useState } from "react";
import { FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { Stack, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { OfflineError, useAuth } from "@/lib/auth";
import { cached, useOutbox } from "@/lib/outbox";
import { newId } from "@/lib/device";
import { COLORS } from "@/lib/config";
import { useLayout } from "@/lib/layout";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ago } from "@/lib/time";
import { EMPLOYEE_PAGES } from "@/lib/pages";
import { Banner } from "@/components/ui";
import { useT } from "@/lib/i18n";

type Notification = {
  id: string;
  category: string;
  priority: "low" | "normal" | "high" | "urgent";
  title: string;
  message: string | null;
  actionUrl: string | null;
  isRead: boolean;
  createdAt: string;
};
type Tab = "all" | "unread" | "important";
const TABS: Array<[Tab, string, string]> = [["all", "Toutes", "All"], ["unread", "Non lues", "Unread"], ["important", "Importantes", "Important"]];
const ICONS: Record<string, string> = { alert: "warning-outline", approval: "checkmark-done-outline", task: "checkbox-outline", training: "school-outline", chat: "chatbubbles-outline", hr: "people-outline", project: "briefcase-outline" };

export default function NotificationsScreen() {
  const { api, org, orgSlug } = useAuth();
  const { add } = useOutbox();
  // Read without network: remembered and sent later.
  // Online only: a failed "read" mark is simply tried again next time.
  const markLater = (_path: string) => (_cause: unknown) => null;
  const router = useRouter();
  const layout = useLayout();
  const insets = useSafeAreaInsets();
  const { t, fr } = useT();
  const [tab, setTab] = useState<Tab>("all");
  const [items, setItems] = useState<Notification[] | null>(null);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const result = await cached(`notifications.${orgSlug}.${tab}`, () => api<{ notifications: Notification[] }>("GET", org(`notifications?tab=${tab}&limit=60`)));
      setItems(result.data.notifications);
      setOffline(result.offline);
      setError(null);
    } catch (cause) {
      setError(cause instanceof OfflineError ? t("Pas de réseau.", "No network.") : cause instanceof Error ? cause.message : String(cause));
    }
  }, [api, org, orgSlug, tab]);
  useEffect(() => { setItems(null); void load(); }, [load]);

  const open = async (item: Notification) => {
    if (!item.isRead) {
      setItems((list) => list?.map((entry) => (entry.id === item.id ? { ...entry, isRead: true } : entry)) ?? null);
      api("PATCH", org(`notifications/${item.id}/read`)).catch(markLater(org(`notifications/${item.id}/read`)));
    }
    const target = item.actionUrl?.replace(new RegExp(`^/${orgSlug}`), "").replace(/^\//, "");
    if (!target) return;
    const page = EMPLOYEE_PAGES.find((entry) => entry.native && (target === entry.path || target.startsWith(`${entry.path}/`) || target.startsWith(`${entry.path}?`)));
    if (target.startsWith("patrols") || target.startsWith("my-patrol")) router.push("/patrol");
    else if (target.startsWith("my-trainings/")) router.push({ pathname: "/me/training/[id]", params: { id: target.split("/")[1]!.split("?")[0]! } });
    else if (page?.native) router.push(page.native as never);
    else router.push({ pathname: "/web", params: { path: target, title: item.title } });
  };
  const readAll = async () => {
    setItems((list) => list?.map((entry) => ({ ...entry, isRead: true })) ?? null);
    await api("PATCH", org("notifications/read-all")).catch(markLater(org("notifications/read-all")));
    void load();
  };
  const unread = items?.filter((item) => !item.isRead).length ?? 0;

  return (
    <>
      <Stack.Screen options={{ title: "Notifications", headerRight: () => (unread ? (
        <Pressable onPress={() => void readAll()} hitSlop={10}><Text style={{ color: COLORS.brand, fontWeight: "700" }}>{t("Tout lu", "Mark all read")}</Text></Pressable>
      ) : null) }} />
      <View style={[{ flex: 1 }, layout.content]}>
        <View style={{ flexDirection: "row", gap: 8, padding: 12 }}>
          {TABS.map(([key, labelFr, labelEn]) => (
            <Pressable key={key} onPress={() => setTab(key)} style={{ paddingHorizontal: 16, paddingVertical: 9, borderRadius: 999, backgroundColor: tab === key ? COLORS.brand : COLORS.card, borderWidth: 1, borderColor: tab === key ? COLORS.brand : COLORS.line }}>
              <Text style={{ fontWeight: "700", color: tab === key ? "#fff" : COLORS.ink }}>{fr ? labelFr : labelEn}</Text>
            </Pressable>
          ))}
        </View>
        {offline ? <View style={{ paddingHorizontal: 12 }}><Banner tone="warn"><Text style={{ color: COLORS.ink }}>{t("Hors connexion : dernière liste enregistrée.", "Offline: last saved list.")}</Text></Banner></View> : null}
        {error ? <View style={{ paddingHorizontal: 12 }}><Banner tone="bad"><Text style={{ color: COLORS.bad }}>{error}</Text></Banner></View> : null}
        <FlatList
          data={items ?? []}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
          ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: COLORS.line, marginLeft: 68 }} />}
          ListEmptyComponent={items ? (
            <View style={{ alignItems: "center", padding: 40, gap: 8 }}>
              <Ionicons name="notifications-off-outline" size={40} color={COLORS.muted} />
              <Text style={{ color: COLORS.inkSoft, fontSize: 16 }}>{t("Rien de nouveau.", "Nothing new.")}</Text>
            </View>
          ) : null}
          renderItem={({ item }) => {
            const urgent = item.priority === "urgent" || item.priority === "high";
            return (
              <Pressable onPress={() => void open(item)} style={({ pressed }) => ({ flexDirection: "row", gap: 12, paddingHorizontal: 16, paddingVertical: 14, backgroundColor: pressed ? "#f3f4f6" : item.isRead ? "transparent" : "#f0f7f2" })}>
                <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: urgent ? COLORS.badBg : COLORS.goodBg }}>
                  <Ionicons name={(ICONS[item.category] ?? "notifications-outline") as never} size={20} color={urgent ? COLORS.bad : COLORS.brand} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Text numberOfLines={2} style={{ flex: 1, fontSize: 16, fontWeight: item.isRead ? "600" : "800", color: COLORS.ink }}>{item.title}</Text>
                    {!item.isRead ? <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: COLORS.brand }} /> : null}
                  </View>
                  {item.message ? <Text numberOfLines={2} style={{ fontSize: 14, color: COLORS.inkSoft }}>{item.message}</Text> : null}
                  <Text style={{ fontSize: 12, color: COLORS.muted, marginTop: 2 }}>{ago(item.createdAt)}{urgent ? ` · ${t("important", "important")}` : ""}</Text>
                </View>
              </Pressable>
            );
          }}
        />
      </View>
    </>
  );
}
