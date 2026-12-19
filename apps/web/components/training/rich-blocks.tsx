"use client";

/**
 * Learner side of the rich training components (Rise / Captivate style).
 * Used by the learner player and by the course builder preview.
 * Colours come from the company training branding: --tb-primary, --tb-accent.
 */
import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  Quote,
  RotateCcw,
  X,
} from "lucide-react";

export type RichBlock = {
  id: string;
  type: string;
  title?: string | null;
  content: Record<string, unknown>;
  documentId?: string | null;
};
export type InteractionResult = {
  correct: boolean;
  details: Record<string, boolean>;
  outcome?: string;
  feedback?: string | null;
};
export type InteractionAnswer = {
  pairs?: Record<string, string>;
  order?: string[];
  path?: string[];
};
export type RichBlockProps = {
  block: RichBlock;
  fr: boolean;
  /** URL of a picture of this block; no id = the block's own file. */
  mediaUrl: (documentId?: string | null) => string | null;
  complete?: boolean;
  disabled?: boolean;
  /** Sends a matching / sorting / scenario answer; null in a preview. */
  onInteract?: (answer: InteractionAnswer) => Promise<InteractionResult | null>;
  /** Last saved attempt, to show it again after a reload. */
  savedResult?: InteractionResult | null;
  /** "I understand" once everything was opened (components set as an activity). */
  onConfirm?: () => void;
};

/**
 * Footer of an interactive component set as an activity: the learner opens
 * every card / section / tab / point, then confirms.
 */
function SeenAll({ fr, block, seen, total, complete, disabled, onConfirm, verb }: { fr: boolean; block: RichBlock; seen: number; total: number; complete?: boolean; disabled?: boolean; onConfirm?: () => void; verb: [string, string] }) {
  if (block.content.requireCompletion !== true || !total) return null;
  if (complete)
    return (
      <p className="mt-4 inline-flex items-center gap-2 text-[15px] font-semibold text-good-ink">
        <Check className="size-4" />{t(fr, "Done", "Terminé")}
      </p>
    );
  const all = seen >= total;
  return (
    <div className="mt-5 flex flex-wrap items-center gap-4">
      <span className="text-[15px] font-semibold text-ink-secondary">
        {t(fr, verb[0], verb[1])} : {Math.min(seen, total)}/{total}
      </span>
      <button
        type="button"
        disabled={!all || disabled || !onConfirm}
        onClick={onConfirm}
        className="inline-flex h-11 items-center gap-2 rounded-full px-6 text-[15px] font-bold text-[var(--tb-on-primary,#fff)] transition disabled:cursor-not-allowed disabled:opacity-40"
        style={{ background: primary }}
      >
        <Check className="size-4" />
        {t(fr, "I understand", "J’ai compris")}
      </button>
      {!all ? <span className="text-sm text-ink-muted">{t(fr, "Open everything to continue.", "Ouvrez tout pour continuer.")}</span> : null}
    </div>
  );
}

type Row = Record<string, unknown>;
const rows = (value: unknown): Row[] =>
  Array.isArray(value) ? value.filter((item): item is Row => Boolean(item) && typeof item === "object") : [];
const str = (value: unknown) => String(value ?? "");
const t = (fr: boolean, en: string, french: string) => (fr ? french : en);
const primary = "var(--tb-primary,#24488f)";
const accent = "var(--tb-accent,#6643ae)";

export const RICH_BLOCK_TYPES = new Set([
  "banner", "quote", "gallery", "divider", "accordion", "tabs", "flashcards",
  "hotspot", "diagram", "matching", "sorting", "scenario",
]);
/** Components drawn edge to edge in the lesson page. */
export const FULL_BLEED_TYPES = new Set(["heading", "banner", "divider"]);

export function RichBlockView(props: RichBlockProps) {
  switch (props.block.type) {
    case "banner": return <BannerBlock {...props} />;
    case "quote": return <QuoteBlock {...props} />;
    case "gallery": return <GalleryBlock {...props} />;
    case "divider": return <div className="mx-auto flex max-w-4xl items-center justify-center gap-2 py-6" aria-hidden><span className="size-1.5 rounded-full bg-border-strong" /><span className="size-1.5 rounded-full bg-border-strong" /><span className="size-1.5 rounded-full bg-border-strong" /></div>;
    case "accordion": return <AccordionBlock {...props} />;
    case "tabs": return <TabsBlock {...props} />;
    case "flashcards": return <FlashcardsBlock {...props} />;
    case "hotspot": return <HotspotBlock {...props} />;
    case "diagram": return <DiagramBlock {...props} />;
    case "matching": return <MatchingBlock {...props} />;
    case "sorting": return <SortingBlock {...props} />;
    case "scenario": return <ScenarioBlock {...props} />;
    default: return null;
  }
}

function Title({ children }: { children?: React.ReactNode }) {
  return children ? <h3 className="mb-4 text-[1.35rem] font-bold leading-snug tracking-[-.01em] text-ink sm:text-[1.5rem]">{children}</h3> : null;
}
function Instructions({ text }: { text: string }) {
  return text ? <p className="mb-5 text-[18px] leading-relaxed text-ink-secondary">{text}</p> : null;
}

/* ------------------------------------------------------------- presentation */

function BannerBlock({ block, mediaUrl }: RichBlockProps) {
  const imageId = str(block.content.backgroundDocumentId) || null;
  const url = imageId ? mediaUrl(imageId) : block.documentId ? mediaUrl(null) : null;
  return (
    <motion.div
      initial={{ opacity: 0 }}
      whileInView={{ opacity: 1 }}
      viewport={{ once: true }}
      transition={{ duration: 0.6 }}
      className="relative isolate flex min-h-[18rem] items-center justify-center overflow-hidden px-6 py-16 text-center text-white sm:min-h-[24rem]"
      style={{ background: url ? undefined : `linear-gradient(120deg, ${primary}, color-mix(in srgb, ${primary} 62%, black))` }}
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="absolute inset-0 -z-10 size-full object-cover" />
      ) : null}
      {url ? <div className="absolute inset-0 -z-10 bg-black/50" /> : null}
      <div className="max-w-3xl">
        <p className="text-2xl font-bold leading-tight tracking-[-.02em] sm:text-4xl">{str(block.content.body) || block.title}</p>
        {str(block.content.subtitle) ? <p className="mt-4 text-base text-white/85 sm:text-lg">{str(block.content.subtitle)}</p> : null}
      </div>
    </motion.div>
  );
}

function QuoteBlock({ block }: RichBlockProps) {
  return (
    <figure className="mx-auto max-w-3xl py-4 text-center">
      <Quote className="mx-auto size-9" style={{ color: accent }} />
      <blockquote className="mt-4 text-2xl font-medium leading-snug tracking-[-.01em] text-ink sm:text-3xl">{str(block.content.body)}</blockquote>
      {str(block.content.author) ? (
        <figcaption className="mt-5 text-xs font-black uppercase tracking-[.18em] text-ink-muted">{str(block.content.author)}</figcaption>
      ) : null}
    </figure>
  );
}

function GalleryBlock({ block, fr, mediaUrl }: RichBlockProps) {
  const images = rows(block.content.images).filter((image) => str(image.documentId));
  const [open, setOpen] = useState<number | null>(null);
  if (!images.length) return null;
  const current = open === null ? null : images[open];
  return (
    <div>
      <Title>{block.title}</Title>
      <div className={`grid gap-3 ${images.length === 1 ? "" : images.length === 2 ? "sm:grid-cols-2" : "grid-cols-2 sm:grid-cols-3"}`}>
        {images.map((image, index) => (
          <button key={`${str(image.documentId)}-${index}`} type="button" onClick={() => setOpen(index)} className="group overflow-hidden rounded-xl bg-surface-2 text-left">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={mediaUrl(str(image.documentId)) ?? ""} alt={str(image.caption)} className="aspect-[4/3] w-full object-cover transition duration-500 group-hover:scale-[1.03]" />
            {str(image.caption) ? <p className="px-3 py-2 text-sm text-ink-secondary">{str(image.caption)}</p> : null}
          </button>
        ))}
      </div>
      <AnimatePresence>
        {current ? (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[90] flex flex-col items-center justify-center bg-black/90 p-4" onClick={() => setOpen(null)}>
            <button type="button" className="absolute top-4 right-4 rounded-full bg-white/10 p-2 text-white" aria-label={t(fr, "Close", "Fermer")}><X className="size-5" /></button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={mediaUrl(str(current.documentId)) ?? ""} alt={str(current.caption)} className="max-h-[80vh] max-w-full rounded-lg object-contain" />
            {str(current.caption) ? <p className="mt-3 text-sm text-white/85">{str(current.caption)}</p> : null}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

/* ----------------------------------------------------------------- explore */

function AccordionBlock({ block, fr, complete, disabled, onConfirm }: RichBlockProps) {
  const items = rows(block.content.items);
  const [open, setOpen] = useState<string | null>(null);
  const [seen, setSeen] = useState<Set<string>>(new Set());
  return (
    <div>
      <Title>{block.title}</Title>
      <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface-1">
        {items.map((item) => {
          const id = str(item.id);
          const active = open === id;
          return (
            <div key={id}>
              <button type="button" onClick={() => { setOpen(active ? null : id); setSeen(new Set(seen).add(id)); }} className="flex w-full items-center justify-between gap-4 px-5 py-5 text-left text-[18px] font-semibold text-ink hover:bg-surface-2/60">
                {str(item.title)}
                <ChevronDown className={`size-5 shrink-0 transition-transform ${active ? "rotate-180" : ""}`} style={{ color: primary }} />
              </button>
              <AnimatePresence initial={false}>
                {active ? (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.25 }} className="overflow-hidden">
                    <p className="whitespace-pre-line px-5 pb-5 text-[18px] leading-relaxed text-ink-secondary">{str(item.body)}</p>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </div>
          );
        })}
      </div>
      <SeenAll fr={fr} block={block} seen={seen.size} total={items.length} complete={complete} disabled={disabled} onConfirm={onConfirm} verb={["Opened", "Ouverts"]} />
    </div>
  );
}

function TabsBlock({ block, fr, complete, disabled, onConfirm }: RichBlockProps) {
  const items = rows(block.content.items);
  const [index, setIndex] = useState(0);
  const [seen, setSeen] = useState<Set<number>>(new Set([0]));
  const current = items[Math.min(index, items.length - 1)];
  if (!current) return null;
  return (
    <div>
      <Title>{block.title}</Title>
      <div className="overflow-hidden rounded-xl border border-border bg-surface-1">
        <div className="flex overflow-x-auto border-b border-border" role="tablist">
          {items.map((item, itemIndex) => (
            <button
              key={str(item.id)}
              type="button"
              role="tab"
              aria-selected={itemIndex === index}
              onClick={() => { setIndex(itemIndex); setSeen(new Set(seen).add(itemIndex)); }}
              className={`shrink-0 border-b-[3px] px-5 py-3.5 text-sm font-bold uppercase tracking-[.08em] transition ${itemIndex === index ? "text-ink" : "border-transparent text-ink-muted hover:text-ink"}`}
              style={itemIndex === index ? { borderColor: primary } : undefined}
            >
              {str(item.title)}
            </button>
          ))}
        </div>
        <AnimatePresence mode="wait">
          <motion.p key={index} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="whitespace-pre-line p-6 text-[18px] leading-relaxed text-ink-secondary">
            {str(current.body)}
          </motion.p>
        </AnimatePresence>
      </div>
      <SeenAll fr={fr} block={block} seen={seen.size} total={items.length} complete={complete} disabled={disabled} onConfirm={onConfirm} verb={["Viewed", "Vus"]} />
    </div>
  );
}

function FlashcardsBlock({ block, fr, complete, disabled, onConfirm }: RichBlockProps) {
  const cards = rows(block.content.cards);
  const [flipped, setFlipped] = useState<Record<string, boolean>>({});
  const [seen, setSeen] = useState<Set<string>>(new Set());
  return (
    <div>
      <Title>{block.title}</Title>
      <p className="mb-4 text-xs font-black uppercase tracking-[.14em] text-ink-muted">{t(fr, "Click a card to turn it over", "Cliquez sur une carte pour la retourner")}</p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((card) => {
          const id = str(card.id);
          const back = Boolean(flipped[id]);
          return (
            <button key={id} type="button" onClick={() => { setFlipped({ ...flipped, [id]: !back }); setSeen(new Set(seen).add(id)); }} className="group h-52 [perspective:1200px]" aria-pressed={back}>
              <span className="relative block size-full transition-transform duration-500 [transform-style:preserve-3d]" style={{ transform: back ? "rotateY(180deg)" : undefined }}>
                <span className="absolute inset-0 flex items-center justify-center rounded-2xl p-5 text-center text-[1.35rem] font-bold text-white shadow-md [backface-visibility:hidden]" style={{ background: `linear-gradient(135deg, ${primary}, color-mix(in srgb, ${primary} 62%, black))`, boxShadow: `inset 0 -5px 0 ${accent}` }}>
                  {str(card.front)}
                </span>
                <span className="absolute inset-0 flex items-center justify-center overflow-y-auto rounded-2xl border border-border bg-surface-1 p-5 text-center text-[17px] leading-relaxed text-ink shadow-md [backface-visibility:hidden] [transform:rotateY(180deg)]">
                  {str(card.back)}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      <SeenAll fr={fr} block={block} seen={seen.size} total={cards.length} complete={complete} disabled={disabled} onConfirm={onConfirm} verb={["Cards turned", "Cartes retournées"]} />
    </div>
  );
}

function HotspotBlock({ block, fr, mediaUrl, complete, disabled, onConfirm }: RichBlockProps) {
  const spots = rows(block.content.spots);
  const [active, setActive] = useState<string | null>(null);
  const [seen, setSeen] = useState<Set<string>>(new Set());
  const imageId = str(block.content.imageDocumentId) || null;
  const url = imageId ? mediaUrl(imageId) : block.documentId ? mediaUrl(null) : null;
  const current = spots.find((spot) => str(spot.id) === active);
  if (!url) return null;
  return (
    <div>
      <Title>{block.title}</Title>
      <p className="mb-3 text-xs font-black uppercase tracking-[.14em] text-ink-muted">
        {t(fr, "Click each point", "Cliquez sur chaque point")} · {seen.size}/{spots.length}
      </p>
      <div className="relative overflow-hidden rounded-2xl bg-surface-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={block.title ?? ""} className="w-full" />
        {spots.map((spot, index) => {
          const id = str(spot.id);
          return (
            <button
              key={id}
              type="button"
              onClick={() => { setActive(active === id ? null : id); setSeen(new Set(seen).add(id)); }}
              className="absolute grid size-9 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-[3px] border-white text-sm font-black text-white shadow-lg"
              style={{ left: `${Number(spot.x ?? 50)}%`, top: `${Number(spot.y ?? 50)}%`, background: seen.has(id) ? accent : primary }}
              aria-label={str(spot.title)}
            >
              {!seen.has(id) ? <span className="absolute inset-0 animate-ping rounded-full opacity-40" style={{ background: primary }} /> : null}
              <span className="relative">{index + 1}</span>
            </button>
          );
        })}
      </div>
      <AnimatePresence mode="wait">
        {current ? (
          <motion.div key={str(current.id)} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-4 rounded-xl border-l-[5px] bg-surface-2 p-5" style={{ borderColor: primary }}>
            <p className="font-bold text-ink">{str(current.title)}</p>
            {str(current.body) ? <p className="mt-1 whitespace-pre-line text-base leading-7 text-ink-secondary">{str(current.body)}</p> : null}
          </motion.div>
        ) : null}
      </AnimatePresence>
      <SeenAll fr={fr} block={block} seen={seen.size} total={spots.length} complete={complete} disabled={disabled} onConfirm={onConfirm} verb={["Points opened", "Points ouverts"]} />
    </div>
  );
}

function DiagramBlock({ block }: RichBlockProps) {
  const nodes = rows(block.content.nodes);
  if (!nodes.length) return null;
  if (str(block.content.layout) === "tree") {
    const children = (parent: string | null) => nodes.filter((node) => (str(node.parentId) || null) === parent);
    const roots = children(null);
    const Branch = ({ node, depth }: { node: Row; depth: number }) => {
      const kids = children(str(node.id));
      return (
        <div className="flex flex-col items-center">
          <div className="min-w-[8rem] max-w-[14rem] rounded-xl px-4 py-3 text-center text-sm font-semibold shadow-sm" style={depth === 0 ? { background: primary, color: "white" } : { background: "var(--color-surface-1, white)", border: `2px solid ${primary}` }}>
            {str(node.label)}
            {str(node.detail) ? <span className="mt-0.5 block text-xs font-normal opacity-80">{str(node.detail)}</span> : null}
          </div>
          {kids.length ? (
            <>
              <span className="h-5 w-0.5" style={{ background: primary }} />
              <div className="flex flex-wrap justify-center gap-4 border-t-2 pt-5" style={{ borderColor: primary }}>
                {kids.map((kid) => <Branch key={str(kid.id)} node={kid} depth={depth + 1} />)}
              </div>
            </>
          ) : null}
        </div>
      );
    };
    return (
      <div>
        <Title>{block.title}</Title>
        <div className="overflow-x-auto pb-2"><div className="flex min-w-max justify-center gap-6">{roots.map((root) => <Branch key={str(root.id)} node={root} depth={0} />)}</div></div>
      </div>
    );
  }
  return (
    <div>
      <Title>{block.title}</Title>
      <ol className="flex flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        {nodes.map((node, index) => (
          <li key={str(node.id)} className="flex flex-col items-center gap-2 sm:flex-row">
            <motion.div initial={{ opacity: 0, y: 10 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: index * 0.08 }} className="w-full rounded-xl border-2 bg-surface-1 px-4 py-4 text-center sm:w-48" style={{ borderColor: primary }}>
              <span className="block text-[10px] font-black uppercase tracking-[.16em]" style={{ color: primary }}>{String(index + 1).padStart(2, "0")}</span>
              <span className="mt-1 block text-[17px] font-semibold leading-snug text-ink">{str(node.label)}</span>
              {str(node.detail) ? <span className="mt-1 block text-xs text-ink-secondary">{str(node.detail)}</span> : null}
            </motion.div>
            {index < nodes.length - 1 ? (
              <>
                <ArrowDown className="size-5 sm:hidden" style={{ color: accent }} />
                <ArrowRight className="hidden size-5 sm:block" style={{ color: accent }} />
              </>
            ) : null}
          </li>
        ))}
      </ol>
    </div>
  );
}

/* ---------------------------------------------------------------- practice */

function Verdict({ fr, result }: { fr: boolean; result: InteractionResult }) {
  return (
    <div className={`mt-4 flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold ${result.correct ? "bg-good/10 text-good-ink" : "bg-critical/10 text-critical"}`}>
      {result.correct ? <Check className="size-4" /> : <X className="size-4" />}
      {result.correct ? t(fr, "Correct, well done.", "Correct, bravo.") : t(fr, "Not quite. Fix the red items and try again.", "Pas tout à fait. Corrigez les éléments en rouge et réessayez.")}
    </div>
  );
}
function CheckButton({ fr, onClick, busy, disabled }: { fr: boolean; onClick: () => void; busy: boolean; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={busy || disabled} className="mt-5 inline-flex h-11 items-center gap-2 rounded-lg px-6 text-sm font-bold uppercase tracking-[.12em] text-white disabled:opacity-50" style={{ background: primary }}>
      {busy ? t(fr, "Checking…", "Vérification…") : t(fr, "Check", "Vérifier")}
    </button>
  );
}

function MatchingBlock({ block, fr, complete, disabled, onInteract, savedResult }: RichBlockProps) {
  const prompts = rows(block.content.prompts);
  const targets = rows(block.content.targets);
  // In the builder preview the content is not hidden yet: build the same shape.
  const pairs = rows(block.content.pairs);
  const shownPrompts = prompts.length ? prompts : pairs.map((pair) => ({ id: pair.id, label: pair.left }));
  const shownTargets = targets.length ? targets : pairs.map((pair) => ({ id: pair.id, label: pair.right })).sort((a, b) => str(a.label).localeCompare(str(b.label)));
  const [answer, setAnswer] = useState<Record<string, string>>({});
  const [result, setResult] = useState<InteractionResult | null>(savedResult ?? null);
  const [busy, setBusy] = useState(false);
  const done = complete || result?.correct;
  const submit = async () => {
    if (!onInteract) return;
    setBusy(true);
    try { setResult(await onInteract({ pairs: answer })); } finally { setBusy(false); }
  };
  return (
    <div>
      <Title>{block.title}</Title>
      <Instructions text={str(block.content.instructions) || t(fr, "Match each item with its pair.", "Associez chaque élément à sa paire.")} />
      <div className="space-y-2.5">
        {shownPrompts.map((prompt) => {
          const id = str(prompt.id);
          const state = result && !result.correct ? result.details[id] : undefined;
          return (
            <div key={id} className={`grid items-center gap-2 rounded-xl border bg-surface-1 p-3 sm:grid-cols-[1fr_auto_1fr] ${state === false ? "border-critical/60" : state === true ? "border-good/60" : "border-border"}`}>
              <span className="font-semibold text-ink">{str(prompt.label)}</span>
              <ArrowRight className="hidden size-4 text-ink-muted sm:block" />
              <select
                value={answer[id] ?? ""}
                disabled={Boolean(done) || disabled}
                onChange={(event) => setAnswer({ ...answer, [id]: event.target.value })}
                className="h-11 w-full rounded-lg border border-border bg-surface-2 px-3 text-sm text-ink"
              >
                <option value="">{t(fr, "Choose…", "Choisir…")}</option>
                {shownTargets.map((target) => <option key={str(target.id)} value={str(target.id)}>{str(target.label)}</option>)}
              </select>
            </div>
          );
        })}
      </div>
      {done ? <Verdict fr={fr} result={{ correct: true, details: {} }} /> : (
        <>
          {result ? <Verdict fr={fr} result={result} /> : null}
          <CheckButton fr={fr} busy={busy} onClick={submit} disabled={disabled || !onInteract || Object.keys(answer).length < shownPrompts.length} />
        </>
      )}
    </div>
  );
}

function SortingBlock({ block, fr, complete, disabled, onInteract, savedResult }: RichBlockProps) {
  const initial = useMemo(() => {
    const items = rows(block.content.items);
    // Builder preview: the stored order is the answer, so show it shuffled.
    return items.every((item) => /^[0-9a-f]{12}$/.test(str(item.id))) ? items : [...items].reverse();
  }, [block.content.items]);
  const [order, setOrder] = useState(initial);
  const [dragging, setDragging] = useState<number | null>(null);
  const [result, setResult] = useState<InteractionResult | null>(savedResult ?? null);
  const [busy, setBusy] = useState(false);
  const done = complete || result?.correct;
  const move = (from: number, to: number) => {
    if (to < 0 || to >= order.length || from === to) return;
    const next = [...order];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item!);
    setOrder(next);
    setResult(null);
  };
  const submit = async () => {
    if (!onInteract) return;
    setBusy(true);
    try { setResult(await onInteract({ order: order.map((item) => str(item.id)) })); } finally { setBusy(false); }
  };
  return (
    <div>
      <Title>{block.title}</Title>
      <Instructions text={str(block.content.instructions) || t(fr, "Put these steps in the right order.", "Remettez ces étapes dans le bon ordre.")} />
      <ol className="space-y-2">
        {order.map((item, index) => {
          const state = result && !result.correct ? result.details[String(index)] : undefined;
          return (
            <li
              key={str(item.id)}
              draggable={!done && !disabled}
              onDragStart={() => setDragging(index)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={() => { if (dragging !== null) move(dragging, index); setDragging(null); }}
              className={`flex items-center gap-3 rounded-xl border bg-surface-1 p-3 ${done ? "" : "cursor-grab active:cursor-grabbing"} ${state === false ? "border-critical/60" : state === true ? "border-good/60" : "border-border"}`}
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-lg text-sm font-black text-white" style={{ background: primary }}>{index + 1}</span>
              <span className="min-w-0 flex-1 text-base text-ink">{str(item.label)}</span>
              {!done ? (
                <span className="flex shrink-0 gap-1">
                  <button type="button" disabled={index === 0 || disabled} onClick={() => move(index, index - 1)} className="rounded-md p-2 text-ink-muted hover:bg-surface-2 disabled:opacity-30" aria-label={t(fr, "Move up", "Monter")}><ArrowUp className="size-4" /></button>
                  <button type="button" disabled={index === order.length - 1 || disabled} onClick={() => move(index, index + 1)} className="rounded-md p-2 text-ink-muted hover:bg-surface-2 disabled:opacity-30" aria-label={t(fr, "Move down", "Descendre")}><ArrowDown className="size-4" /></button>
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>
      {done ? <Verdict fr={fr} result={{ correct: true, details: {} }} /> : (
        <>
          {result ? <Verdict fr={fr} result={result} /> : null}
          <CheckButton fr={fr} busy={busy} onClick={submit} disabled={disabled || !onInteract} />
        </>
      )}
    </div>
  );
}

function ScenarioBlock({ block, fr, complete, disabled, onInteract }: RichBlockProps) {
  const nodes = rows(block.content.nodes);
  const byId = new Map(nodes.map((node) => [str(node.id), node]));
  const startId = str(block.content.startId) || str(nodes[0]?.id);
  const [path, setPath] = useState<string[]>([]);
  const [nodeId, setNodeId] = useState(startId);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [serverResult, setServerResult] = useState<InteractionResult | null>(null);
  const node = byId.get(nodeId);
  const choices = rows(node?.choices);
  const ended = Boolean(node) && choices.length === 0;
  const success = ended && (str(node?.outcome) || "success") === "success";
  const choose = async (choice: Row) => {
    const nextPath = [...path, str(choice.id)];
    setPath(nextPath);
    setFeedback(str(choice.feedback) || null);
    setNodeId(str(choice.next));
    const next = byId.get(str(choice.next));
    if (next && rows(next.choices).length === 0 && onInteract) {
      setSaving(true);
      try { setServerResult(await onInteract({ path: nextPath })); } finally { setSaving(false); }
    }
  };
  const restart = () => { setPath([]); setNodeId(startId); setFeedback(null); setServerResult(null); };
  if (!node) return null;
  return (
    <div>
      <Title>{block.title}</Title>
      <div className="overflow-hidden rounded-2xl border border-border bg-surface-1 shadow-sm">
        <div className="px-6 py-3 text-[11px] font-black uppercase tracking-[.16em] text-white" style={{ background: ended ? (success ? "var(--color-good,#15803d)" : "var(--color-critical,#b91c1c)") : primary }}>
          {ended ? (success ? t(fr, "Good decision", "Bonne décision") : t(fr, "Consequence", "Conséquence")) : `${t(fr, "Situation", "Situation")} · ${path.length + 1}`}
        </div>
        <AnimatePresence mode="wait">
          <motion.div key={nodeId} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.25 }} className="p-6">
            {feedback ? <p className="mb-3 rounded-lg bg-surface-2 px-4 py-2.5 text-sm italic text-ink-secondary">{feedback}</p> : null}
            <p className="whitespace-pre-line text-lg leading-8 text-ink">{str(node.text)}</p>
            {!ended ? (
              <div className="mt-5 grid gap-2">
                {choices.map((choice, index) => (
                  <button key={str(choice.id)} type="button" disabled={disabled} onClick={() => void choose(choice)} className="flex items-center gap-3 rounded-xl border-2 border-border bg-surface-1 px-4 py-3.5 text-left text-[17px] font-medium text-ink transition hover:border-[var(--tb-primary,#24488f)] hover:bg-surface-2 disabled:opacity-60">
                    <span className="grid size-7 shrink-0 place-items-center rounded-full text-xs font-black text-white" style={{ background: primary }}>{String.fromCharCode(65 + index)}</span>
                    {str(choice.label)}
                  </button>
                ))}
              </div>
            ) : (
              <div className="mt-5 flex flex-wrap items-center gap-3">
                {saving ? <span className="text-sm text-ink-muted">{t(fr, "Saving…", "Enregistrement…")}</span> : null}
                {success && (complete || serverResult?.correct) ? (
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-good-ink"><Check className="size-4" />{t(fr, "Scenario completed", "Mise en situation réussie")}</span>
                ) : null}
                {!success ? (
                  <button type="button" onClick={restart} className="inline-flex h-10 items-center gap-2 rounded-lg px-4 text-sm font-bold text-white" style={{ background: primary }}>
                    <RotateCcw className="size-4" />{t(fr, "Try again", "Recommencer")}
                  </button>
                ) : null}
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
