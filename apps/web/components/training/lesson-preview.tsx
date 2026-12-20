"use client";

/**
 * Preview of a lesson as a learner will see it, built from the course builder
 * data. Activities can be tried: answers are checked here against the stored
 * solution (learners are graded by the server).
 */
import { useState } from "react";
import { Check, Download, FileText } from "lucide-react";
import { orgApiUrl } from "@/lib/api";
import { PASSIVE_TYPES } from "./block-catalog";
import { RichText } from "./rich-text";
import { SectionedLesson, splitSections, type PresentationMode } from "./lesson-sections";
import {
  RICH_BLOCK_TYPES,
  RichBlockView,
  type InteractionAnswer,
  type InteractionResult,
  type RichBlock,
} from "./rich-blocks";

export type BuilderBlock = {
  id: string;
  block_type: string;
  title?: string | null;
  content?: Record<string, unknown> | null;
  document_id?: string | null;
  external_url?: string | null;
};
type Row = Record<string, unknown>;
const rows = (value: unknown): Row[] =>
  Array.isArray(value) ? value.filter((item): item is Row => Boolean(item) && typeof item === "object") : [];
const str = (value: unknown) => String(value ?? "");
const t = (fr: boolean, en: string, french: string) => (fr ? french : en);

/** Same grading as the server, against the unhidden builder content. */
function previewGrade(block: RichBlock, answer: InteractionAnswer): InteractionResult | null {
  const content = block.content;
  if (block.type === "matching") {
    const details: Record<string, boolean> = {};
    for (const pair of rows(content.pairs)) details[str(pair.id)] = answer.pairs?.[str(pair.id)] === str(pair.id);
    return { correct: Object.values(details).every(Boolean), details };
  }
  if (block.type === "sorting") {
    const expected = rows(content.items).map((item) => str(item.id));
    const details: Record<string, boolean> = {};
    expected.forEach((id, index) => { details[String(index)] = answer.order?.[index] === id; });
    return { correct: Object.values(details).every(Boolean), details };
  }
  if (block.type === "scenario") {
    const nodes = new Map(rows(content.nodes).map((node) => [str(node.id), node]));
    let current = nodes.get(str(content.startId)) ?? rows(content.nodes)[0];
    for (const choiceId of answer.path ?? []) {
      const choice = rows(current?.choices).find((item) => str(item.id) === choiceId);
      current = choice ? nodes.get(str(choice.next)) : undefined;
    }
    const outcome = str(current?.outcome) || "success";
    return { correct: Boolean(current) && outcome === "success", details: {}, outcome };
  }
  return null;
}

export function LessonPreview({
  orgSlug,
  fr,
  title,
  position,
  blocks,
  mode = "hybrid",
  moduleTitle,
}: {
  orgSlug: string;
  fr: boolean;
  title: string;
  position?: string;
  blocks: BuilderBlock[];
  mode?: PresentationMode;
  moduleTitle?: string;
}) {
  const [revealed, setRevealed] = useState(0);
  const media = (id?: string | null) => (id ? orgApiUrl(orgSlug, `documents/${id}/preview`) : null);
  const items: Array<RichBlock & { raw: BuilderBlock }> = blocks.map((raw) => ({
    id: raw.id,
    type: raw.block_type,
    title: raw.title,
    content: raw.content ?? {},
    documentId: raw.document_id,
    raw,
  }));
  const sections = splitSections(items);
  return (
    <div className="bg-surface-1 pb-20">
      <header className="mx-auto flex max-w-5xl flex-wrap items-baseline gap-x-3 gap-y-1 px-6 pt-5 pb-3 sm:px-10" title={moduleTitle}>
        {position ? <p className="text-[12px] font-bold uppercase tracking-[.14em] text-[var(--tb-primary,#24488f)]">{position}</p> : null}
        <h1 className="text-[1.25rem] font-bold leading-snug tracking-[-.01em] text-ink sm:text-[1.375rem]">{title}</h1>
      </header>
      {blocks.length ? (
        <SectionedLesson
          sections={sections}
          mode={mode}
          fr={fr}
          revealed={revealed}
          isComplete={() => true}
          onAdvance={(index) => setRevealed(Math.max(revealed, index + 1))}
          mediaUrl={(id) => media(id) ?? ""}
          renderBlock={(block) =>
            RICH_BLOCK_TYPES.has(block.type) ? (
              <RichBlockView block={block} fr={fr} mediaUrl={(id) => media(id ?? block.documentId)} onInteract={async (answer) => previewGrade(block, answer)} />
            ) : (
              <BasicPreview block={block} raw={block.raw} fr={fr} media={media} />
            )
          }
          end={
            <p className="mx-auto mt-14 max-w-3xl px-6 text-center text-sm font-semibold text-ink-muted">
              {t(fr, "End of the lesson (preview).", "Fin de la leçon (aperçu).")}
            </p>
          }
        />
      ) : (
        <p className="mx-auto max-w-3xl px-6 text-sm text-ink-secondary">{t(fr, "This lesson is empty.", "Cette leçon est vide.")}</p>
      )}
    </div>
  );
}

export function BasicPreview({ block, raw, fr, media }: { block: RichBlock; raw: BuilderBlock; fr: boolean; media: (id?: string | null) => string | null }) {
  const content = block.content;
  const body = str(content.body ?? content.message);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const titleLine = block.title && !["heading", "callout"].includes(block.type) ? <h3 className="mb-4 text-[1.35rem] font-bold leading-snug tracking-[-.01em] text-ink sm:text-[1.5rem]">{block.title}</h3> : null;
  switch (block.type) {
    case "heading":
      return (
        <div className="bg-[linear-gradient(120deg,var(--tb-brand,var(--tb-primary,#24488f)),color-mix(in_srgb,var(--tb-brand,var(--tb-primary,#24488f))_62%,black))] px-6 py-10 text-center text-white sm:py-14">
          <h3 className="mx-auto max-w-3xl text-2xl font-bold leading-tight sm:text-4xl">{body || block.title}</h3>
        </div>
      );
    case "callout":
      return (
        <div className="border-l-[6px] border-[var(--tb-accent,#6643ae)] py-2 pl-6 sm:pl-8">
          <p className="text-[13px] font-bold uppercase tracking-[.16em] text-[var(--tb-primary,#24488f)]">{block.title ?? t(fr, "Key point", "À retenir")}</p>
          <p className="mt-3 text-[1.45rem] font-semibold leading-snug text-ink sm:text-[1.7rem]">{body}</p>
        </div>
      );
    case "image":
      return block.documentId ? (
        <figure className="relative overflow-hidden rounded-2xl">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={media(block.documentId) ?? ""} alt={block.title ?? ""} className="max-h-[34rem] w-full object-cover" />
          {block.title || body ? (
            <figcaption className="absolute inset-0 flex items-end bg-[linear-gradient(180deg,transparent_35%,rgba(5,12,30,.78))] p-6 text-white">
              <div>{block.title ? <p className="text-2xl font-bold">{block.title}</p> : null}{body ? <p className="mt-2 text-sm text-white/90">{body}</p> : null}</div>
            </figcaption>
          ) : null}
        </figure>
      ) : null;
    case "video":
      return <div>{titleLine}{block.documentId ? <video src={media(block.documentId) ?? ""} controls className="w-full rounded-2xl bg-black" /> : null}{body ? <div className="mt-3"><RichText text={body} large /></div> : null}</div>;
    case "audio":
      return <div>{titleLine}{block.documentId ? <audio src={media(block.documentId) ?? ""} controls className="w-full" /> : null}{body ? <div className="mt-3"><RichText text={body} large /></div> : null}</div>;
    case "document":
      return <div>{titleLine}{block.documentId ? <iframe title={block.title ?? "document"} src={media(block.documentId) ?? ""} className="h-[28rem] w-full rounded-xl border border-border bg-white" /> : null}</div>;
    case "file":
    case "link":
      {
        const href = block.type === "link" ? raw.external_url ?? null : block.documentId ? media(block.documentId) : null;
        return (
          <a
            href={href ?? undefined}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-3 rounded-xl border border-border bg-surface-2 p-4 transition hover:border-[var(--tb-primary,#24488f)]"
          >
            {block.type === "file" ? <Download className="size-5 text-[var(--tb-primary,#24488f)]" /> : <FileText className="size-5 text-[var(--tb-primary,#24488f)]" />}
            <div className="min-w-0"><p className="font-semibold text-ink">{block.title ?? raw.external_url ?? t(fr, "File", "Fichier")}</p>{body ? <p className="text-sm text-ink-secondary">{body}</p> : null}</div>
          </a>
        );
      }
    case "checklist":
    case "procedure":
      return (
        <div>
          {titleLine}
          {body ? <div className="mb-3"><RichText text={body} large /></div> : null}
          <ol className="space-y-2">
            {rows(content.items).map((item, index) => {
              const id = str(item.id || index);
              const on = checked.has(id);
              return (
                <li key={id}>
                  <button type="button" onClick={() => { const next = new Set(checked); if (on) next.delete(id); else next.add(id); setChecked(next); }} className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition ${on ? "border-good/50 bg-good/10" : "border-border bg-surface-1"}`}>
                    <span className={`grid size-6 shrink-0 place-items-center rounded-md border-2 ${on ? "border-good bg-good text-white" : "border-border-strong"}`}>{on ? <Check className="size-4" /> : null}</span>
                    <span className="text-base text-ink">{block.type === "procedure" ? <b className="mr-2 text-[var(--tb-primary,#24488f)]">{t(fr, "STEP", "ÉTAPE")} {index + 1}</b> : null}{str(item.label)}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      );
    case "quiz":
      return (
        <div className="rounded-2xl border border-border bg-surface-1 p-6">
          <p className="text-[11px] font-black uppercase tracking-[.16em] text-[var(--tb-primary,#24488f)]">{block.title ?? t(fr, "Knowledge check", "Vérification des connaissances")}</p>
          <ol className="mt-4 space-y-5">
            {rows(content.questions).map((question, index) => (
              <li key={str(question.id || index)}>
                <p className="font-semibold text-ink">{index + 1}. {str(question.question ?? question.prompt)}</p>
                <ul className="mt-2 space-y-1.5">
                  {(Array.isArray(question.options) ? question.options : []).map((option, optionIndex) => (
                    <li key={optionIndex} className={`rounded-lg border px-3 py-2 text-sm ${Number(question.correctAnswer) === optionIndex ? "border-good/50 bg-good/10 text-good-ink" : "border-border text-ink-secondary"}`}>{String(option)}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-xs text-ink-muted">{t(fr, "The right answer is shown in green in this preview only.", "La bonne réponse est en vert dans cet aperçu uniquement.")}</p>
        </div>
      );
    case "acknowledgment":
    case "reflection":
    case "supervisor_verification":
      return (
        <div className="rounded-2xl border border-border bg-surface-2 p-6">
          {titleLine}
          {body ? <RichText text={body} large /> : null}
          <p className="mt-4 text-xs font-bold uppercase tracking-[.14em] text-ink-muted">
            {block.type === "acknowledgment" ? t(fr, "The learner confirms here", "L’apprenant confirme ici") : block.type === "reflection" ? t(fr, "The learner writes an answer here", "L’apprenant écrit sa réponse ici") : t(fr, "Validated by a supervisor", "Validé par un responsable")}
          </p>
        </div>
      );
    default:
      return body || block.title ? <div>{titleLine}<RichText text={body} large /></div> : null;
  }
}

/** Reading blocks never ask for a validation; used for the builder badges. */
export const isActivity = (type: string) => !PASSIVE_TYPES.has(type) && type !== "continue";
