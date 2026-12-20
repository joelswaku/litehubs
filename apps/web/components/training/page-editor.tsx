"use client";

/**
 * Page builder: one page of a lesson (a section and the components shown with
 * it), edited as the learner sees it. Elements to add at the top, the page
 * underneath; texts are typed directly on the page, other components open a
 * side panel; elements can be dragged to reorder them.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, GripVertical, Palette, Pencil, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { del, get, orgApiUrl, orgUrl, patch, post, put } from "@/lib/api";
import { BLOCK_CATALOG, BLOCK_GROUPS, COMPLETABLE_TYPES, blockDefinition, blockName, defaultContent, isPassiveBlock } from "./block-catalog";
import { BlockContentEditor, type LibraryImage } from "./block-editor";
import { BasicPreview, type BuilderBlock } from "./lesson-preview";
import { SectionFrame, type SectionSettings } from "./lesson-sections";
import { RICH_BLOCK_TYPES, RichBlockView, type RichBlock } from "./rich-blocks";

export type LibraryDocument = { id: string; name: string; mimeType: string };
type Block = BuilderBlock & { content?: Record<string, unknown> | null; is_required?: boolean };
const t = (fr: boolean, en: string, french: string) => (fr ? french : en);
const isBreak = (block: Block) => ["section", "continue"].includes(block.block_type);
const MEDIA: Record<string, (mime: string) => boolean> = {
  image: (mime) => mime.startsWith("image/"),
  video: (mime) => mime.startsWith("video/"),
  audio: (mime) => mime.startsWith("audio/"),
  document: (mime) => mime === "application/pdf",
  file: () => true,
};
/** True when the learner must do this element before "Continue" unlocks. */
export const blocksContinue = (block: Block) =>
  block.content?.requireCompletion === true && COMPLETABLE_TYPES.has(block.block_type)
    ? true
    : !isPassiveBlock(block) && block.is_required !== false;
/** Components typed directly on the page. */
const INLINE = new Set(["text", "heading", "callout", "quote"]);

/** The lesson cut into pages: [header, items]. */
export function lessonPages(blocks: Block[]) {
  const pages: Array<{ header: Block | null; items: Block[] }> = [];
  for (const block of blocks) {
    if (isBreak(block) || !pages.length) pages.push({ header: isBreak(block) ? block : null, items: [] });
    if (!isBreak(block)) pages.at(-1)!.items.push(block);
  }
  return pages;
}

export function PageEditor({
  orgSlug,
  fr,
  lessonId,
  lessonTitle,
  blocks,
  pageIndex,
  focusBlockId,
  documents,
  onPageChange,
  onChanged,
  onClose,
}: {
  orgSlug: string;
  fr: boolean;
  lessonId: string;
  lessonTitle: string;
  /** Every block of the lesson, in order. */
  blocks: Block[];
  pageIndex: number;
  /** Element to open when the builder opens (the one the admin clicked "Edit" on). */
  focusBlockId?: string | null;
  documents: LibraryDocument[];
  onPageChange: (index: number) => void;
  /** Reload the builder data after a change. */
  onChanged: () => Promise<unknown> | void;
  onClose: () => void;
}) {
  const pages = useMemo(() => lessonPages(blocks), [blocks]);
  const page = pages[Math.min(pageIndex, pages.length - 1)] ?? { header: null, items: [] };
  const [selected, setSelected] = useState<string | null>(null);
  const [panel, setPanel] = useState<"block" | "page" | null>(null);
  const [draft, setDraft] = useState<{ type: string; title: string; content: Record<string, unknown>; documentId: string; externalUrl: string; isRequired: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [newType, setNewType] = useState<string | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const branding = useQuery({
    queryKey: ["training-branding", orgSlug],
    queryFn: () => get<{ branding: { primaryColor: string; accentColor: string } }>(orgUrl(orgSlug, "training-branding")),
  });
  const media = (id?: string | null) => (id ? orgApiUrl(orgSlug, `documents/${id}/preview`) : null);
  const images: LibraryImage[] = documents.filter((doc) => doc.mimeType.startsWith("image/")).map((doc) => ({ id: doc.id, name: doc.name }));
  const selectedBlock = blocks.find((block) => block.id === selected) ?? null;
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current && focusBlockId) {
      focused.current = true;
      const block = blocks.find((item) => item.id === focusBlockId);
      if (block && isBreak(block)) { if (block.block_type === "section") openPageFor(block); return; }
      if (block) { if (INLINE.has(block.block_type)) setSelected(block.id); else openBlock(block); return; }
    }
    setSelected(null);
    setPanel(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageIndex]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (panel) setPanel(null);
      else onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [panel, onClose]);

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      await onChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };
  const save = (blockId: string, body: Record<string, unknown>) => run(() => patch(orgUrl(orgSlug, `training-blocks/${blockId}`), body));
  const allIds = blocks.map((block) => block.id);
  /** New order of the whole lesson with this page's items rearranged. */
  const withPageItems = (items: string[]) => {
    const pageIds = new Set(page.items.map((block) => block.id));
    const first = page.header ? allIds.indexOf(page.header.id) + 1 : allIds.findIndex((id) => pageIds.has(id));
    const before = allIds.slice(0, Math.max(0, first)).filter((id) => !pageIds.has(id));
    const after = allIds.slice(Math.max(0, first)).filter((id) => !pageIds.has(id));
    return [...before, ...items, ...after];
  };
  const reorderItems = (items: string[]) => run(() => put(orgUrl(orgSlug, `training-lessons/${lessonId}/block-order`), { blockIds: withPageItems(items) }));
  const move = (blockId: string, delta: number) => {
    const items = page.items.map((block) => block.id);
    const from = items.indexOf(blockId);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= items.length) return;
    items.splice(to, 0, items.splice(from, 1)[0]!);
    void reorderItems(items);
  };
  /** Drop at a position among this page's elements: a new component from the bar, or an element of the page. */
  const dropAt = (position: number) => {
    const type = newType;
    setNewType(null);
    setDropIndex(null);
    if (type) { void add(type, position); return; }
    if (!dragId) return;
    const items = page.items.map((block) => block.id);
    const from = items.indexOf(dragId);
    if (from < 0) return;
    items.splice(from, 1);
    items.splice(from < position ? position - 1 : position, 0, dragId);
    if (items.join() !== page.items.map((block) => block.id).join()) void reorderItems(items);
  };
  const dragging = Boolean(newType || dragId);
  const positionFrom = (event: React.DragEvent, index: number) => {
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    return event.clientY < box.top + box.height / 2 ? index : index + 1;
  };
  /** Adds a component; `at` = position among this page's elements (default: after the selected one, else at the end). */
  const add = (type: string, at?: number) =>
    run(async () => {
      const content = defaultContent(type, fr);
      const result = await post<{ block?: { id: string } }>(orgUrl(orgSlug, `training-lessons/${lessonId}/blocks`), {
        blockType: type,
        title: null,
        content,
        sortOrder: 0,
        isRequired: !isPassiveBlock({ type, content }),
        minimumWatchedPercent: 90,
        allowDownload: false,
      });
      const newId = result?.block?.id;
      if (!newId) return;
      // After the selected element of this page, else at the end of the page.
      const items = page.items.map((block) => block.id);
      const position = at ?? (selected && items.includes(selected) ? items.indexOf(selected) + 1 : items.length);
      items.splice(position, 0, newId);
      const ids = withPageItems(items).filter((id, index, list) => list.indexOf(id) === index);
      if (!ids.includes(newId)) ids.push(newId);
      await put(orgUrl(orgSlug, `training-lessons/${lessonId}/block-order`), { blockIds: ids });
      setSelected(newId);
      if (!INLINE.has(type)) openBlock({ id: newId, block_type: type, title: null, content, document_id: null, external_url: null, is_required: true });
    });
  const remove = (blockId: string) =>
    run(async () => {
      await del(orgUrl(orgSlug, `training-blocks/${blockId}`));
      if (selected === blockId) setSelected(null);
      setPanel(null);
    });
  function openBlock(block: Block) {
    setSelected(block.id);
    setDraft({
      type: block.block_type,
      title: block.title ?? "",
      content: { ...(block.content ?? {}) },
      documentId: block.document_id ?? "",
      externalUrl: block.external_url ?? "",
      isRequired: block.is_required !== false,
    });
    setPanel("block");
  }
  function openPageFor(header: Block) {
    setSelected(header.id);
    setDraft({ type: "section", title: header.title ?? "", content: { ...(header.content ?? {}) }, documentId: "", externalUrl: "", isRequired: false });
    setPanel("page");
  }
  const openPage = () => { if (page.header) openPageFor(page.header); };
  const saveDraft = () => {
    if (!draft || !selected) return;
    const content = draft.type === "section" ? draft.content : draft.content;
    void save(selected, {
      title: draft.type === "section" ? String(draft.content.title ?? "") || null : draft.title || null,
      content,
      documentId: MEDIA[draft.type] ? draft.documentId || null : null,
      externalUrl: draft.type === "link" ? draft.externalUrl || null : null,
      isRequired: draft.isRequired,
    }).then(() => setPanel(null));
  };
  const setHeader = (patchContent: Record<string, unknown>) => {
    if (!page.header) return;
    const content = { ...(page.header.content ?? {}), ...patchContent };
    void save(page.header.id, { content, title: String(content.title ?? "") || null });
  };

  const style = {
    "--tb-primary": branding.data?.branding.primaryColor ?? "#24488f",
    "--tb-brand": branding.data?.branding.primaryColor ?? "#24488f",
    "--tb-accent": branding.data?.branding.accentColor ?? "#6643ae",
  } as React.CSSProperties;

  const renderElement = (raw: Block) => {
    const block: RichBlock = { id: raw.id, type: raw.block_type, title: raw.title, content: raw.content ?? {}, documentId: raw.document_id };
    const active = selected === raw.id;
    const index = page.items.findIndex((item) => item.id === raw.id);
    const inline = INLINE.has(raw.block_type) && active && panel !== "block";
    return (
      <div
        draggable={!inline}
        onDragStart={() => setDragId(raw.id)}
        onDragEnd={() => setDragId(null)}
        onDragOver={(event) => { event.preventDefault(); setDropIndex(positionFrom(event, index)); }}
        onDrop={(event) => { event.preventDefault(); dropAt(positionFrom(event, index)); setDragId(null); }}
        onClick={(event) => {
          event.stopPropagation();
          if (INLINE.has(raw.block_type)) { setSelected(raw.id); if (panel === "block") setPanel(null); }
          else openBlock(raw);
        }}
        data-drop-before={dragging && dropIndex === index ? "" : undefined}
        data-drop-after={dragging && dropIndex === index + 1 && index === page.items.length - 1 ? "" : undefined}
        className={`group relative -mx-3 cursor-pointer before:pointer-events-none before:absolute before:inset-x-0 before:-top-1.5 before:h-1 before:rounded-full data-[drop-before]:before:bg-[var(--tb-primary)] after:pointer-events-none after:absolute after:inset-x-0 after:-bottom-1.5 after:h-1 after:rounded-full data-[drop-after]:after:bg-[var(--tb-primary)] rounded-xl px-3 py-2 transition ${active ? "ring-2 ring-[var(--tb-primary)]" : "hover:ring-1 hover:ring-[var(--tb-primary)]/40"} ${dragId === raw.id ? "opacity-50" : ""}`}
      >
        <div className={`absolute -top-3 right-2 z-10 items-center gap-0.5 rounded-full border border-border bg-surface-1 px-1.5 py-0.5 text-ink-secondary shadow-sm ${active ? "flex" : "hidden group-hover:flex"}`} onClick={(event) => event.stopPropagation()}>
          <span className="px-1 text-[11px] font-semibold">{blockName(raw.block_type, fr)}</span>
          <span className="cursor-grab p-1" title={t(fr, "Drag", "Glisser")}><GripVertical className="size-3.5" /></span>
          <button type="button" className="rounded p-1 hover:bg-surface-2 disabled:opacity-30" disabled={index <= 0 || busy} onClick={() => move(raw.id, -1)} aria-label={t(fr, "Up", "Monter")}><ArrowUp className="size-3.5" /></button>
          <button type="button" className="rounded p-1 hover:bg-surface-2 disabled:opacity-30" disabled={index >= page.items.length - 1 || busy} onClick={() => move(raw.id, 1)} aria-label={t(fr, "Down", "Descendre")}><ArrowDown className="size-3.5" /></button>
          <button type="button" className="rounded p-1 hover:bg-surface-2" onClick={() => openBlock(raw)} aria-label={t(fr, "Edit", "Modifier")}><Pencil className="size-3.5" /></button>
          <button type="button" className="rounded p-1 text-critical hover:bg-critical/10" disabled={busy} onClick={() => { if (window.confirm(t(fr, "Delete this element?", "Supprimer cet élément ?"))) void remove(raw.id); }} aria-label={t(fr, "Delete", "Supprimer")}><Trash2 className="size-3.5" /></button>
        </div>
        {blocksContinue(raw) ? (
          <span className="absolute -left-1 -top-3 z-10 rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-black uppercase tracking-[.08em] text-white shadow-sm">
            {t(fr, "Required · locks Continue", "Obligatoire · bloque « Continuer »")}
          </span>
        ) : !isPassiveBlock(raw) ? (
          <span className="absolute -left-1 -top-3 z-10 rounded-full bg-surface-2 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[.08em] text-ink-muted shadow-sm">
            {t(fr, "Optional", "Facultatif")}
          </span>
        ) : null}
        {inline ? <InlineEditor fr={fr} block={raw} onSave={(body) => save(raw.id, body)} /> : RICH_BLOCK_TYPES.has(block.type) ? (
          <div className="pointer-events-none"><RichBlockView block={block} fr={fr} mediaUrl={(id) => media(id ?? block.documentId)} /></div>
        ) : (
          <div className="pointer-events-none"><BasicPreview block={block} raw={raw} fr={fr} media={media} /></div>
        )}
      </div>
    );
  };

  const settings = (page.header?.block_type === "section" ? page.header.content : {}) as SectionSettings;
  return (
    <div style={style} className="fixed inset-0 z-[80] flex flex-col bg-page" role="dialog" aria-modal="true">
      {/* Top bar */}
      <div className="flex h-14 shrink-0 items-center gap-2 border-b border-border bg-surface-1 px-3">
        <Button type="button" size="sm" variant="ghost" onClick={onClose}><X className="size-4" />{t(fr, "Close", "Fermer")}</Button>
        <div className="min-w-0 flex-1 text-center">
          <p className="truncate text-sm font-semibold text-ink">{lessonTitle}</p>
          <p className="text-[11px] font-bold uppercase tracking-[.12em] text-ink-muted">{t(fr, `Page ${pageIndex + 1} of ${pages.length}`, `Page ${pageIndex + 1} sur ${pages.length}`)}{busy ? ` · ${t(fr, "saving…", "enregistrement…")}` : ""}</p>
        </div>
        <Button type="button" size="sm" variant="secondary" disabled={pageIndex === 0} onClick={() => onPageChange(pageIndex - 1)}><ArrowLeft className="size-4" /></Button>
        <Button type="button" size="sm" variant="secondary" disabled={pageIndex >= pages.length - 1} onClick={() => onPageChange(pageIndex + 1)}><ArrowRight className="size-4" /></Button>
      </div>
      {/* Elements to add */}
      <div className="shrink-0 border-b border-border bg-surface-1 px-3 py-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <span className="text-[11px] font-black uppercase tracking-[.12em] text-ink-muted">{t(fr, "Add to this page — click, or drag where you want it", "Ajouter à cette page — cliquez, ou glissez à l’endroit voulu")}</span>
          {BLOCK_GROUPS.filter((group) => group.id !== "pacing").map((group) => (
            <div key={group.id} className="flex flex-wrap items-center gap-1">
              <span className="text-[11px] font-semibold text-ink-muted">{fr ? group.fr : group.en} :</span>
              {BLOCK_CATALOG.filter((item) => item.group === group.id).map((item) => (
                <button key={item.type} type="button" disabled={busy} draggable title={fr ? item.hintFr : item.hintEn} onDragStart={(event) => { event.dataTransfer.setData("text/plain", item.type); event.dataTransfer.effectAllowed = "copy"; setNewType(item.type); }} onDragEnd={() => { setNewType(null); setDropIndex(null); }} onClick={() => void add(item.type)} className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-2/60 px-2.5 py-1 text-xs text-ink transition hover:border-[var(--tb-primary)] hover:text-[var(--tb-primary)] disabled:opacity-50">
                  <Plus className="size-3" />{fr ? item.fr : item.en}
                </button>
              ))}
            </div>
          ))}
        </div>
        {error ? <p className="mt-1 text-xs text-critical">{error}</p> : null}
      </div>
      <div className="flex min-h-0 flex-1">
        {/* The page, as the learner sees it */}
        <div className="min-h-0 flex-1 overflow-y-auto bg-surface-3/40 p-3 sm:p-6" onClick={() => { setSelected(null); if (panel === "block") setPanel(null); }}>
          <div className="mx-auto max-w-5xl overflow-hidden rounded-2xl bg-surface-1 shadow-lg">
            {page.header ? (
              <div className="flex justify-end border-b border-border bg-surface-2/50 px-3 py-1.5">
                <Button type="button" size="sm" variant="secondary" onClick={(event) => { event.stopPropagation(); openPage(); }}>
                  <Palette className="size-4" />{t(fr, "Page look (photo, background…)", "Apparence de la page (photo, fond…)")}
                </Button>
              </div>
            ) : null}
            <SectionFrame
              section={{ key: page.header?.id ?? "start", header: null, settings, blocks: page.items.map((block) => ({ ...block, type: block.block_type, content: block.content ?? {} })) as any }}
              index={0}
              mediaUrl={(id) => media(id) ?? ""}
              renderBlock={(block: any) => renderElement(blocks.find((item) => item.id === block.id)!)}
              headerEdit={page.header?.block_type === "section" ? { fr, onTitle: (value) => setHeader({ title: value }), onSubtitle: (value) => setHeader({ subtitle: value }) } : undefined}
            >
              {!page.items.length || dragging ? (
                <div
                  onDragOver={(event) => { event.preventDefault(); setDropIndex(page.items.length); }}
                  onDrop={(event) => { event.preventDefault(); dropAt(page.items.length); setDragId(null); }}
                  className={`mx-auto my-4 max-w-3xl rounded-xl border-2 border-dashed px-6 py-6 text-center text-sm ${dragging && dropIndex === page.items.length ? "border-[var(--tb-primary)] text-[var(--tb-primary)]" : "border-border text-ink-muted"}`}
                >
                  {page.items.length ? t(fr, "Drop here to put it at the end of the page", "Déposez ici pour le mettre à la fin de la page") : t(fr, "This page is empty: click or drag an element from the bar above.", "Cette page est vide : cliquez ou glissez un élément de la barre du haut.")}
                </div>
              ) : null}
            </SectionFrame>
            {(() => {
              const required = page.items.filter(blocksContinue);
              const free = settings.gate === "none";
              return (
                <div className={`mx-auto mb-3 max-w-3xl rounded-xl border px-4 py-2.5 text-center text-xs ${required.length && !free ? "border-amber-400/60 bg-amber-50 text-amber-900" : "border-border bg-surface-2/60 text-ink-secondary"}`}>
                  {free
                    ? t(fr, "“Continue” is always active on this page (setting in Page look → More settings).", "« Continuer » est toujours actif sur cette page (réglage dans Apparence de la page → Plus de réglages).")
                    : required.length
                      ? `${t(fr, "“Continue” unlocks when the learner has done:", "« Continuer » se débloque quand l’employé a fait :")} ${required.map((block) => block.title || blockName(block.block_type, fr)).join(" · ")}`
                      : t(fr, "Nothing required on this page: “Continue” is active right away.", "Rien d’obligatoire sur cette page : « Continuer » est actif tout de suite.")}
                </div>
              );
            })()}
            <div className="mx-auto flex max-w-3xl justify-center px-6 pb-8">
              <span className="inline-flex h-12 min-w-[200px] items-center justify-center rounded-full bg-[var(--tb-primary)] px-8 text-sm font-bold uppercase tracking-[.14em] text-white opacity-60">
                {String(settings.buttonLabel || "") || t(fr, "Continue", "Continuer")}
              </span>
            </div>
          </div>
          <p className="mx-auto mt-3 max-w-5xl text-center text-xs text-ink-muted">
            {t(fr, "Click a text to type in it. Click another element to edit it on the right. Drag elements to reorder them.", "Cliquez sur un texte pour écrire dedans. Cliquez sur un autre élément pour le modifier à droite. Glissez les éléments pour les réorganiser.")}
          </p>
        </div>
        {/* Side panel */}
        {panel && draft ? (
          <aside className="flex w-full max-w-md shrink-0 flex-col border-l border-border bg-surface-1">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <p className="text-sm font-semibold text-ink">{panel === "page" ? t(fr, "Page look", "Apparence de la page") : blockName(draft.type, fr)}</p>
              <button type="button" className="rounded p-1 text-ink-muted hover:bg-surface-2" onClick={() => setPanel(null)} aria-label={t(fr, "Close", "Fermer")}><X className="size-4" /></button>
            </div>
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
              {panel === "block" && draft.type !== "section" ? (
                <>
                  <p className="text-xs text-ink-muted">{(() => { const item = blockDefinition(draft.type); return item ? (fr ? item.hintFr : item.hintEn) : ""; })()}</p>
                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold text-ink">{t(fr, "Title (optional)", "Titre (facultatif)")}</span>
                    <Input value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
                  </label>
                  {MEDIA[draft.type] ? (
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-ink">{t(fr, "File from the library", "Fichier de la bibliothèque")}</span>
                      <select className="h-9 w-full rounded-md border border-border-strong bg-surface-1 px-3 text-sm text-ink" value={draft.documentId} onChange={(event) => setDraft({ ...draft, documentId: event.target.value })}>
                        <option value="">{t(fr, "No file", "Aucun fichier")}</option>
                        {documents.filter((doc) => MEDIA[draft.type]!(doc.mimeType)).map((doc) => <option key={doc.id} value={doc.id}>{doc.name}</option>)}
                      </select>
                      <span className="block text-[11px] text-ink-muted">{t(fr, "To upload a new file, use “Add a component” in the lesson outline, or the company documents.", "Pour téléverser un nouveau fichier, passez par les Documents de l’entreprise ou « Ajouter un composant » dans le parcours.")}</span>
                    </label>
                  ) : null}
                  {draft.type === "link" ? (
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-ink">URL</span>
                      <Input type="url" value={draft.externalUrl} onChange={(event) => setDraft({ ...draft, externalUrl: event.target.value })} placeholder="https://…" />
                    </label>
                  ) : null}
                  {!isPassiveBlock({ type: draft.type, content: {} }) ? (
                    <label className="flex items-start gap-2 rounded-lg border border-amber-400/60 bg-amber-50 p-3 text-sm text-ink">
                      <input type="checkbox" className="mt-0.5" checked={draft.isRequired} onChange={(event) => setDraft({ ...draft, isRequired: event.target.checked })} />
                      <span>
                        <b>{t(fr, "Required", "Obligatoire")}</b>
                        <span className="block text-xs text-ink-secondary">{t(fr, "The learner must complete it before “Continue” unlocks, and it counts for lesson completion.", "L’employé doit le faire avant que « Continuer » se débloque, et il compte pour terminer la leçon.")}</span>
                      </span>
                    </label>
                  ) : null}
                  <BlockContentEditor type={draft.type} value={draft.content} onChange={(content) => setDraft({ ...draft, content })} fr={fr} images={images} imageUrl={(id) => media(id) ?? ""} />
                </>
              ) : (
                <BlockContentEditor type="section" value={draft.content} onChange={(content) => setDraft({ ...draft, content })} fr={fr} images={images} imageUrl={(id) => media(id) ?? ""} />
              )}
            </div>
            <div className="flex gap-2 border-t border-border p-3">
              <Button type="button" loading={busy} onClick={saveDraft}>{t(fr, "Save", "Enregistrer")}</Button>
              <Button type="button" variant="secondary" onClick={() => setPanel(null)}>{t(fr, "Cancel", "Annuler")}</Button>
            </div>
          </aside>
        ) : null}
      </div>
      {selectedBlock && panel === null && !INLINE.has(selectedBlock.block_type) ? null : null}
    </div>
  );
}

/** Text typed directly on the page; saved when the field is left. */
function InlineEditor({ fr, block, onSave }: { fr: boolean; block: Block; onSave: (body: Record<string, unknown>) => Promise<unknown> | void }) {
  const content = block.content ?? {};
  const key = block.block_type === "callout" ? "message" : "body";
  const [text, setText] = useState(String(content[key] ?? ""));
  const [title, setTitle] = useState(String(block.title ?? ""));
  const [author, setAuthor] = useState(String(content.author ?? ""));
  const area = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.focus();
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, []);
  const commit = () => {
    const changed = text !== String(content[key] ?? "") || title !== String(block.title ?? "") || author !== String(content.author ?? "");
    if (!changed) return;
    void onSave({ title: block.block_type === "callout" ? title || null : block.title ?? null, content: { ...content, [key]: text, ...(block.block_type === "quote" ? { author } : {}) } });
  };
  const size =
    block.block_type === "heading" ? "text-center text-[1.8rem] font-bold" :
    block.block_type === "callout" ? "text-[1.45rem] font-semibold" :
    block.block_type === "quote" ? "text-center text-[1.6rem] font-medium" : "text-[18px] leading-[1.75]";
  return (
    <div onClick={(event) => event.stopPropagation()} className="space-y-2">
      {block.block_type === "callout" ? (
        <input value={title} onChange={(event) => setTitle(event.target.value)} onBlur={commit} placeholder={t(fr, "Label (e.g. Key point)", "Étiquette (ex. À retenir)")} className="w-full rounded bg-transparent text-[13px] font-bold uppercase tracking-[.16em] text-[var(--tb-primary)] outline-none ring-[var(--tb-primary)]/40 focus:ring-2" />
      ) : null}
      <textarea
        ref={area}
        value={text}
        onChange={(event) => { setText(event.target.value); event.target.style.height = "auto"; event.target.style.height = `${event.target.scrollHeight}px`; }}
        onBlur={commit}
        placeholder={t(fr, "Type here…", "Écrivez ici…")}
        className={`w-full resize-none rounded-lg bg-[var(--tb-primary)]/[.04] p-2 text-ink outline-none ring-2 ring-[var(--tb-primary)]/40 ${size}`}
      />
      {block.block_type === "quote" ? (
        <input value={author} onChange={(event) => setAuthor(event.target.value)} onBlur={commit} placeholder={t(fr, "Author", "Auteur")} className="w-full rounded bg-transparent text-center text-xs font-bold uppercase tracking-[.18em] text-ink-muted outline-none ring-[var(--tb-primary)]/40 focus:ring-2" />
      ) : null}
      {block.block_type === "text" ? (
        <p className="text-[11px] text-ink-muted">{t(fr, "# title · - bullet · 1. step · **bold** · *italic* — saved when you click elsewhere.", "# titre · - puce · 1. étape · **gras** · *italique* — enregistré quand vous cliquez ailleurs.")}</p>
      ) : null}
    </div>
  );
}
