"use client";

/** Lesson text: # titles, - bullets, 1. steps, **bold**, *italic*. */
/** **bold** and *italic* inside one line, rendered as React text (never HTML). */
function inlineMarks(text: string, keyPrefix: string) {
  const parts: React.ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/g;
  let last = 0;
  let index = 0;
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    if (start > last) parts.push(text.slice(last, start));
    const token = match[0];
    parts.push(
      token.startsWith("**") ? (
        <strong key={`${keyPrefix}-${index}`} className="font-semibold text-ink">
          {token.slice(2, -2)}
        </strong>
      ) : (
        <em key={`${keyPrefix}-${index}`}>{token.slice(1, -1)}</em>
      ),
    );
    last = start + token.length;
    index += 1;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

/**
 * Lesson text with light formatting written by the trainer:
 * "# " / "## " titles, "- " bullets, "1. " numbered steps, **bold**, *italic*,
 * blank line = new paragraph. Plain text keeps working unchanged.
 */
export function RichText({ text, large }: { text: string; large: boolean }) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: React.ReactNode[] = [];
  let paragraph: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const bodyClass = large
    ? "text-base leading-8 text-ink sm:text-lg sm:leading-9"
    : "text-sm leading-7 text-ink-secondary";
  const flushParagraph = () => {
    if (!paragraph.length) return;
    const key = `p-${blocks.length}`;
    blocks.push(
      <p key={key} className={`${bodyClass} whitespace-pre-wrap`}>
        {inlineMarks(paragraph.join("\n"), key)}
      </p>,
    );
    paragraph = [];
  };
  const flushList = () => {
    if (!list) return;
    const key = `l-${blocks.length}`;
    const ListTag = list.ordered ? "ol" : "ul";
    blocks.push(
      <ListTag
        key={key}
        className={`${bodyClass} space-y-1 pl-6 ${list.ordered ? "list-decimal" : "list-disc"}`}
      >
        {list.items.map((item, index) => (
          <li key={`${key}-${index}`}>{inlineMarks(item, `${key}-${index}`)}</li>
        ))}
      </ListTag>,
    );
    list = null;
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
    const numbered = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (heading) {
      flushParagraph();
      flushList();
      const level = heading[1]!.length;
      const key = `h-${blocks.length}`;
      blocks.push(
        <p
          key={key}
          role="heading"
          aria-level={level + 2}
          className={`font-semibold tracking-tight text-ink ${
            level === 1
              ? large ? "text-2xl" : "text-xl"
              : level === 2
                ? large ? "text-xl" : "text-lg"
                : large ? "text-lg" : "text-base"
          }`}
        >
          {inlineMarks(heading[2]!, key)}
        </p>,
      );
    } else if (bullet || numbered) {
      flushParagraph();
      const ordered = Boolean(numbered);
      if (list && list.ordered !== ordered) flushList();
      if (!list) list = { ordered, items: [] };
      list.items.push((bullet ?? numbered)![1]!);
    } else if (!line.trim()) {
      flushParagraph();
      flushList();
    } else {
      flushList();
      paragraph.push(line);
    }
  }
  flushParagraph();
  flushList();
  return (
    <div className={`space-y-3 ${large ? "mx-auto max-w-4xl" : ""}`}>{blocks}</div>
  );
}

