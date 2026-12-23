/** Lesson text written by the trainer: "# " titles, "- " bullets, "1. " steps, **bold**, *italic*. */
import { Text, View } from "react-native";
import { COLORS } from "@/lib/config";

function inline(text: string, key: string) {
  const parts: React.ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/g;
  let last = 0;
  let index = 0;
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    if (start > last) parts.push(text.slice(last, start));
    const token = match[0];
    parts.push(token.startsWith("**")
      ? <Text key={`${key}-${index}`} style={{ fontWeight: "800", color: COLORS.ink }}>{token.slice(2, -2)}</Text>
      : <Text key={`${key}-${index}`} style={{ fontStyle: "italic" }}>{token.slice(1, -1)}</Text>);
    last = start + token.length;
    index += 1;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

export function RichText({ text, size = 17 }: { text: string; size?: number }) {
  const body = { fontSize: size, lineHeight: Math.round(size * 1.6), color: COLORS.ink };
  const out: React.ReactNode[] = [];
  let paragraph: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const flushParagraph = () => {
    if (!paragraph.length) return;
    const key = `p${out.length}`;
    out.push(<Text key={key} style={body}>{inline(paragraph.join("\n"), key)}</Text>);
    paragraph = [];
  };
  const flushList = () => {
    if (!list) return;
    const key = `l${out.length}`;
    const current = list;
    out.push(
      <View key={key} style={{ gap: 6 }}>
        {current.items.map((item, index) => (
          <View key={index} style={{ flexDirection: "row", gap: 8 }}>
            <Text style={[body, { width: current.ordered ? 26 : 14, fontWeight: "700" }]}>{current.ordered ? `${index + 1}.` : "•"}</Text>
            <Text style={[body, { flex: 1 }]}>{inline(item, `${key}-${index}`)}</Text>
          </View>
        ))}
      </View>,
    );
    list = null;
  };
  for (const raw of text.replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
    const numbered = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (heading) {
      flushParagraph(); flushList();
      const level = heading[1]!.length;
      const key = `h${out.length}`;
      out.push(<Text key={key} style={{ fontSize: level === 1 ? size + 8 : level === 2 ? size + 4 : size + 1, fontWeight: "800", color: COLORS.ink }}>{inline(heading[2]!, key)}</Text>);
    } else if (bullet || numbered) {
      flushParagraph();
      const ordered = Boolean(numbered);
      if (list && list.ordered !== ordered) flushList();
      if (!list) list = { ordered, items: [] };
      list.items.push((bullet ?? numbered)![1]!);
    } else if (!line.trim()) { flushParagraph(); flushList(); }
    else { flushList(); paragraph.push(line); }
  }
  flushParagraph(); flushList();
  return <View style={{ gap: 12 }}>{out}</View>;
}
