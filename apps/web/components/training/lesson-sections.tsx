"use client";

/**
 * Formation → Module → Leçon → Section → Composants.
 *
 * A lesson is cut into sections by its "section" blocks (each one carries the
 * section's title, layout, background and navigation) and by the older
 * "continue" blocks. Three presentation modes:
 *  - continuous: every section on one scrolling page;
 *  - hybrid (recommended): one section per screen — the components grouped in
 *    the section together — then Continue opens the next section;
 *  - sequential: one component per screen, Continue after each one.
 * Used by the learner player and by the course builder preview.
 */
import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { isPassiveBlock } from "./block-catalog";
import { FULL_BLEED_TYPES } from "./rich-blocks";

export type PresentationMode = "continuous" | "sequential" | "hybrid";
export type SectionSettings = {
  title?: string;
  subtitle?: string;
  layout?: "standard" | "cover" | "banner" | "split-left" | "split-right" | "statement";
  background?: "white" | "tint" | "brand" | "accent" | "dark" | "image";
  backgroundDocumentId?: string | null;
  imageDocumentId?: string | null;
  textColor?: "auto" | "dark" | "light";
  align?: "left" | "center";
  width?: "narrow" | "normal" | "wide";
  spacing?: "compact" | "normal" | "airy";
  navigation?: "button" | "full" | "none";
  buttonLabel?: string;
  /** "activities": Continue waits for the activities of the section. */
  gate?: "activities" | "none";
};
export type SectionBlock = { id: string; type: string; content: Record<string, unknown> };
export type LessonSection<B extends SectionBlock> = {
  key: string;
  /** The "section" or "continue" block that opens the section (null for the first). */
  header: B | null;
  settings: SectionSettings;
  blocks: B[];
};

const str = (value: unknown) => (typeof value === "string" ? value : "");

export function splitSections<B extends SectionBlock>(blocks: B[]): LessonSection<B>[] {
  const sections: LessonSection<B>[] = [];
  let current: LessonSection<B> = { key: "start", header: null, settings: {}, blocks: [] };
  for (const block of blocks) {
    if (block.type === "section" || block.type === "continue") {
      if (block.type === "continue" && str(block.content.label)) current.settings = { ...current.settings, buttonLabel: str(block.content.label) };
      if (current.header || current.blocks.length) sections.push(current);
      current = {
        key: block.id,
        header: block,
        settings: block.type === "section" ? (block.content as SectionSettings) : {},
        blocks: [],
      };
    } else current.blocks.push(block);
  }
  if (current.header || current.blocks.length || !sections.length) sections.push(current);
  return sections;
}

/** Activities (not reading content) of a section. */
export const sectionActivities = <B extends SectionBlock>(section: LessonSection<B>) =>
  section.blocks.filter((block) => !isPassiveBlock(block));

const t = (fr: boolean, en: string, french: string) => (fr ? french : en);

export function NavButton({
  label,
  onClick,
  variant = "button",
  disabled,
  back,
}: {
  label: string;
  onClick: () => void;
  variant?: "button" | "full";
  disabled?: boolean;
  back?: boolean;
}) {
  if (variant === "full" && !back)
    return (
      <button type="button" onClick={onClick} disabled={disabled} className="flex h-16 w-full items-center justify-center gap-2 bg-[var(--tb-primary)] text-[15px] font-bold uppercase tracking-[.16em] text-[var(--tb-on-primary,#fff)] transition hover:brightness-110 disabled:opacity-50">
        {label}
        <ArrowRight className="size-4" />
      </button>
    );
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={
        back
          ? "inline-flex h-12 items-center gap-2 rounded-full px-5 text-[15px] font-semibold text-ink-secondary transition hover:bg-surface-2 hover:text-ink disabled:opacity-40"
          : "inline-flex h-14 min-w-[220px] max-w-[320px] items-center justify-center gap-2 rounded-full bg-[var(--tb-primary)] px-10 text-[15px] font-bold uppercase tracking-[.14em] text-[var(--tb-on-primary,#fff)] shadow-[0_10px_24px_-14px_rgba(0,0,0,.45)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
      }
    >
      {back ? <ArrowLeft className="size-4" /> : null}
      {label}
      {back ? null : <ArrowRight className="size-4" />}
    </button>
  );
}

const widthClass = { narrow: "max-w-2xl", normal: "max-w-3xl", wide: "max-w-5xl" } as const;
const spacingClass = { compact: "py-8 sm:py-10", normal: "py-12 sm:py-16", airy: "py-16 sm:py-24" } as const;
const lightText =
  "text-white [&_.text-ink]:text-white [&_.text-ink-secondary]:text-white/85 [&_.text-ink-muted]:text-white/70";

/** One section, drawn with its own composition. */
export function SectionFrame<B extends SectionBlock>({
  section,
  index,
  mediaUrl,
  renderBlock,
  children,
  headerEdit,
}: {
  section: LessonSection<B>;
  index: number;
  mediaUrl: (documentId: string) => string;
  renderBlock: (block: B) => React.ReactNode;
  /** Navigation drawn at the end of the section. */
  children?: React.ReactNode;
  /** Page builder: title and subtitle are typed directly on the page. */
  headerEdit?: { onTitle: (value: string) => void; onSubtitle: (value: string) => void; fr: boolean };
}) {
  const s = section.settings;
  const layout = s.layout ?? "standard";
  const imageId = s.imageDocumentId || s.backgroundDocumentId || null;
  const background = s.background ?? (layout === "cover" || layout === "banner" ? "image" : "white");
  const light =
    s.textColor === "light" ||
    (s.textColor !== "dark" && (background === "brand" || background === "dark"));
  const width = widthClass[s.width ?? "normal"];
  const spacing = spacingClass[s.spacing ?? "normal"];
  const center = s.align === "center" || layout === "statement";
  const bgStyle: React.CSSProperties =
    background === "brand"
      ? { background: "var(--tb-brand, var(--tb-primary))" }
      : background === "accent"
        ? ({ background: "var(--tb-accent)", "--tb-accent": "var(--tb-brand, var(--tb-primary))" } as React.CSSProperties)
        : background === "dark"
          ? { background: "#111827" }
          : background === "tint"
            ? { background: "color-mix(in srgb, var(--tb-brand, var(--tb-primary)) 7%, white)" }
            : {};
  // On a dark or coloured background, company-coloured details turn white.
  const invert = { "--tb-primary": "#ffffff", "--tb-on-primary": "var(--tb-brand, #24488f)" } as React.CSSProperties;
  const title = str(s.title);
  const subtitle = str(s.subtitle);
  const blocks = section.blocks;
  const body = (
    <>
      {blocks.map((block) =>
        FULL_BLEED_TYPES.has(block.type) && layout !== "split-left" && layout !== "split-right" ? (
          <div key={block.id} data-block-id={block.id} className="my-10">{renderBlock(block)}</div>
        ) : (
          <div key={block.id} data-block-id={block.id} className={`mx-auto my-10 ${layout.startsWith("split") ? "" : width} px-6 sm:px-10`}>
            {renderBlock(block)}
          </div>
        ),
      )}
      {children}
    </>
  );
  const editField = "w-full rounded-md bg-transparent outline-none ring-[var(--tb-primary,#24488f)]/40 placeholder:opacity-50 hover:ring-1 focus:ring-2";
  const heading = (big: boolean) =>
    headerEdit ? (
      <div className={center ? "text-center" : ""}>
        <input
          key={`t-${title}`}
          defaultValue={title}
          placeholder={headerEdit.fr ? "Titre de la page" : "Page title"}
          onBlur={(event) => { if (event.target.value !== title) headerEdit.onTitle(event.target.value); }}
          className={`${editField} ${big ? "text-[2.25rem] font-bold leading-[1.1] tracking-[-.025em] sm:text-[3rem]" : layout === "statement" ? "text-[1.9rem] font-bold leading-tight sm:text-[2.4rem]" : "text-[1.65rem] font-bold leading-tight tracking-[-.02em] text-ink sm:text-[1.85rem]"} ${center ? "text-center" : ""}`}
        />
        <input
          key={`s-${subtitle}`}
          defaultValue={subtitle}
          placeholder={headerEdit.fr ? "Sous-titre (facultatif)" : "Subtitle (optional)"}
          onBlur={(event) => { if (event.target.value !== subtitle) headerEdit.onSubtitle(event.target.value); }}
          className={`${editField} mt-3 text-[1.2rem] leading-relaxed sm:text-[1.35rem] ${light || big ? "opacity-90" : "text-ink-secondary"} ${center ? "text-center" : ""}`}
        />
      </div>
    ) : title || subtitle ? (
      <div className={center ? "text-center" : ""}>
        {title ? (
          <h2 className={big ? "text-[2.25rem] font-bold leading-[1.1] tracking-[-.025em] sm:text-[3rem]" : layout === "statement" ? "text-[1.9rem] font-bold leading-tight tracking-[-.02em] sm:text-[2.4rem]" : "text-[1.65rem] font-bold leading-tight tracking-[-.02em] text-ink sm:text-[1.85rem]"}>
            {title}
          </h2>
        ) : null}
        {subtitle ? <p className={`mt-3 text-[1.2rem] leading-relaxed sm:text-[1.35rem] ${light || big ? "opacity-90" : "text-ink-secondary"}`}>{subtitle}</p> : null}
      </div>
    ) : null;

  if (layout === "cover" || layout === "banner") {
    // With text under the picture, the picture stays short so the whole intro fits on one screen.
    const hasBody = blocks.length > 0 || Boolean(children);
    const heroHeight = hasBody
      ? layout === "cover" ? "min-h-[15rem] h-[34vh] max-h-[22rem]" : "min-h-[12rem] h-[26vh] max-h-[17rem]"
      : layout === "cover" ? "min-h-[68vh]" : "min-h-[42vh]";
    return (
      <section data-section-index={index} data-block-id={section.header?.id} className="scroll-mt-2">
        <div className={`relative isolate flex items-end overflow-hidden text-white ${heroHeight}`} style={imageId ? undefined : { background: "linear-gradient(135deg, var(--tb-primary), color-mix(in srgb, var(--tb-primary) 55%, black))" }}>
          {imageId ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={mediaUrl(imageId)} alt="" className="absolute inset-0 -z-10 size-full object-cover" />
          ) : null}
          <div className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(0,0,0,.05)_15%,rgba(0,0,0,.78)),linear-gradient(90deg,rgba(0,0,0,.35),transparent_65%)]" />
          <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }} className={`mx-auto w-full ${widthClass[s.width ?? "wide"]} px-6 sm:px-10 ${hasBody ? "pb-7 sm:pb-9" : "pb-12 sm:pb-16"}`}>
            <span className="mb-5 block h-1.5 w-16 bg-[var(--tb-accent)]" />
            {heading(true)}
          </motion.div>
        </div>
        {blocks.length || children ? <div className={`py-6 sm:py-8 [&>[data-block-id]]:my-5 ${light && background !== "image" ? lightText : ""}`} style={background === "image" ? {} : light ? { ...bgStyle, ...invert } : bgStyle}>{body}</div> : null}
      </section>
    );
  }

  if (layout === "split-left" || layout === "split-right") {
    return (
      <section data-section-index={index} data-block-id={section.header?.id} className={`scroll-mt-2 ${light ? lightText : ""}`} style={light ? { ...bgStyle, ...invert } : bgStyle}>
        <div className={`grid md:min-h-[32rem] md:grid-cols-2 ${layout === "split-right" ? "" : ""}`}>
          <div className={`relative min-h-[16rem] bg-surface-2 ${layout === "split-right" ? "md:order-2" : ""}`}>
            {imageId ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={mediaUrl(imageId)} alt="" className="absolute inset-0 size-full object-cover" />
            ) : null}
          </div>
          <div className={`flex flex-col justify-center ${spacing}`}>
            <div className="px-6 sm:px-10 lg:px-14">{heading(false)}</div>
            <div className="[&>div]:my-6 [&>div]:px-6 sm:[&>div]:px-10 lg:[&>div]:px-14">{body}</div>
          </div>
        </div>
      </section>
    );
  }

  const photo = background === "image" && imageId;
  return (
    <section data-section-index={index} data-block-id={section.header?.id} className={`relative isolate scroll-mt-2 ${spacing} ${light || (photo && s.textColor !== "dark") ? lightText : ""}`} style={light || (photo && s.textColor !== "dark") ? { ...bgStyle, ...invert } : bgStyle}>
      {photo ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={mediaUrl(imageId)} alt="" className="absolute inset-0 -z-10 size-full object-cover" />
          <div className="absolute inset-0 -z-10 bg-black/55" />
        </>
      ) : null}
      {title || subtitle || headerEdit ? <div className={`mx-auto ${width} px-6 sm:px-10`}>{heading(false)}</div> : null}
      <div className={title || subtitle || headerEdit ? "-mb-10 mt-0" : "-my-10"}>{body}</div>
    </section>
  );
}

/** The whole lesson, laid out with its presentation mode. */
/** Sequential mode: every component becomes its own step (the section look is kept). */
function oneComponentPerStep<B extends SectionBlock>(sections: LessonSection<B>[]): LessonSection<B>[] {
  return sections.flatMap((section) => {
    if (section.blocks.length <= 1) return [section];
    const plain = ["split-left", "split-right", "cover", "banner"].includes(section.settings.layout ?? "") ? "standard" : section.settings.layout;
    return section.blocks.map((block, index) => ({
      key: index === 0 ? section.key : `${section.key}:${block.id}`,
      header: index === 0 ? section.header : null,
      settings: index === 0 ? section.settings : { ...section.settings, title: "", subtitle: "", layout: plain },
      blocks: [block],
    }));
  });
}

export function SectionedLesson<B extends SectionBlock>({
  sections: lessonSections,
  mode,
  fr,
  revealed,
  isComplete,
  onAdvance,
  mediaUrl,
  renderBlock,
  end,
  busy,
  onSectionShown,
}: {
  sections: LessonSection<B>[];
  mode: PresentationMode;
  fr: boolean;
  /** Index of the furthest section the learner has reached. */
  revealed: number;
  /** True when the section's activities are all done. */
  isComplete: (section: LessonSection<B>) => boolean;
  /** Learner pressed Continue at the end of section `index`. */
  onAdvance: (index: number) => void;
  mediaUrl: (documentId: string) => string;
  renderBlock: (block: B) => React.ReactNode;
  /** Drawn after the last section (next lesson, certificate…). */
  end?: React.ReactNode;
  busy?: boolean;
  /** Sequential mode: called when another section is displayed. */
  onSectionShown?: (index: number) => void;
}) {
  const sections = mode === "sequential" ? oneComponentPerStep(lessonSections) : lessonSections;
  // `revealed` counts lesson sections; in sequential mode a section has several steps.
  const firstStepOf = (sectionIndex: number) =>
    Math.max(0, sections.findIndex((item) => item.key === lessonSections[Math.min(sectionIndex, lessonSections.length - 1)]?.key));
  const sectionOfStep = (stepIndex: number) =>
    Math.max(0, lessonSections.findIndex((item) => item.key === sections[stepIndex]?.key.split(":")[0]));
  const revealedStep = mode === "sequential" ? firstStepOf(revealed) : revealed;
  const last = sections.length - 1;
  const [current, setCurrent] = useState(Math.min(revealedStep, last));
  useEffect(() => setCurrent((value) => Math.max(value, Math.min(revealedStep, last))), [revealedStep, last]);
  const nav = (section: LessonSection<B>, index: number) => {
    if (index >= last) return null;
    const ready = section.settings.gate === "none" || isComplete(section);
    const label = section.settings.buttonLabel || t(fr, "Continue", "Continuer");
    const variant = section.settings.navigation === "full" ? "full" : "button";
    return (
      <div className={variant === "full" ? "mt-12" : "mx-auto mt-12 flex max-w-3xl flex-col items-center gap-3 px-6"}>
        {!ready ? (
          <p className="text-center text-sm font-semibold text-ink-muted">{t(fr, "Complete the activity above to continue.", "Terminez l’activité ci-dessus pour continuer.")}</p>
        ) : null}
        <NavButton
          label={label}
          variant={variant}
          disabled={!ready || busy}
          onClick={() => {
            // The start of each lesson section is recorded (resume point).
            const next = sections[index + 1];
            if (next && !next.key.includes(":")) onAdvance(sectionOfStep(index + 1) - 1);
            setCurrent(index + 1);
            onSectionShown?.(index + 1);
          }}
        />
      </div>
    );
  };

  if (mode === "sequential" || mode === "hybrid") {
    const section = sections[Math.min(current, last)]!;
    return (
      <>
        <div className="mx-auto flex max-w-5xl items-center gap-1.5 px-6 pb-3 sm:px-10" aria-label={t(fr, "Sections", "Sections")}>
          {sections.map((item, index) => (
            <span key={item.key} className={`h-1 flex-1 rounded-full transition ${index <= current ? "bg-[var(--tb-primary)]" : "bg-surface-3"}`} />
          ))}
        </div>
        <motion.div key={section.key} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.3 }}>
          <SectionFrame section={section} index={current} mediaUrl={mediaUrl} renderBlock={renderBlock}>
            {current < last ? nav(section, current) : null}
          </SectionFrame>
        </motion.div>
        <div className="mx-auto flex max-w-3xl items-center justify-between px-6 pt-6">
          {current > 0 ? (
            <NavButton back label={t(fr, "Previous", "Précédent")} onClick={() => { setCurrent(current - 1); onSectionShown?.(current - 1); }} />
          ) : <span />}
          <span className="text-sm font-semibold tabular-nums text-ink-muted">{current + 1} / {sections.length}</span>
        </div>
        {current === last ? end : null}
      </>
    );
  }

  return (
    <>
      {sections.map((section, index) => (
        <SectionFrame key={section.key} section={section} index={index} mediaUrl={mediaUrl} renderBlock={renderBlock} />
      ))}
      {end}
    </>
  );
}
