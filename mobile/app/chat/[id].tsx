/** One conversation, WhatsApp-style: newest at the bottom, checks for new messages every few seconds. */
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, Text, TextInput, View } from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { OfflineError, useAuth } from "@/lib/auth";
import { COLORS } from "@/lib/config";
import { useLayout } from "@/lib/layout";
import { useKeyboardHeight } from "@/lib/keyboard";
import { clock, dayLabel } from "@/lib/time";
import { newId } from "@/lib/device";
import { cached, useOutbox } from "@/lib/outbox";
import { keys } from "@/lib/prefetch";
import { useT } from "@/lib/i18n";

type Message = {
  id: string;
  author: { id: string; name: string } | null;
  body: string | null;
  deleted: boolean;
  isAnnouncement: boolean;
  file: { name: string; mimeType: string; size: number } | null;
  createdAt: string;
  mine: boolean;
};
type Thread = { conversation: { composer: { canWrite: boolean; reason: string | null } }; messages: Message[]; hasMore: boolean };

export default function Conversation() {
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();
  const { api, org, orgSlug } = useAuth();
  const { add, pending } = useOutbox();
  const [offline, setOffline] = useState(false);
  const layout = useLayout();
  const insets = useSafeAreaInsets();
  const { t } = useT();
  const keyboard = useKeyboardHeight();
  const bottom = keyboard > 0 ? keyboard : insets.bottom;
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [canWrite, setCanWrite] = useState(true);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef<string | null>(null);

  const merge = (incoming: Message[]) => {
    setMessages((current) => {
      const map = new Map((current ?? []).map((message) => [message.id, message]));
      for (const message of incoming) map.set(message.id, message);
      const list = [...map.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      latest.current = list.at(-1)?.createdAt ?? latest.current;
      return list;
    });
  };
  const load = useCallback(async (newer = false) => {
    try {
      const query = newer && latest.current ? `?after=${encodeURIComponent(latest.current)}` : "";
      const fetchThread = () => api<Thread>("GET", org(`chat/conversations/${id}/messages${query}`));
      // The full thread is kept on the phone; "newer" polls are not.
      const outcome = newer ? { data: await fetchThread(), offline: false } : await cached(keys.chatThread(orgSlug ?? "", String(id)), fetchThread);
      const result = outcome.data;
      setOffline(outcome.offline);
      setCanWrite(result.conversation.composer.canWrite);
      merge(result.messages);
      setError(null);
    } catch (cause) {
      if (!newer) setError(cause instanceof OfflineError ? t("Pas de réseau.", "No network.") : cause instanceof Error ? cause.message : String(cause));
    }
  }, [api, org, orgSlug, id]);
  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(true), 5000);
    return () => clearInterval(timer);
  }, [load]);

  const send = async () => {
    const body = text.trim();
    if (!body) return;
    setSending(true);
    const sendKey = newId();
    try {
      await api("POST", org(`chat/conversations/${id}/messages`), { body }, { idempotencyKey: sendKey });
      setText("");
      await load(true);
    } catch (cause) {
      if (cause instanceof OfflineError) { setError(t("Pas de réseau : message non envoyé. Réessayez quand le réseau revient.", "No network: message not sent. Try again when the network is back.")); return; } else setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSending(false);
    }
  };

  const waiting: Message[] = pending.filter((item) => item.path === org(`chat/conversations/${id}/messages`)).map((item) => ({
    id: `pending-${item.id}`, author: null, body: String(item.body.body ?? ""), deleted: false, isAnnouncement: false, file: null, createdAt: item.createdAt, mine: true,
  }));
  const list = [...(messages ?? []), ...waiting].reverse();
  return (
    <View style={{ flex: 1, backgroundColor: "#efeae2", paddingBottom: bottom }}>
      <Stack.Screen options={{ title: String(title ?? t("Discussion", "Conversation")) }} />
      {messages === null && !error ? <ActivityIndicator style={{ marginTop: 40 }} color={COLORS.brand} /> : null}
      <FlatList
        inverted
        data={list}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[{ padding: 12, gap: 6 }, layout.content]}
        renderItem={({ item, index }) => {
          const older = list[index + 1];
          const newDay = !older || dayLabel(older.createdAt) !== dayLabel(item.createdAt);
          const sameAuthor = older && !newDay && older.author?.id === item.author?.id;
          return (
            <View>
              {newDay ? <Text style={{ alignSelf: "center", backgroundColor: "#ffffffcc", color: COLORS.inkSoft, fontSize: 12, fontWeight: "700", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, marginVertical: 8 }}>{dayLabel(item.createdAt)}</Text> : null}
              <View style={{ alignSelf: item.mine ? "flex-end" : "flex-start", maxWidth: "82%", backgroundColor: item.isAnnouncement ? "#fef3c7" : item.mine ? "#d9fdd3" : "#fff", borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8, marginTop: sameAuthor ? 0 : 4 }}>
                {!item.mine && !sameAuthor && item.author ? <Text style={{ fontSize: 13, fontWeight: "800", color: COLORS.brand, marginBottom: 2 }}>{item.author.name}</Text> : null}
                {item.isAnnouncement ? <Text style={{ fontSize: 12, fontWeight: "800", color: COLORS.warn }}>📣 Annonce</Text> : null}
                {item.deleted ? <Text style={{ fontStyle: "italic", color: COLORS.muted }}>{t("Message supprimé", "Message deleted")}</Text> : null}
                {item.body ? <Text style={{ fontSize: 16, color: COLORS.ink }}>{item.body}</Text> : null}
                {item.file ? <Text style={{ fontSize: 14, color: COLORS.inkSoft, marginTop: 2 }}>📎 {item.file.name}</Text> : null}
                <Text style={{ fontSize: 11, color: COLORS.muted, alignSelf: "flex-end", marginTop: 2 }}>{clock(item.createdAt)}{item.id.startsWith("pending-") ? t(" · ⏳ en attente de réseau", " · ⏳ waiting for network") : ""}</Text>
              </View>
            </View>
          );
        }}
        ListFooterComponent={messages && !messages.length ? <Text style={{ textAlign: "center", color: COLORS.inkSoft, marginVertical: 24 }}>{t("Aucun message. Écrivez le premier.", "No messages. Write the first one.")}</Text> : null}
      />
      {offline ? <Text style={{ color: COLORS.inkSoft, textAlign: "center", padding: 6, backgroundColor: "#fef3c7" }}>{t("Hors connexion : derniers messages enregistrés. Vos messages partiront au retour du réseau.", "Offline: last saved messages. Your messages will be sent when the network is back.")}</Text> : null}
      {error ? <Text style={{ color: COLORS.bad, textAlign: "center", padding: 6 }}>{error}</Text> : null}
      {canWrite ? (
        <View style={[{ flexDirection: "row", alignItems: "flex-end", gap: 8, padding: 8, paddingBottom: 8 }, layout.content]}>
          <TextInput value={text} onChangeText={setText} placeholder="Message" multiline style={{ flex: 1, maxHeight: 140, minHeight: 48, backgroundColor: "#fff", borderRadius: 24, paddingHorizontal: 18, paddingTop: 13, paddingBottom: 13, fontSize: 16, color: COLORS.ink }} />
          <Pressable onPress={() => void send()} disabled={sending || !text.trim()} style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: text.trim() ? COLORS.brand : COLORS.muted, alignItems: "center", justifyContent: "center" }}>
            {sending ? <ActivityIndicator color="#fff" /> : <Ionicons name="send" size={20} color="#fff" />}
          </Pressable>
        </View>
      ) : (
        <Text style={{ textAlign: "center", padding: 14, paddingBottom: 14, color: COLORS.inkSoft, backgroundColor: "#fff" }}>{t("Seule la direction peut écrire ici.", "Only management can write here.")}</Text>
      )}
    </View>
  );
}
