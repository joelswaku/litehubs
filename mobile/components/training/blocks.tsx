/**
 * Native lesson components — the same 36 block types as the website player,
 * drawn for the phone. Progress goes to the same API, so the web and the app
 * show the same completion.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Image, Linking, Modal, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useVideoPlayer, VideoView } from "expo-video";
import { COLORS } from "@/lib/config";
import { styles } from "@/components/ui";
import { RichText } from "./rich-text";
import { tr } from "@/lib/i18n";

export type Block = {
  id: string;
  type: string;
  title?: string | null;
  content: Record<string, unknown>;
  documentId?: string | null;
  externalUrl?: string | null;
  captions?: string | null;
  transcript?: string | null;
  minimumWatchedPercent: number;
  isRequired: boolean;
  progress: { openedAt?: string | null; completedAt?: string | null; acknowledgedAt?: string | null; checklistState?: unknown; responseText?: string | null; watchedSeconds?: number | null; videoPositionSeconds?: number | null };
};
export type QuizResult = { score?: number | null; passingScore?: number | null; passed?: boolean | null; awaitingGrading?: boolean };
export type Interaction = { correct: boolean; details: Record<string, boolean>; outcome?: string; feedback?: string | null };
export type Ctx = {
  primary: string;
  accent: string;
  readOnly: boolean;
  courseQuizPassed: boolean;
  headers: Record<string, string>;
  /** Protected file of the block (or another picture it uses). */
  media: (block: Block, documentId?: string | null) => string | null;
  progress: (block: Block, body: Record<string, unknown>) => Promise<{ interaction?: Interaction | null } | null>;
  quiz: (block: Block, answers: unknown[]) => Promise<QuizResult | null>;
  /** Opens a protected document (PDF…) in the phone's viewer. */
  openFile: (block: Block) => void;
};

type Row = Record<string, unknown>;
const rows = (value: unknown): Row[] => (Array.isArray(value) ? value.filter((item): item is Row => Boolean(item) && typeof item === "object") : []);
const str = (value: unknown) => (value === null || value === undefined ? "" : String(value));

export const PASSIVE = new Set(["heading", "text", "image", "document", "file", "link", "callout", "banner", "quote", "gallery", "divider", "accordion", "tabs", "flashcards", "hotspot", "diagram", "section"]);
const COMPLETABLE = new Set(["flashcards", "accordion", "tabs", "hotspot"]);
export const isPassive = (block: Block) => PASSIVE.has(block.type) && !(COMPLETABLE.has(block.type) && block.content?.requireCompletion === true);
export const blockDone = (block: Block, courseQuizPassed: boolean) =>
  isPassive(block) ||
  (!block.isRequired && block.content?.requireCompletion !== true) ||
  (block.type === "acknowledgment" ? Boolean(block.progress.acknowledgedAt) : Boolean(block.progress.completedAt) || (block.type === "quiz" && courseQuizPassed));

function Title({ children }: { children?: string | null }) {
  return children ? <Text style={{ fontSize: 21, fontWeight: "800", color: COLORS.ink, marginBottom: 10 }}>{children}</Text> : null;
}
function Done({ text }: { text?: string }) {
  text = text ?? tr("Terminé", "Done");
  return <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 10 }}><Ionicons name="checkmark-circle" size={20} color={COLORS.good} /><Text style={{ color: COLORS.good, fontWeight: "800" }}>{text}</Text></View>;
}
function Action({ title, onPress, color, disabled, busy, icon = "checkmark" }: { title: string; onPress: () => void; color: string; disabled?: boolean; busy?: boolean; icon?: string }) {
  return (
    <Pressable disabled={disabled || busy} onPress={onPress} style={{ marginTop: 12, minHeight: 50, borderRadius: 999, paddingHorizontal: 22, backgroundColor: color, opacity: disabled ? 0.4 : 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, alignSelf: "flex-start" }}>
      <Ionicons name={icon as never} size={18} color="#fff" />
      <Text style={{ color: "#fff", fontWeight: "800", fontSize: 16 }}>{busy ? "…" : title}</Text>
    </Pressable>
  );
}

/** Picture from the API: keeps its own proportions. */
function Picture({ uri, headers, rounded = 16, maxHeight, onLoad }: { uri: string; headers: Record<string, string>; rounded?: number; maxHeight?: number; onLoad?: () => void }) {
  const [ratio, setRatio] = useState(16 / 9);
  return (
    <Image source={{ uri, headers }} resizeMode="cover" onLoad={(event) => { const { width, height } = event.nativeEvent.source; if (width && height) setRatio(width / height); onLoad?.(); }}
      style={{ width: "100%", aspectRatio: ratio, maxHeight, borderRadius: rounded, backgroundColor: "#e5e7eb" }} />
  );
}

/** "J'ai compris" once every card / tab / point was opened (components set as an activity). */
function SeenAll({ block, seen, total, ctx, verb }: { block: Block; seen: number; total: number; ctx: Ctx; verb: string }) {
  const [busy, setBusy] = useState(false);
  if (block.content.requireCompletion !== true || !total) return null;
  if (block.progress.completedAt) return <Done />;
  return (
    <View style={{ marginTop: 10 }}>
      <Text style={styles.soft}>{verb}{tr(" : ", ": ")}{Math.min(seen, total)}/{total}{seen < total ? tr(" · ouvrez tout pour continuer", " · open everything to continue") : ""}</Text>
      <Action title={tr("J’ai compris", "I understand")} color={ctx.primary} disabled={seen < total || ctx.readOnly} busy={busy} onPress={async () => { setBusy(true); await ctx.progress(block, { action: "confirm" }); setBusy(false); }} />
    </View>
  );
}

/* ------------------------------------------------------------ presentation */

function Heading({ block, ctx }: { block: Block; ctx: Ctx }) {
  const body = str(block.content.body ?? block.content.text);
  return (
    <View style={{ backgroundColor: ctx.primary, borderRadius: 20, paddingVertical: 32, paddingHorizontal: 20, alignItems: "center" }}>
      <Text style={{ color: "#fff", fontSize: 26, fontWeight: "800", textAlign: "center" }}>{body || block.title}</Text>
      {body && block.title && block.title !== body ? <Text style={{ color: "rgba(255,255,255,.85)", marginTop: 8, textAlign: "center" }}>{block.title}</Text> : null}
    </View>
  );
}
function Banner({ block, ctx }: { block: Block; ctx: Ctx }) {
  const url = str(block.content.backgroundDocumentId) ? ctx.media(block, str(block.content.backgroundDocumentId)) : block.documentId ? ctx.media(block) : null;
  return (
    <View style={{ borderRadius: 20, overflow: "hidden", minHeight: 220, justifyContent: "center", backgroundColor: ctx.primary }}>
      {url ? <Image source={{ uri: url, headers: ctx.headers }} style={{ position: "absolute", width: "100%", height: "100%" }} resizeMode="cover" /> : null}
      {url ? <View style={{ position: "absolute", width: "100%", height: "100%", backgroundColor: "rgba(0,0,0,.5)" }} /> : null}
      <View style={{ padding: 24 }}>
        <Text style={{ color: "#fff", fontSize: 26, fontWeight: "800", textAlign: "center" }}>{str(block.content.body) || block.title}</Text>
        {str(block.content.subtitle) ? <Text style={{ color: "rgba(255,255,255,.88)", marginTop: 10, fontSize: 16, textAlign: "center" }}>{str(block.content.subtitle)}</Text> : null}
      </View>
    </View>
  );
}
function Quote({ block, ctx }: { block: Block; ctx: Ctx }) {
  return (
    <View style={{ alignItems: "center", paddingVertical: 12 }}>
      <Ionicons name="chatbox-ellipses" size={34} color={ctx.accent} />
      <Text style={{ fontSize: 22, fontWeight: "600", color: COLORS.ink, textAlign: "center", marginTop: 10, lineHeight: 30 }}>{str(block.content.body)}</Text>
      {str(block.content.author) ? <Text style={{ marginTop: 10, fontSize: 12, fontWeight: "800", letterSpacing: 2, color: COLORS.muted, textTransform: "uppercase" }}>{str(block.content.author)}</Text> : null}
    </View>
  );
}
function Callout({ block, ctx }: { block: Block; ctx: Ctx }) {
  return (
    <View style={{ borderLeftWidth: 6, borderLeftColor: ctx.accent, paddingLeft: 16, paddingVertical: 6 }}>
      <Text style={{ fontSize: 12, fontWeight: "800", letterSpacing: 2, color: ctx.primary, textTransform: "uppercase" }}>{block.title ?? "À retenir"}</Text>
      <Text style={{ fontSize: 21, fontWeight: "700", color: COLORS.ink, marginTop: 8, lineHeight: 28 }}>{str(block.content.message ?? block.content.body ?? block.content.text)}</Text>
    </View>
  );
}
function Gallery({ block, ctx }: { block: Block; ctx: Ctx }) {
  const images = rows(block.content.images).filter((image) => str(image.documentId));
  const [open, setOpen] = useState<number | null>(null);
  const { width } = useWindowDimensions();
  if (!images.length) return null;
  const current = open === null ? null : images[open];
  return (
    <View>
      <Title>{block.title}</Title>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {images.map((image, index) => (
          <Pressable key={index} onPress={() => setOpen(index)} style={{ width: images.length === 1 ? "100%" : "48.5%" }}>
            <Image source={{ uri: ctx.media(block, str(image.documentId)) ?? "", headers: ctx.headers }} style={{ width: "100%", aspectRatio: 4 / 3, borderRadius: 12, backgroundColor: "#e5e7eb" }} />
            {str(image.caption) ? <Text style={[styles.soft, { marginTop: 4 }]}>{str(image.caption)}</Text> : null}
          </Pressable>
        ))}
      </View>
      <Modal visible={Boolean(current)} transparent animationType="fade" onRequestClose={() => setOpen(null)}>
        <Pressable onPress={() => setOpen(null)} style={{ flex: 1, backgroundColor: "rgba(0,0,0,.92)", alignItems: "center", justifyContent: "center", padding: 12 }}>
          {current ? <Image source={{ uri: ctx.media(block, str(current.documentId)) ?? "", headers: ctx.headers }} style={{ width: width - 24, height: "75%" }} resizeMode="contain" /> : null}
          {current && str(current.caption) ? <Text style={{ color: "#fff", marginTop: 12, textAlign: "center" }}>{str(current.caption)}</Text> : null}
        </Pressable>
      </Modal>
    </View>
  );
}

/* ----------------------------------------------------------------- explore */

function Accordion({ block, ctx }: { block: Block; ctx: Ctx }) {
  const items = rows(block.content.items);
  const [open, setOpen] = useState<string | null>(null);
  const [seen, setSeen] = useState<Set<string>>(new Set());
  return (
    <View>
      <Title>{block.title}</Title>
      <View style={{ borderWidth: 1, borderColor: COLORS.line, borderRadius: 14, overflow: "hidden", backgroundColor: "#fff" }}>
        {items.map((item, index) => {
          const id = str(item.id) || String(index);
          const active = open === id;
          return (
            <View key={id} style={{ borderTopWidth: index ? 1 : 0, borderTopColor: COLORS.line }}>
              <Pressable onPress={() => { setOpen(active ? null : id); setSeen(new Set(seen).add(id)); }} style={{ flexDirection: "row", alignItems: "center", padding: 16, gap: 10 }}>
                <Text style={{ flex: 1, fontSize: 17, fontWeight: "700", color: COLORS.ink }}>{str(item.title)}</Text>
                <Ionicons name={active ? "chevron-up" : "chevron-down"} size={20} color={ctx.primary} />
              </Pressable>
              {active ? <Text style={{ paddingHorizontal: 16, paddingBottom: 16, fontSize: 16, lineHeight: 24, color: COLORS.inkSoft }}>{str(item.body)}</Text> : null}
            </View>
          );
        })}
      </View>
      <SeenAll block={block} seen={seen.size} total={items.length} ctx={ctx} verb="Ouverts" />
    </View>
  );
}
function Tabs({ block, ctx }: { block: Block; ctx: Ctx }) {
  const items = rows(block.content.items);
  const [index, setIndex] = useState(0);
  const [seen, setSeen] = useState<Set<number>>(new Set([0]));
  const current = items[Math.min(index, items.length - 1)];
  if (!current) return null;
  return (
    <View>
      <Title>{block.title}</Title>
      <View style={{ borderWidth: 1, borderColor: COLORS.line, borderRadius: 14, overflow: "hidden", backgroundColor: "#fff" }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ borderBottomWidth: 1, borderBottomColor: COLORS.line }}>
          {items.map((item, itemIndex) => (
            <Pressable key={itemIndex} onPress={() => { setIndex(itemIndex); setSeen(new Set(seen).add(itemIndex)); }} style={{ paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 3, borderBottomColor: itemIndex === index ? ctx.primary : "transparent" }}>
              <Text style={{ fontWeight: "800", color: itemIndex === index ? COLORS.ink : COLORS.muted, textTransform: "uppercase", fontSize: 13, letterSpacing: 1 }}>{str(item.title)}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <Text style={{ padding: 16, fontSize: 16, lineHeight: 24, color: COLORS.inkSoft }}>{str(current.body)}</Text>
      </View>
      <SeenAll block={block} seen={seen.size} total={items.length} ctx={ctx} verb="Vus" />
    </View>
  );
}
function Flashcards({ block, ctx }: { block: Block; ctx: Ctx }) {
  const cards = rows(block.content.cards);
  const [flipped, setFlipped] = useState<Record<string, boolean>>({});
  const [seen, setSeen] = useState<Set<string>>(new Set());
  return (
    <View>
      <Title>{block.title}</Title>
      <Text style={[styles.h2, { marginBottom: 8 }]}>{tr("Touchez une carte pour la retourner", "Tap a card to flip it")}</Text>
      <View style={{ gap: 10 }}>
        {cards.map((card, index) => {
          const id = str(card.id) || String(index);
          const back = Boolean(flipped[id]);
          return (
            <Pressable key={id} onPress={() => { setFlipped({ ...flipped, [id]: !back }); setSeen(new Set(seen).add(id)); }}
              style={{ minHeight: 150, borderRadius: 18, padding: 18, alignItems: "center", justifyContent: "center", backgroundColor: back ? "#fff" : ctx.primary, borderWidth: back ? 1 : 0, borderColor: COLORS.line }}>
              <Text style={{ fontSize: back ? 17 : 21, fontWeight: back ? "500" : "800", color: back ? COLORS.ink : "#fff", textAlign: "center", lineHeight: back ? 25 : 28 }}>{str(back ? card.back : card.front)}</Text>
              <Ionicons name="sync" size={16} color={back ? COLORS.muted : "rgba(255,255,255,.7)"} style={{ position: "absolute", right: 12, bottom: 10 }} />
            </Pressable>
          );
        })}
      </View>
      <SeenAll block={block} seen={seen.size} total={cards.length} ctx={ctx} verb={tr("Cartes retournées", "Cards flipped")} />
    </View>
  );
}
function Hotspot({ block, ctx }: { block: Block; ctx: Ctx }) {
  const spots = rows(block.content.spots);
  const [active, setActive] = useState<string | null>(null);
  const [seen, setSeen] = useState<Set<string>>(new Set());
  const [ratio, setRatio] = useState(16 / 9);
  const url = str(block.content.imageDocumentId) ? ctx.media(block, str(block.content.imageDocumentId)) : block.documentId ? ctx.media(block) : null;
  if (!url) return null;
  const current = spots.find((spot) => str(spot.id) === active);
  return (
    <View>
      <Title>{block.title}</Title>
      <Text style={[styles.h2, { marginBottom: 8 }]}>Touchez chaque point · {seen.size}/{spots.length}</Text>
      <View style={{ width: "100%", aspectRatio: ratio, borderRadius: 16, overflow: "hidden", backgroundColor: "#e5e7eb" }}>
        <Image source={{ uri: url, headers: ctx.headers }} style={{ width: "100%", height: "100%" }} resizeMode="cover"
          onLoad={(event) => { const { width, height } = event.nativeEvent.source; if (width && height) setRatio(width / height); }} />
        {spots.map((spot, index) => {
          const id = str(spot.id) || String(index);
          return (
            <Pressable key={id} onPress={() => { setActive(active === id ? null : id); setSeen(new Set(seen).add(id)); }} hitSlop={8}
              style={{ position: "absolute", left: `${Number(spot.x ?? 50)}%`, top: `${Number(spot.y ?? 50)}%`, width: 36, height: 36, marginLeft: -18, marginTop: -18, borderRadius: 18, borderWidth: 3, borderColor: "#fff", backgroundColor: seen.has(id) ? ctx.accent : ctx.primary, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ color: "#fff", fontWeight: "900" }}>{index + 1}</Text>
            </Pressable>
          );
        })}
      </View>
      {current ? (
        <View style={{ marginTop: 10, borderLeftWidth: 5, borderLeftColor: ctx.primary, backgroundColor: "#f3f4f6", borderRadius: 12, padding: 14 }}>
          <Text style={{ fontWeight: "800", color: COLORS.ink }}>{str(current.title)}</Text>
          {str(current.body) ? <Text style={{ marginTop: 4, fontSize: 15, lineHeight: 22, color: COLORS.inkSoft }}>{str(current.body)}</Text> : null}
        </View>
      ) : null}
      <SeenAll block={block} seen={seen.size} total={spots.length} ctx={ctx} verb={tr("Points ouverts", "Spots opened")} />
    </View>
  );
}
function Diagram({ block, ctx }: { block: Block; ctx: Ctx }) {
  const nodes = rows(block.content.nodes);
  if (!nodes.length) return null;
  if (str(block.content.layout) === "tree") {
    const children = (parent: string | null) => nodes.filter((node) => (str(node.parentId) || null) === parent);
    const Branch = ({ node, depth }: { node: Row; depth: number }) => (
      <View style={{ marginLeft: depth ? 18 : 0, borderLeftWidth: depth ? 2 : 0, borderLeftColor: ctx.primary, paddingLeft: depth ? 12 : 0, gap: 8, marginTop: depth ? 8 : 0 }}>
        <View style={{ borderRadius: 12, padding: 12, backgroundColor: depth === 0 ? ctx.primary : "#fff", borderWidth: depth === 0 ? 0 : 2, borderColor: ctx.primary }}>
          <Text style={{ fontWeight: "800", color: depth === 0 ? "#fff" : COLORS.ink }}>{str(node.label)}</Text>
          {str(node.detail) ? <Text style={{ fontSize: 13, color: depth === 0 ? "rgba(255,255,255,.85)" : COLORS.inkSoft }}>{str(node.detail)}</Text> : null}
        </View>
        {children(str(node.id)).map((kid) => <Branch key={str(kid.id)} node={kid} depth={depth + 1} />)}
      </View>
    );
    return <View><Title>{block.title}</Title>{children(null).map((root) => <Branch key={str(root.id)} node={root} depth={0} />)}</View>;
  }
  return (
    <View>
      <Title>{block.title}</Title>
      {nodes.map((node, index) => (
        <View key={str(node.id) || index} style={{ alignItems: "center" }}>
          <View style={{ width: "100%", borderRadius: 14, borderWidth: 2, borderColor: ctx.primary, backgroundColor: "#fff", padding: 14, alignItems: "center" }}>
            <Text style={{ fontSize: 11, fontWeight: "900", letterSpacing: 2, color: ctx.primary }}>{String(index + 1).padStart(2, "0")}</Text>
            <Text style={{ fontSize: 17, fontWeight: "700", color: COLORS.ink, textAlign: "center" }}>{str(node.label)}</Text>
            {str(node.detail) ? <Text style={[styles.soft, { textAlign: "center" }]}>{str(node.detail)}</Text> : null}
          </View>
          {index < nodes.length - 1 ? <Ionicons name="arrow-down" size={22} color={ctx.accent} style={{ marginVertical: 4 }} /> : null}
        </View>
      ))}
    </View>
  );
}

/* ---------------------------------------------------------------- practice */

function Verdict({ result }: { result: Interaction }) {
  return (
    <View style={{ marginTop: 12, flexDirection: "row", gap: 8, alignItems: "center", padding: 12, borderRadius: 12, backgroundColor: result.correct ? COLORS.goodBg : COLORS.badBg }}>
      <Ionicons name={result.correct ? "checkmark-circle" : "close-circle"} size={20} color={result.correct ? COLORS.good : COLORS.bad} />
      <Text style={{ flex: 1, fontWeight: "700", color: result.correct ? COLORS.good : COLORS.bad }}>{result.correct ? tr("Correct, bravo.", "Correct, well done.") : tr("Pas tout à fait. Corrigez les éléments en rouge et réessayez.", "Not quite. Fix the items in red and try again.")}</Text>
    </View>
  );
}
const savedResult = (block: Block): Interaction | null => {
  try { return block.progress.responseText ? (JSON.parse(block.progress.responseText)?.result ?? null) : null; } catch { return null; }
};
function Matching({ block, ctx }: { block: Block; ctx: Ctx }) {
  const prompts = rows(block.content.prompts);
  const targets = rows(block.content.targets);
  const [answer, setAnswer] = useState<Record<string, string>>({});
  const [picking, setPicking] = useState<string | null>(null);
  const [result, setResult] = useState<Interaction | null>(savedResult(block));
  const [busy, setBusy] = useState(false);
  const done = Boolean(block.progress.completedAt) || result?.correct;
  const label = (id: string) => str(targets.find((target) => str(target.id) === id)?.label);
  return (
    <View>
      <Title>{block.title}</Title>
      <Text style={[styles.body, { marginBottom: 10, color: COLORS.inkSoft }]}>{str(block.content.instructions) || tr("Associez chaque élément à sa paire.", "Match each item with its pair.")}</Text>
      {prompts.map((prompt) => {
        const id = str(prompt.id);
        const state = result && !result.correct ? result.details[id] : undefined;
        return (
          <View key={id} style={{ borderWidth: 1.5, borderRadius: 14, padding: 12, marginBottom: 8, backgroundColor: "#fff", borderColor: state === false ? COLORS.bad : state === true ? COLORS.good : COLORS.line, gap: 8 }}>
            <Text style={{ fontWeight: "800", color: COLORS.ink, fontSize: 16 }}>{str(prompt.label)}</Text>
            <Pressable disabled={done || ctx.readOnly} onPress={() => setPicking(picking === id ? null : id)} style={{ minHeight: 46, borderRadius: 10, borderWidth: 1, borderColor: COLORS.line, backgroundColor: COLORS.page, paddingHorizontal: 12, flexDirection: "row", alignItems: "center" }}>
              <Text style={{ flex: 1, color: answer[id] ? COLORS.ink : COLORS.muted }}>{answer[id] ? label(answer[id]) : "Choisir…"}</Text>
              <Ionicons name={picking === id ? "chevron-up" : "chevron-down"} size={18} color={COLORS.muted} />
            </Pressable>
            {picking === id ? targets.map((target) => (
              <Pressable key={str(target.id)} onPress={() => { setAnswer({ ...answer, [id]: str(target.id) }); setPicking(null); setResult(null); }} style={{ padding: 12, borderRadius: 10, backgroundColor: answer[id] === str(target.id) ? COLORS.goodBg : "#f9fafb" }}>
                <Text style={{ color: COLORS.ink }}>{str(target.label)}</Text>
              </Pressable>
            )) : null}
          </View>
        );
      })}
      {done ? <Verdict result={{ correct: true, details: {} }} /> : (
        <>
          {result ? <Verdict result={result} /> : null}
          <Action title={tr("Vérifier", "Check")} color={ctx.primary} busy={busy} disabled={ctx.readOnly || Object.keys(answer).length < prompts.length}
            onPress={async () => { setBusy(true); const response = await ctx.progress(block, { action: "interaction", interaction: { pairs: answer } }); setResult(response?.interaction ?? null); setBusy(false); }} />
        </>
      )}
    </View>
  );
}
function Sorting({ block, ctx }: { block: Block; ctx: Ctx }) {
  const [order, setOrder] = useState(() => rows(block.content.items));
  const [result, setResult] = useState<Interaction | null>(savedResult(block));
  const [busy, setBusy] = useState(false);
  const done = Boolean(block.progress.completedAt) || result?.correct;
  const move = (from: number, to: number) => {
    if (to < 0 || to >= order.length) return;
    const next = [...order];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item!);
    setOrder(next);
    setResult(null);
  };
  return (
    <View>
      <Title>{block.title}</Title>
      <Text style={[styles.body, { marginBottom: 10, color: COLORS.inkSoft }]}>{str(block.content.instructions) || tr("Remettez ces étapes dans le bon ordre.", "Put these steps in the right order.")}</Text>
      {order.map((item, index) => {
        const state = result && !result.correct ? result.details[String(index)] : undefined;
        return (
          <View key={str(item.id) || index} style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 10, marginBottom: 8, borderRadius: 14, borderWidth: 1.5, backgroundColor: "#fff", borderColor: state === false ? COLORS.bad : state === true ? COLORS.good : COLORS.line }}>
            <View style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: ctx.primary, alignItems: "center", justifyContent: "center" }}><Text style={{ color: "#fff", fontWeight: "900" }}>{index + 1}</Text></View>
            <Text style={{ flex: 1, fontSize: 16, color: COLORS.ink }}>{str(item.label)}</Text>
            {!done ? (
              <View style={{ flexDirection: "row" }}>
                <Pressable disabled={index === 0 || ctx.readOnly} onPress={() => move(index, index - 1)} style={{ padding: 8, opacity: index === 0 ? 0.3 : 1 }}><Ionicons name="arrow-up" size={22} color={COLORS.ink} /></Pressable>
                <Pressable disabled={index === order.length - 1 || ctx.readOnly} onPress={() => move(index, index + 1)} style={{ padding: 8, opacity: index === order.length - 1 ? 0.3 : 1 }}><Ionicons name="arrow-down" size={22} color={COLORS.ink} /></Pressable>
              </View>
            ) : null}
          </View>
        );
      })}
      {done ? <Verdict result={{ correct: true, details: {} }} /> : (
        <>
          {result ? <Verdict result={result} /> : null}
          <Action title={tr("Vérifier", "Check")} color={ctx.primary} busy={busy} disabled={ctx.readOnly}
            onPress={async () => { setBusy(true); const response = await ctx.progress(block, { action: "interaction", interaction: { order: order.map((item) => str(item.id)) } }); setResult(response?.interaction ?? null); setBusy(false); }} />
        </>
      )}
    </View>
  );
}
function Scenario({ block, ctx }: { block: Block; ctx: Ctx }) {
  const nodes = rows(block.content.nodes);
  const byId = useMemo(() => new Map(nodes.map((node) => [str(node.id), node])), [nodes]);
  const startId = str(block.content.startId) || str(nodes[0]?.id);
  const [path, setPath] = useState<string[]>([]);
  const [nodeId, setNodeId] = useState(startId);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [saved, setSaved] = useState<Interaction | null>(null);
  const [saving, setSaving] = useState(false);
  const node = byId.get(nodeId);
  if (!node) return null;
  const choices = rows(node.choices);
  const ended = choices.length === 0;
  const success = ended && (str(node.outcome) || "success") === "success";
  const choose = async (choice: Row) => {
    const nextPath = [...path, str(choice.id)];
    setPath(nextPath);
    setFeedback(str(choice.feedback) || null);
    setNodeId(str(choice.next));
    const next = byId.get(str(choice.next));
    if (next && rows(next.choices).length === 0 && !ctx.readOnly) {
      setSaving(true);
      const response = await ctx.progress(block, { action: "interaction", interaction: { path: nextPath } });
      setSaved(response?.interaction ?? null);
      setSaving(false);
    }
  };
  return (
    <View>
      <Title>{block.title}</Title>
      <View style={{ borderRadius: 18, overflow: "hidden", borderWidth: 1, borderColor: COLORS.line, backgroundColor: "#fff" }}>
        <Text style={{ paddingHorizontal: 16, paddingVertical: 10, color: "#fff", fontWeight: "900", fontSize: 12, letterSpacing: 2, backgroundColor: ended ? (success ? COLORS.good : COLORS.bad) : ctx.primary }}>
          {ended ? (success ? tr("BONNE DÉCISION", "GOOD DECISION") : tr("CONSÉQUENCE", "CONSEQUENCE")) : `SITUATION · ${path.length + 1}`}
        </Text>
        <View style={{ padding: 16, gap: 10 }}>
          {feedback ? <Text style={{ fontStyle: "italic", color: COLORS.inkSoft, backgroundColor: "#f3f4f6", padding: 10, borderRadius: 10 }}>{feedback}</Text> : null}
          <Text style={{ fontSize: 18, lineHeight: 27, color: COLORS.ink }}>{str(node.text)}</Text>
          {!ended ? choices.map((choice, index) => (
            <Pressable key={str(choice.id)} disabled={ctx.readOnly} onPress={() => void choose(choice)} style={{ flexDirection: "row", gap: 10, alignItems: "center", padding: 14, borderRadius: 14, borderWidth: 2, borderColor: COLORS.line }}>
              <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: ctx.primary, alignItems: "center", justifyContent: "center" }}><Text style={{ color: "#fff", fontWeight: "900" }}>{String.fromCharCode(65 + index)}</Text></View>
              <Text style={{ flex: 1, fontSize: 16, fontWeight: "600", color: COLORS.ink }}>{str(choice.label)}</Text>
            </Pressable>
          )) : (
            <>
              {saving ? <Text style={styles.soft}>{tr("Enregistrement…", "Saving…")}</Text> : null}
              {success && (block.progress.completedAt || saved?.correct) ? <Done text={tr("Mise en situation réussie", "Scenario passed")} /> : null}
              {!success ? <Action title={tr("Recommencer", "Start over")} icon="refresh" color={ctx.primary} onPress={() => { setPath([]); setNodeId(startId); setFeedback(null); setSaved(null); }} /> : null}
            </>
          )}
        </View>
      </View>
    </View>
  );
}

/* --------------------------------------------------------------- activities */

function Checklist({ block, ctx }: { block: Block; ctx: Ctx }) {
  const items = rows(block.content.items);
  const initial = Array.isArray(block.progress.checklistState) ? (block.progress.checklistState as unknown[]).map(String) : [];
  const [checked, setChecked] = useState<string[]>(initial);
  const complete = Boolean(block.progress.completedAt);
  const toggle = (id: string) => {
    if (ctx.readOnly || complete) return;
    const next = checked.includes(id) ? checked.filter((value) => value !== id) : [...checked, id];
    setChecked(next);
    void ctx.progress(block, { action: "checklist", checklistItemIds: next });
  };
  return (
    <View>
      <Title>{block.title}</Title>
      {str(block.content.body) ? <RichText text={str(block.content.body)} /> : null}
      {items.map((item, index) => {
        const id = str(item.id) || String(index);
        const on = checked.includes(id) || complete;
        return (
          <Pressable key={id} onPress={() => toggle(id)} style={{ flexDirection: "row", gap: 12, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: COLORS.line, alignItems: "flex-start" }}>
            <Ionicons name={on ? "checkbox" : "square-outline"} size={26} color={on ? ctx.primary : COLORS.muted} />
            <Text style={{ flex: 1, fontSize: 17, lineHeight: 25, color: COLORS.ink, textDecorationLine: on ? "line-through" : "none" }}>{str(item.label ?? item.text ?? item.title) || `${tr("Étape", "Step")} ${index + 1}`}</Text>
          </Pressable>
        );
      })}
      {complete ? <Done /> : <Text style={[styles.soft, { marginTop: 8 }]}>{tr("Cochés : ", "Checked: ")}{checked.length}/{items.length}{tr(" · cochez chaque élément requis.", " · tick every required item.")}</Text>}
    </View>
  );
}
function Procedure({ block, ctx }: { block: Block; ctx: Ctx }) {
  const items = rows(block.content.items);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const complete = Boolean(block.progress.completedAt);
  const last = items.length - 1;
  const text = (index: number) => str(items[index]?.label ?? items[index]?.text ?? items[index]?.title) || `${tr("Étape", "Step")} ${index + 1}`;
  return (
    <View>
      <Title>{block.title}</Title>
      <View style={{ borderWidth: 1, borderColor: COLORS.line, borderRadius: 16, overflow: "hidden", backgroundColor: "#fff" }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ backgroundColor: "#f3f4f6" }}>
          {items.map((_, index) => (
            <Pressable key={index} onPress={() => setStep(index)} style={{ paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 3, borderBottomColor: index === step ? ctx.primary : "transparent" }}>
              <Text style={{ fontWeight: "800", fontSize: 12, letterSpacing: 1, color: index === step ? ctx.primary : index < step || complete ? COLORS.good : COLORS.muted }}>{tr("ÉTAPE", "STEP")} {index + 1}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <Text style={{ padding: 24, minHeight: 130, fontSize: 19, lineHeight: 28, fontWeight: "600", color: COLORS.ink, textAlign: "center" }}>{text(step)}</Text>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 12, borderTopWidth: 1, borderTopColor: COLORS.line }}>
          <Pressable disabled={step === 0} onPress={() => setStep(step - 1)} style={{ padding: 10, opacity: step === 0 ? 0.3 : 1 }}><Text style={{ fontWeight: "800", color: COLORS.ink }}>{tr("‹ Précédent", "‹ Previous")}</Text></Pressable>
          <Text style={styles.soft}>{step + 1} / {items.length}</Text>
          {step < last ? <Pressable onPress={() => setStep(step + 1)} style={{ padding: 10 }}><Text style={{ fontWeight: "800", color: ctx.primary }}>{tr("Suivant ›", "Next ›")}</Text></Pressable>
            : complete ? <Text style={{ color: COLORS.good, fontWeight: "800", padding: 10 }}>{tr("Terminé", "Done")}</Text>
            : <Pressable disabled={ctx.readOnly || busy} onPress={async () => { setBusy(true); await ctx.progress(block, { action: "checklist", checklistItemIds: items.map((item, index) => str(item.id) || String(index)) }); setBusy(false); }} style={{ padding: 10 }}><Text style={{ fontWeight: "800", color: ctx.primary }}>{busy ? "…" : tr("J’ai compris ✓", "I understand ✓")}</Text></Pressable>}
        </View>
      </View>
    </View>
  );
}
function Acknowledgment({ block, ctx }: { block: Block; ctx: Ctx }) {
  const [busy, setBusy] = useState(false);
  const done = Boolean(block.progress.acknowledgedAt);
  return (
    <View>
      <Title>{block.title}</Title>
      {str(block.content.body ?? block.content.text) ? <RichText text={str(block.content.body ?? block.content.text)} /> : null}
      <Pressable disabled={done || ctx.readOnly || busy} onPress={async () => { setBusy(true); await ctx.progress(block, { action: "acknowledge" }); setBusy(false); }}
        style={{ marginTop: 12, flexDirection: "row", gap: 12, padding: 14, borderRadius: 14, borderWidth: 1.5, borderColor: ctx.primary, backgroundColor: done ? COLORS.goodBg : "#fff" }}>
        <Ionicons name={done ? "checkbox" : "square-outline"} size={26} color={ctx.primary} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: "800", fontSize: 16, color: COLORS.ink }}>{busy ? "…" : tr("J’ai lu et compris", "I have read and understood")}</Text>
          <Text style={styles.soft}>{tr("Cet accusé de lecture est conservé avec vos preuves de formation.", "This read acknowledgement is kept with your training records.")}</Text>
        </View>
      </Pressable>
    </View>
  );
}
function Response({ block, ctx }: { block: Block; ctx: Ctx }) {
  const [text, setText] = useState(block.progress.responseText ?? "");
  const [busy, setBusy] = useState(false);
  const complete = Boolean(block.progress.completedAt);
  const prompt = str(block.content.question ?? block.content.prompt ?? block.content.body ?? block.content.text);
  return (
    <View>
      <Title>{block.title}</Title>
      {prompt ? <RichText text={prompt} /> : null}
      <TextInput value={text} onChangeText={setText} editable={!complete && !ctx.readOnly} multiline placeholder={tr("Écrivez votre réponse…", "Write your answer…")}
        style={[styles.input, { marginTop: 10, minHeight: 110, textAlignVertical: "top", paddingTop: 12 }]} />
      {complete ? <Done text={tr("Réponse enregistrée", "Answer saved")} /> : <Action title={tr("Enregistrer la réponse", "Save the answer")} color={ctx.primary} busy={busy} disabled={!text.trim() || ctx.readOnly}
        onPress={async () => { setBusy(true); await ctx.progress(block, { action: "response", responseText: text.trim() }); setBusy(false); }} />}
    </View>
  );
}
function Quiz({ block, ctx }: { block: Block; ctx: Ctx }) {
  const questions = rows(block.content.questions);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [result, setResult] = useState<QuizResult | null>(null);
  const [busy, setBusy] = useState(false);
  const complete = Boolean(block.progress.completedAt) || ctx.courseQuizPassed;
  const key = (question: Row, index: number) => str(question.id) || String(index);
  const missing = questions.some((question, index) => {
    const answer = answers[key(question, index)];
    return question.type === "multiple_choice" ? !Array.isArray(answer) || !answer.length : answer === undefined || answer === null || answer === "";
  });
  return (
    <View>
      <Text style={{ fontSize: 21, fontWeight: "800", color: COLORS.ink }}>{block.title || tr("Évaluation des acquis", "Knowledge check")}</Text>
      <Text style={styles.soft}>Note requise : {str(block.content.passingScore ?? 70)} %</Text>
      {complete ? (
        <View style={{ marginTop: 12, padding: 14, borderRadius: 14, backgroundColor: COLORS.goodBg, flexDirection: "row", gap: 8 }}>
          <Ionicons name="trophy" size={22} color={COLORS.good} />
          <Text style={{ flex: 1, color: COLORS.ink, fontWeight: "700" }}>{tr("Évaluation réussie.", "Assessment passed.")}</Text>
        </View>
      ) : (
        <>
          {questions.map((question, index) => {
            const id = key(question, index);
            const multiple = question.type === "multiple_choice";
            const options = Array.isArray(question.options) ? question.options : [];
            return (
              <View key={id} style={{ marginTop: 16, gap: 8 }}>
                <Text style={{ fontSize: 17, fontWeight: "800", color: COLORS.ink }}>{index + 1}. {str(question.question ?? question.prompt)}</Text>
                {multiple ? <Text style={styles.soft}>{tr("Plusieurs réponses possibles", "Several answers possible")}</Text> : null}
                {options.length ? options.map((option, optionIndex) => {
                  const current = answers[id];
                  const on = multiple ? Array.isArray(current) && current.includes(optionIndex) : current === optionIndex;
                  return (
                    <Pressable key={optionIndex} disabled={ctx.readOnly} onPress={() => {
                      const old = answers[id];
                      const next = multiple ? (on ? (old as number[]).filter((value) => value !== optionIndex) : [...(Array.isArray(old) ? (old as number[]) : []), optionIndex]) : optionIndex;
                      setAnswers({ ...answers, [id]: next });
                      setResult(null);
                    }} style={{ flexDirection: "row", gap: 10, alignItems: "center", padding: 14, borderRadius: 14, borderWidth: 2, borderColor: on ? ctx.primary : COLORS.line, backgroundColor: on ? "#eef6f0" : "#fff" }}>
                      <Ionicons name={multiple ? (on ? "checkbox" : "square-outline") : on ? "radio-button-on" : "radio-button-off"} size={22} color={on ? ctx.primary : COLORS.muted} />
                      <Text style={{ flex: 1, fontSize: 16, color: COLORS.ink }}>{str(option)}</Text>
                    </Pressable>
                  );
                }) : (
                  <TextInput value={str(answers[id])} onChangeText={(value) => setAnswers({ ...answers, [id]: value })} placeholder={tr("Votre réponse", "Your answer")} style={styles.input} />
                )}
              </View>
            );
          })}
          {result && !result.awaitingGrading ? (
            <View style={{ marginTop: 14, padding: 14, borderRadius: 14, backgroundColor: result.passed ? COLORS.goodBg : COLORS.warnBg }}>
              <Text style={{ fontWeight: "800", color: COLORS.ink }}>{result.passed ? tr(`Réussi — score ${Number(result.score ?? 0)} %.`, `Passed — score ${Number(result.score ?? 0)}%.`) : tr(`Score ${Number(result.score ?? 0)} % — ${Number(result.passingScore ?? 70)} % est requis. Relisez la leçon puis réessayez s’il reste une tentative.`, `Score ${Number(result.score ?? 0)}% — ${Number(result.passingScore ?? 70)}% is required. Read the lesson again, then try again if you have an attempt left.`)}</Text>
            </View>
          ) : null}
          {result?.awaitingGrading ? <Text style={[styles.soft, { marginTop: 10 }]}>{tr("Réponses envoyées : en attente de correction.", "Answers sent: waiting to be graded.")}</Text> : null}
          <Action title={tr("Envoyer l’évaluation", "Submit the assessment")} icon="shield-checkmark" color={ctx.primary} busy={busy} disabled={missing || ctx.readOnly}
            onPress={async () => { setBusy(true); setResult(await ctx.quiz(block, questions.map((question, index) => answers[key(question, index)] ?? null))); setBusy(false); }} />
          {missing ? <Text style={[styles.soft, { marginTop: 6 }]}>{tr("Répondez à chaque question avant d’envoyer.", "Answer every question before submitting.")}</Text> : null}
        </>
      )}
    </View>
  );
}

/** Video or audio: progress counts at normal speed; position saved every ~10 s. */
function Media({ block, ctx, audio }: { block: Block; ctx: Ctx; audio?: boolean }) {
  const url = ctx.media(block);
  const start = Math.max(0, Number(block.progress.videoPositionSeconds ?? 0));
  const player = useVideoPlayer(url ? { uri: url, headers: ctx.headers } : null, (instance) => {
    instance.timeUpdateEventInterval = 1;
    if (start) instance.currentTime = start;
  });
  const last = useRef(0);
  const [watched, setWatched] = useState(Math.max(0, Number(block.progress.watchedSeconds ?? 0)));
  const [duration, setDuration] = useState(0);
  useEffect(() => {
    const sub = player.addListener("timeUpdate", ({ currentTime }) => {
      if (player.playbackRate !== 1) player.playbackRate = 1;
      if (player.duration && player.duration !== duration) setDuration(player.duration);
      const now = Math.floor(currentTime);
      if (!ctx.readOnly && now - last.current >= 10) {
        last.current = now;
        setWatched((value) => Math.max(value, now));
        void ctx.progress(block, { action: "heartbeat", videoPositionSeconds: now, ...(player.duration ? { durationSeconds: Math.ceil(player.duration) } : {}) });
      }
    });
    const end = player.addListener("playToEnd", () => {
      if (!ctx.readOnly) void ctx.progress(block, { action: "heartbeat", videoPositionSeconds: Math.ceil(player.duration || 0), durationSeconds: Math.ceil(player.duration || 0) });
    });
    return () => { sub.remove(); end.remove(); };
  }, [player, ctx, block, duration]);
  if (!url) return null;
  const required = Math.max(1, Math.min(100, Number(block.minimumWatchedPercent || 90)));
  const percent = duration ? Math.min(100, Math.round((watched / duration) * 100)) : 0;
  const complete = Boolean(block.progress.completedAt);
  return (
    <View>
      <Title>{block.title}</Title>
      <VideoView player={player} nativeControls allowsFullscreen={!audio} contentFit="contain"
        style={{ width: "100%", aspectRatio: audio ? undefined : 16 / 9, height: audio ? 70 : undefined, borderRadius: 14, backgroundColor: "#000" }} />
      {complete ? <Done /> : (
        <View style={{ marginTop: 8, gap: 6 }}>
          <Text style={styles.soft}>{audio ? tr("Écoutez", "Listen to") : tr("Regardez", "Watch")} {tr("au moins", "at least")} {required} % {tr("à vitesse normale.", "at normal speed.")}{duration ? ` ${tr("Fait :", "Done:")} ${percent} %.` : ""}</Text>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: COLORS.line, overflow: "hidden" }}><View style={{ height: 6, width: `${Math.min(100, (percent / required) * 100)}%`, backgroundColor: ctx.primary }} /></View>
        </View>
      )}
      {block.transcript ? <Transcript text={block.transcript} /> : null}
    </View>
  );
}
function Transcript({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ marginTop: 10, borderWidth: 1, borderColor: COLORS.line, borderRadius: 12, padding: 12 }}>
      <Pressable onPress={() => setOpen(!open)}><Text style={{ fontWeight: "800", color: COLORS.ink }}>{open ? "▾" : "▸"} Transcription</Text></Pressable>
      {open ? <Text style={{ marginTop: 8, color: COLORS.inkSoft, lineHeight: 22 }}>{text}</Text> : null}
    </View>
  );
}

/** One lesson component. */
export function LessonBlock({ block, ctx }: { block: Block; ctx: Ctx }) {
  const body = str(block.content.body ?? block.content.text ?? block.content.description);
  switch (block.type) {
    case "heading": return <Heading block={block} ctx={ctx} />;
    case "banner": return <Banner block={block} ctx={ctx} />;
    case "quote": return <Quote block={block} ctx={ctx} />;
    case "callout": return <Callout block={block} ctx={ctx} />;
    case "divider": return <View style={{ flexDirection: "row", justifyContent: "center", gap: 8, paddingVertical: 10 }}>{[0, 1, 2].map((dot) => <View key={dot} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: COLORS.muted }} />)}</View>;
    case "gallery": return <Gallery block={block} ctx={ctx} />;
    case "accordion": return <Accordion block={block} ctx={ctx} />;
    case "tabs": return <Tabs block={block} ctx={ctx} />;
    case "flashcards": return <Flashcards block={block} ctx={ctx} />;
    case "hotspot": return <Hotspot block={block} ctx={ctx} />;
    case "diagram": return <Diagram block={block} ctx={ctx} />;
    case "matching": return <Matching block={block} ctx={ctx} />;
    case "sorting": return <Sorting block={block} ctx={ctx} />;
    case "scenario": return <Scenario block={block} ctx={ctx} />;
    case "checklist": return <Checklist block={block} ctx={ctx} />;
    case "procedure": return <Procedure block={block} ctx={ctx} />;
    case "acknowledgment": return <Acknowledgment block={block} ctx={ctx} />;
    case "reflection":
    case "single_question": return <Response block={block} ctx={ctx} />;
    case "quiz": return <Quiz block={block} ctx={ctx} />;
    case "video": return <Media block={block} ctx={ctx} />;
    case "audio": return <Media block={block} ctx={ctx} audio />;
    case "image": {
      const url = block.documentId ? ctx.media(block) : null;
      return (
        <View style={{ gap: 8 }}>
          {url ? <Picture uri={url} headers={ctx.headers} /> : null}
          {block.title ? <Text style={{ fontSize: 18, fontWeight: "800", color: COLORS.ink }}>{block.title}</Text> : null}
          {body ? <RichText text={body} size={15} /> : null}
        </View>
      );
    }
    case "document":
    case "file":
      return (
        <View>
          <Title>{block.title}</Title>
          {body ? <RichText text={body} /> : null}
          {block.documentId ? <Action title={tr("Ouvrir le document", "Open the document")} icon="document-text-outline" color={ctx.primary} onPress={() => ctx.openFile(block)} /> : null}
        </View>
      );
    case "link":
      return (
        <View>
          <Title>{block.title}</Title>
          {body ? <RichText text={body} /> : null}
          {block.externalUrl ? <Action title={tr("Ouvrir le lien", "Open the link")} icon="open-outline" color={ctx.primary} onPress={() => { void Linking.openURL(block.externalUrl!); void ctx.progress(block, { action: "open" }); }} /> : null}
        </View>
      );
    case "supervisor_verification":
      return (
        <View>
          <Title>{block.title}</Title>
          {body ? <RichText text={body} /> : null}
          {block.progress.completedAt ? <Done text={tr("Vérifié par le responsable", "Verified by the manager")} /> : (
            <View style={{ marginTop: 10, padding: 14, borderRadius: 14, backgroundColor: COLORS.warnBg }}>
              <Text style={{ color: COLORS.ink }}>{tr("Cette étape attend la vérification d’un responsable après l’observation de votre travail.", "This step is waiting for a manager to check it after observing your work.")}</Text>
            </View>
          )}
        </View>
      );
    case "section":
    case "continue": return null;
    default:
      return (
        <View>
          <Title>{block.title}</Title>
          {body ? <RichText text={body} /> : null}
        </View>
      );
  }
}
