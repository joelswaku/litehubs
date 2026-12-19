"use client";

/**
 * Visual editors for each learning component of the course builder: the
 * administrator fills forms and lists, never JSON. The value is the block's
 * `content` object, saved as is by the API.
 */
import { useRef } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Input, Textarea } from "@/components/ui/input";
import { COMPLETABLE_TYPES, itemId } from "./block-catalog";

type Row = Record<string, unknown>;
type Content = Record<string, unknown>;
export type LibraryImage = { id: string; name: string };

const rows = (value: unknown): Row[] =>
  Array.isArray(value) ? value.filter((item): item is Row => Boolean(item) && typeof item === "object") : [];
const str = (value: unknown) => String(value ?? "");
const t = (fr: boolean, en: string, french: string) => (fr ? french : en);
const selectClass = "h-9 w-full rounded-md border border-border-strong bg-surface-1 px-3 text-sm text-ink";

function L({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-semibold text-ink">{label}</span>
      {children}
      {hint ? <span className="block text-[11px] leading-4 text-ink-muted">{hint}</span> : null}
    </label>
  );
}

/** Ordered list of items with add, remove, move up and down. */
function ListEditor({
  fr,
  items,
  onChange,
  make,
  addLabel,
  render,
  min = 0,
}: {
  fr: boolean;
  items: Row[];
  onChange: (items: Row[]) => void;
  make: () => Row;
  addLabel: string;
  render: (item: Row, update: (patch: Row) => void, index: number) => React.ReactNode;
  min?: number;
}) {
  const set = (index: number, patch: Row) => onChange(items.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length) return;
    const next = [...items];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item!);
    onChange(next);
  };
  return (
    <div className="space-y-2">
      {items.map((item, index) => (
        <div key={str(item.id) || index} className="flex gap-2 rounded-xl border border-border bg-surface-1 p-3">
          <span className="grid size-6 shrink-0 place-items-center rounded-md bg-surface-2 text-[11px] font-bold text-ink-muted">{index + 1}</span>
          <div className="min-w-0 flex-1 space-y-2">{render(item, (patch) => set(index, patch), index)}</div>
          <div className="flex shrink-0 flex-col gap-1">
            <button type="button" onClick={() => move(index, index - 1)} disabled={index === 0} className="rounded p-1 text-ink-muted hover:bg-surface-2 disabled:opacity-30" aria-label={t(fr, "Move up", "Monter")}><ArrowUp className="size-3.5" /></button>
            <button type="button" onClick={() => move(index, index + 1)} disabled={index === items.length - 1} className="rounded p-1 text-ink-muted hover:bg-surface-2 disabled:opacity-30" aria-label={t(fr, "Move down", "Descendre")}><ArrowDown className="size-3.5" /></button>
            <button type="button" onClick={() => onChange(items.filter((_, i) => i !== index))} disabled={items.length <= min} className="rounded p-1 text-critical hover:bg-critical/10 disabled:opacity-30" aria-label={t(fr, "Remove", "Retirer")}><Trash2 className="size-3.5" /></button>
          </div>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...items, make()])} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-dashed border-border-strong px-3 text-xs font-semibold text-ink-secondary hover:bg-surface-2">
        <Plus className="size-3.5" />{addLabel}
      </button>
    </div>
  );
}

function ImageSelect({ fr, images, value, onChange, label }: { fr: boolean; images: LibraryImage[]; value: string; onChange: (id: string) => void; label: string }) {
  return (
    <L label={label} hint={images.length ? undefined : t(fr, "Upload an image below first (Upload a course file).", "Téléversez d’abord une image plus bas (Téléverser un fichier de cours).")}>
      <select className={selectClass} value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">{t(fr, "No image", "Aucune image")}</option>
        {images.map((image) => <option key={image.id} value={image.id}>{image.name}</option>)}
      </select>
    </L>
  );
}

const textEditor = (fr: boolean, content: Content, set: (patch: Content) => void, key = "body", rowsCount = 6, label?: string, hint?: string) => (
  <L label={label ?? t(fr, "Text", "Texte")} hint={hint ?? t(fr, "# title, - bullet, 1. step, **bold**, *italic*", "# titre, - puce, 1. étape, **gras**, *italique*")}>
    <Textarea rows={rowsCount} value={str(content[key])} onChange={(event) => set({ [key]: event.target.value })} />
  </L>
);

export function BlockContentEditor({
  type,
  value,
  onChange,
  fr,
  images,
  imageUrl,
}: {
  type: string;
  value: Content;
  onChange: (value: Content) => void;
  fr: boolean;
  images: LibraryImage[];
  /** Preview URL of a library image (for placing hotspot points). */
  imageUrl: (documentId: string) => string;
}) {
  const set = (patch: Content) => onChange({ ...value, ...patch });
  if (COMPLETABLE_TYPES.has(type) && value.__wrapped !== true)
    return (
      <div className="space-y-3">
        <label className="flex items-start gap-2 rounded-lg border border-brand/30 bg-brand/[.05] p-3 text-sm text-ink">
          <input type="checkbox" className="mt-0.5" checked={value.requireCompletion === true} onChange={(event) => set({ requireCompletion: event.target.checked })} />
          <span>
            <b>{t(fr, "Activity: the learner must open everything", "Activité : l’employé doit tout ouvrir")}</b>
            <span className="block text-xs text-ink-secondary">{t(fr, "Every card / section / tab / point must be opened, then “I understand” unlocks Continue.", "Chaque carte / section / onglet / point doit être ouvert, puis « J’ai compris » débloque Continuer.")}</span>
          </span>
        </label>
        <BlockContentEditor type={type} value={{ ...value, __wrapped: true }} onChange={(next) => { const { __wrapped, ...rest } = next; void __wrapped; onChange(rest); }} fr={fr} images={images} imageUrl={imageUrl} />
      </div>
    );
  switch (type) {
    case "heading":
      return textEditor(fr, value, set, "body", 2, t(fr, "Section title", "Titre de la section"), " ");
    case "text":
      return textEditor(fr, value, set, "body", 8);
    case "callout":
      return textEditor(fr, value, set, "message", 3, t(fr, "Message", "Message"), " ");
    case "reflection":
      return textEditor(fr, value, set, "body", 3, t(fr, "Question asked to the learner", "Question posée à l’apprenant"));
    case "acknowledgment":
      return textEditor(fr, value, set, "body", 3, t(fr, "Rule the learner commits to", "Règle à laquelle l’apprenant s’engage"));
    case "supervisor_verification":
      return textEditor(fr, value, set, "body", 3, t(fr, "What the supervisor observes", "Ce que le responsable observe"));
    case "image":
    case "video":
    case "audio":
    case "document":
    case "file":
    case "link":
      return textEditor(fr, value, set, "body", 3, t(fr, "Description (optional)", "Description (facultatif)"), type === "image" ? t(fr, "Shown over the picture with the title.", "Affichée sur l’image avec le titre.") : " ");
    case "banner":
      return (
        <div className="space-y-3">
          {textEditor(fr, value, set, "body", 2, t(fr, "Big statement", "Grande phrase"), " ")}
          <L label={t(fr, "Subtitle", "Sous-titre")}><Input value={str(value.subtitle)} onChange={(event) => set({ subtitle: event.target.value })} /></L>
          <ImageSelect fr={fr} images={images} label={t(fr, "Background photo", "Photo de fond")} value={str(value.backgroundDocumentId)} onChange={(id) => set({ backgroundDocumentId: id || null })} />
        </div>
      );
    case "quote":
      return (
        <div className="space-y-3">
          {textEditor(fr, value, set, "body", 3, t(fr, "Quote", "Citation"), " ")}
          <L label={t(fr, "Author", "Auteur")}><Input value={str(value.author)} onChange={(event) => set({ author: event.target.value })} /></L>
        </div>
      );
    case "section":
      return <SectionEditor fr={fr} value={value} onChange={onChange} images={images} />;
    case "continue":
      return (
        <L label={t(fr, "Button text", "Texte du bouton")} hint={t(fr, "Empty = CONTINUE. What follows stays hidden until the learner clicks.", "Vide = CONTINUER. La suite reste cachée jusqu’au clic.")}>
          <Input value={str(value.label)} onChange={(event) => set({ label: event.target.value })} />
        </L>
      );
    case "gallery":
      return (
        <ListEditor fr={fr} items={rows(value.images)} onChange={(items) => set({ images: items })} make={() => ({ id: itemId("img"), documentId: "", caption: "" })} addLabel={t(fr, "Add a picture", "Ajouter une image")}
          render={(item, update) => (
            <>
              <ImageSelect fr={fr} images={images} label={t(fr, "Picture", "Image")} value={str(item.documentId)} onChange={(id) => update({ documentId: id })} />
              <L label={t(fr, "Caption", "Légende")}><Input value={str(item.caption)} onChange={(event) => update({ caption: event.target.value })} /></L>
            </>
          )} />
      );
    case "accordion":
    case "tabs":
      return (
        <ListEditor fr={fr} min={1} items={rows(value.items)} onChange={(items) => set({ items })} make={() => ({ id: itemId("it"), title: "", body: "" })} addLabel={type === "tabs" ? t(fr, "Add a tab", "Ajouter un onglet") : t(fr, "Add a section", "Ajouter une section")}
          render={(item, update) => (
            <>
              <Input placeholder={t(fr, "Title", "Titre")} value={str(item.title)} onChange={(event) => update({ title: event.target.value })} />
              <Textarea rows={3} placeholder={t(fr, "Content", "Contenu")} value={str(item.body)} onChange={(event) => update({ body: event.target.value })} />
            </>
          )} />
      );
    case "flashcards":
      return (
        <ListEditor fr={fr} min={1} items={rows(value.cards)} onChange={(cards) => set({ cards })} make={() => ({ id: itemId("card"), front: "", back: "" })} addLabel={t(fr, "Add a card", "Ajouter une carte")}
          render={(item, update) => (
            <div className="grid gap-2 sm:grid-cols-2">
              <Input placeholder={t(fr, "Front (term, question)", "Recto (terme, question)")} value={str(item.front)} onChange={(event) => update({ front: event.target.value })} />
              <Textarea rows={2} placeholder={t(fr, "Back (explanation)", "Verso (explication)")} value={str(item.back)} onChange={(event) => update({ back: event.target.value })} />
            </div>
          )} />
      );
    case "hotspot":
      return <HotspotEditor fr={fr} value={value} onChange={onChange} images={images} imageUrl={imageUrl} />;
    case "diagram": {
      const nodes = rows(value.nodes);
      const tree = str(value.layout) === "tree";
      return (
        <div className="space-y-3">
          <L label={t(fr, "Layout", "Disposition")}>
            <select className={selectClass} value={tree ? "tree" : "flow"} onChange={(event) => set({ layout: event.target.value })}>
              <option value="flow">{t(fr, "Process (steps with arrows)", "Processus (étapes fléchées)")}</option>
              <option value="tree">{t(fr, "Organisation chart", "Organigramme")}</option>
            </select>
          </L>
          <ListEditor fr={fr} min={1} items={nodes} onChange={(items) => set({ nodes: items })} make={() => ({ id: itemId("n"), label: "", detail: "", parentId: tree ? str(nodes[0]?.id) || null : null })} addLabel={tree ? t(fr, "Add a person or team", "Ajouter un poste ou une équipe") : t(fr, "Add a step", "Ajouter une étape")}
            render={(item, update) => (
              <>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Input placeholder={t(fr, "Label", "Libellé")} value={str(item.label)} onChange={(event) => update({ label: event.target.value })} />
                  <Input placeholder={t(fr, "Detail (optional)", "Détail (facultatif)")} value={str(item.detail)} onChange={(event) => update({ detail: event.target.value })} />
                </div>
                {tree ? (
                  <select className={selectClass} value={str(item.parentId)} onChange={(event) => update({ parentId: event.target.value || null })}>
                    <option value="">{t(fr, "Top of the chart", "Haut de l’organigramme")}</option>
                    {nodes.filter((node) => node.id !== item.id).map((node) => <option key={str(node.id)} value={str(node.id)}>{t(fr, "Reports to", "Rattaché à")} {str(node.label) || "…"}</option>)}
                  </select>
                ) : null}
              </>
            )} />
        </div>
      );
    }
    case "checklist":
    case "procedure":
      return (
        <div className="space-y-3">
          {textEditor(fr, value, set, "body", 2, t(fr, "Introduction (optional)", "Introduction (facultatif)"), " ")}
          <ListEditor fr={fr} min={1} items={rows(value.items)} onChange={(items) => set({ items })} make={() => ({ id: itemId("item"), label: "", required: true })} addLabel={type === "procedure" ? t(fr, "Add a step", "Ajouter une étape") : t(fr, "Add an item", "Ajouter un élément")}
            render={(item, update) => <Input placeholder={type === "procedure" ? t(fr, "What to do", "Action à réaliser") : t(fr, "Item to check", "Élément à cocher")} value={str(item.label)} onChange={(event) => update({ label: event.target.value })} />} />
        </div>
      );
    case "matching":
      return (
        <div className="space-y-3">
          <L label={t(fr, "Instructions", "Consigne")}><Input value={str(value.instructions)} onChange={(event) => set({ instructions: event.target.value })} placeholder={t(fr, "Match each animal with its building.", "Associez chaque animal à son bâtiment.")} /></L>
          <ListEditor fr={fr} min={2} items={rows(value.pairs)} onChange={(pairs) => set({ pairs })} make={() => ({ id: itemId("p"), left: "", right: "" })} addLabel={t(fr, "Add a pair", "Ajouter une paire")}
            render={(item, update) => (
              <div className="grid gap-2 sm:grid-cols-2">
                <Input placeholder={t(fr, "Item", "Élément")} value={str(item.left)} onChange={(event) => update({ left: event.target.value })} />
                <Input placeholder={t(fr, "Its correct pair", "Sa bonne paire")} value={str(item.right)} onChange={(event) => update({ right: event.target.value })} />
              </div>
            )} />
          <p className="text-[11px] text-ink-muted">{t(fr, "Learners see the pairs shuffled; the server checks the answer.", "L’apprenant voit les paires mélangées ; le serveur vérifie la réponse.")}</p>
        </div>
      );
    case "sorting":
      return (
        <div className="space-y-3">
          <L label={t(fr, "Instructions", "Consigne")}><Input value={str(value.instructions)} onChange={(event) => set({ instructions: event.target.value })} /></L>
          <p className="text-xs font-semibold text-ink">{t(fr, "Steps in the CORRECT order", "Étapes dans le BON ordre")}</p>
          <ListEditor fr={fr} min={2} items={rows(value.items)} onChange={(items) => set({ items })} make={() => ({ id: itemId("s"), label: "" })} addLabel={t(fr, "Add a step", "Ajouter une étape")}
            render={(item, update) => <Input value={str(item.label)} onChange={(event) => update({ label: event.target.value })} />} />
          <p className="text-[11px] text-ink-muted">{t(fr, "Learners receive them shuffled.", "L’apprenant les reçoit mélangées.")}</p>
        </div>
      );
    case "scenario":
      return <ScenarioEditor fr={fr} value={value} onChange={onChange} />;
    case "quiz":
      return <QuizEditor fr={fr} value={value} onChange={onChange} />;
    default:
      return null;
  }
}

function HotspotEditor({ fr, value, onChange, images, imageUrl }: { fr: boolean; value: Content; onChange: (value: Content) => void; images: LibraryImage[]; imageUrl: (id: string) => string }) {
  const frame = useRef<HTMLDivElement | null>(null);
  const spots = rows(value.spots);
  const imageId = str(value.imageDocumentId);
  const place = (event: React.MouseEvent<HTMLDivElement>) => {
    const box = frame.current?.getBoundingClientRect();
    if (!box) return;
    const x = Math.round(((event.clientX - box.left) / box.width) * 1000) / 10;
    const y = Math.round(((event.clientY - box.top) / box.height) * 1000) / 10;
    onChange({ ...value, spots: [...spots, { id: itemId("spot"), x, y, title: "", body: "" }] });
  };
  return (
    <div className="space-y-3">
      <ImageSelect fr={fr} images={images} label={t(fr, "Picture", "Image")} value={imageId} onChange={(id) => onChange({ ...value, imageDocumentId: id || null })} />
      {imageId ? (
        <>
          <p className="text-[11px] text-ink-muted">{t(fr, "Click the picture to add a point.", "Cliquez sur l’image pour ajouter un point.")}</p>
          <div ref={frame} onClick={place} className="relative cursor-crosshair overflow-hidden rounded-xl border border-border">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={imageUrl(imageId)} alt="" className="w-full select-none" draggable={false} />
            {spots.map((spot, index) => (
              <span key={str(spot.id)} className="pointer-events-none absolute grid size-7 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-white bg-[var(--tb-primary,#24488f)] text-xs font-black text-white shadow" style={{ left: `${Number(spot.x)}%`, top: `${Number(spot.y)}%` }}>{index + 1}</span>
            ))}
          </div>
        </>
      ) : null}
      <ListEditor fr={fr} items={spots} onChange={(items) => onChange({ ...value, spots: items })} make={() => ({ id: itemId("spot"), x: 50, y: 50, title: "", body: "" })} addLabel={t(fr, "Add a point", "Ajouter un point")}
        render={(item, update) => (
          <>
            <Input placeholder={t(fr, "Name (e.g. Inspection tag)", "Nom (ex. étiquette d’inspection)")} value={str(item.title)} onChange={(event) => update({ title: event.target.value })} />
            <Textarea rows={2} placeholder={t(fr, "Explanation", "Explication")} value={str(item.body)} onChange={(event) => update({ body: event.target.value })} />
          </>
        )} />
    </div>
  );
}

function ScenarioEditor({ fr, value, onChange }: { fr: boolean; value: Content; onChange: (value: Content) => void }) {
  const nodes = rows(value.nodes);
  const setNodes = (next: Row[]) => onChange({ ...value, nodes: next });
  const nodeName = (node: Row, index: number) => `${index + 1}. ${str(node.text).slice(0, 40) || "…"}`;
  return (
    <div className="space-y-3">
      <L label={t(fr, "Starting situation", "Situation de départ")}>
        <select className={selectClass} value={str(value.startId)} onChange={(event) => onChange({ ...value, startId: event.target.value })}>
          {nodes.map((node, index) => <option key={str(node.id)} value={str(node.id)}>{nodeName(node, index)}</option>)}
        </select>
      </L>
      <ListEditor fr={fr} min={2} items={nodes} onChange={setNodes} make={() => ({ id: itemId("node"), text: "", outcome: "", choices: [] })} addLabel={t(fr, "Add a situation or an ending", "Ajouter une situation ou une fin")}
        render={(node, update) => {
          const choices = rows(node.choices);
          return (
            <>
              <Textarea rows={2} placeholder={t(fr, "What happens / what the learner sees", "Ce qui se passe / ce que voit l’apprenant")} value={str(node.text)} onChange={(event) => update({ text: event.target.value })} />
              {choices.length === 0 ? (
                <select className={selectClass} value={str(node.outcome) || "success"} onChange={(event) => update({ outcome: event.target.value })}>
                  <option value="success">{t(fr, "Ending: good decision (completes the activity)", "Fin : bonne décision (valide l’activité)")}</option>
                  <option value="failure">{t(fr, "Ending: bad decision (learner tries again)", "Fin : mauvaise décision (l’apprenant recommence)")}</option>
                </select>
              ) : null}
              <div className="rounded-lg bg-surface-2 p-2">
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-ink-muted">{t(fr, "Choices (none = this is an ending)", "Choix (aucun = c’est une fin)")}</p>
                <ListEditor fr={fr} items={choices} onChange={(next) => update({ choices: next })} make={() => ({ id: itemId("c"), label: "", next: "", feedback: "" })} addLabel={t(fr, "Add a choice", "Ajouter un choix")}
                  render={(choice, updateChoice) => (
                    <>
                      <Input placeholder={t(fr, "Choice", "Choix")} value={str(choice.label)} onChange={(event) => updateChoice({ label: event.target.value })} />
                      <select className={selectClass} value={str(choice.next)} onChange={(event) => updateChoice({ next: event.target.value })}>
                        <option value="">{t(fr, "Leads to…", "Mène à…")}</option>
                        {nodes.filter((other) => other.id !== node.id).map((other) => <option key={str(other.id)} value={str(other.id)}>{nodeName(other, nodes.indexOf(other))}</option>)}
                      </select>
                      <Input placeholder={t(fr, "Consequence shown (optional)", "Conséquence affichée (facultatif)")} value={str(choice.feedback)} onChange={(event) => updateChoice({ feedback: event.target.value })} />
                    </>
                  )} />
              </div>
            </>
          );
        }} />
    </div>
  );
}

function QuizEditor({ fr, value, onChange }: { fr: boolean; value: Content; onChange: (value: Content) => void }) {
  const questions = rows(value.questions);
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <L label={t(fr, "Passing score %", "Note de réussite %")}><Input type="number" min={0} max={100} value={str(value.passingScore ?? 80)} onChange={(event) => onChange({ ...value, passingScore: Number(event.target.value) })} /></L>
        <L label={t(fr, "Attempts allowed", "Tentatives autorisées")}><Input type="number" min={1} max={20} value={str(value.maxAttempts ?? 3)} onChange={(event) => onChange({ ...value, maxAttempts: Number(event.target.value) })} /></L>
      </div>
      <ListEditor fr={fr} min={1} items={questions} onChange={(next) => onChange({ ...value, questions: next })} make={() => ({ id: itemId("q"), type: "single_choice", question: "", options: ["", ""], correctAnswer: 0, explanation: "", points: 1 })} addLabel={t(fr, "Add a question", "Ajouter une question")}
        render={(question, update) => {
          const options = Array.isArray(question.options) ? question.options.map(String) : [];
          const correct = Number(question.correctAnswer ?? 0);
          return (
            <>
              <Textarea rows={2} placeholder={t(fr, "Question", "Question")} value={str(question.question ?? question.prompt)} onChange={(event) => update({ question: event.target.value })} />
              <div className="space-y-1.5">
                {options.map((option, index) => (
                  <div key={index} className="flex items-center gap-2">
                    <input type="radio" checked={correct === index} onChange={() => update({ correctAnswer: index })} aria-label={t(fr, "Correct answer", "Bonne réponse")} />
                    <Input value={option} placeholder={`${t(fr, "Answer", "Réponse")} ${String.fromCharCode(65 + index)}`} onChange={(event) => update({ options: options.map((item, i) => (i === index ? event.target.value : item)) })} />
                    <button type="button" disabled={options.length <= 2} onClick={() => update({ options: options.filter((_, i) => i !== index), correctAnswer: correct === index ? 0 : correct > index ? correct - 1 : correct })} className="rounded p-1 text-critical disabled:opacity-30" aria-label={t(fr, "Remove", "Retirer")}><Trash2 className="size-3.5" /></button>
                  </div>
                ))}
                <button type="button" disabled={options.length >= 6} onClick={() => update({ options: [...options, ""] })} className="text-xs font-semibold text-brand disabled:opacity-40">+ {t(fr, "Answer", "Réponse")}</button>
                <p className="text-[11px] text-ink-muted">{t(fr, "Select the right answer with the round button.", "Cochez la bonne réponse avec le bouton rond.")}</p>
              </div>
              <Input placeholder={t(fr, "Explanation after answering (optional)", "Explication après la réponse (facultatif)")} value={str(question.explanation)} onChange={(event) => update({ explanation: event.target.value })} />
            </>
          );
        }} />
    </div>
  );
}

function SectionEditor({ fr, value, onChange, images }: { fr: boolean; value: Content; onChange: (value: Content) => void; images: LibraryImage[] }) {
  const set = (patch: Content) => onChange({ ...value, ...patch });
  const choice = (key: string, label: string, options: Array<[string, string]>, fallback: string) => (
    <L label={label}>
      <select className={selectClass} value={str(value[key]) || fallback} onChange={(event) => set({ [key]: event.target.value })}>
        {options.map(([option, name]) => <option key={option} value={option}>{name}</option>)}
      </select>
    </L>
  );
  const layout = str(value.layout) || "standard";
  const usesImage = ["cover", "banner", "split-left", "split-right"].includes(layout) || str(value.background) === "image";
  return (
    <div className="space-y-3">
      <p className="rounded-lg bg-brand/[.06] p-2.5 text-xs text-ink-secondary">{t(fr, "Here: the title and look of the screen. Its content (text, cards, video…) is listed under it in the lesson outline: use “Edit” on each one, or “Add a component to this screen”.", "Ici : le titre et l’apparence de l’écran. Son contenu (texte, cartes, vidéo…) est listé dessous dans le parcours de la leçon : utilisez « Modifier » sur chacun, ou « Ajouter un composant à cet écran ».")}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <L label={t(fr, "Section title", "Titre de la section")}><Input value={str(value.title)} onChange={(event) => set({ title: event.target.value })} /></L>
        <L label={t(fr, "Subtitle", "Sous-titre")}><Input value={str(value.subtitle)} onChange={(event) => set({ subtitle: event.target.value })} /></L>
        {choice("layout", t(fr, "Composition", "Composition"), [
          ["standard", t(fr, "Standard (title then content)", "Standard (titre puis contenu)")],
          ["cover", t(fr, "Cover: large photo with the title", "Couverture : grande photo avec le titre")],
          ["banner", t(fr, "Banner: photo band with the title", "Bannière : bande photo avec le titre")],
          ["split-left", t(fr, "Photo on the left, text on the right", "Photo à gauche, texte à droite")],
          ["split-right", t(fr, "Text on the left, photo on the right", "Texte à gauche, photo à droite")],
          ["statement", t(fr, "Statement: big centred sentence", "Message fort : grande phrase centrée")],
        ], "standard")}
        {choice("background", t(fr, "Background", "Arrière-plan"), [
          ["white", t(fr, "White", "Blanc")],
          ["tint", t(fr, "Light company colour", "Couleur de l’entreprise, clair")],
          ["brand", t(fr, "Main company colour", "Couleur principale de l’entreprise")],
          ["accent", t(fr, "Second company colour", "Couleur secondaire de l’entreprise")],
          ["dark", t(fr, "Dark", "Sombre")],
          ["image", t(fr, "Photo", "Photo")],
        ], "white")}
        {usesImage ? (
          <L label={t(fr, "Photo", "Photo")}>
            <select className={selectClass} value={str(value.imageDocumentId)} onChange={(event) => set({ imageDocumentId: event.target.value || null })}>
              <option value="">{t(fr, "No photo", "Aucune photo")}</option>
              {images.map((image) => <option key={image.id} value={image.id}>{image.name}</option>)}
            </select>
          </L>
        ) : null}
      </div>
      <details className="rounded-lg border border-border bg-surface-1 p-3">
        <summary className="cursor-pointer text-sm font-semibold text-ink">{t(fr, "More settings (text colour, width, spacing, button…)", "Plus de réglages (couleur du texte, largeur, espacement, bouton…)")}</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {choice("textColor", t(fr, "Text colour", "Couleur du texte"), [["auto", t(fr, "Automatic", "Automatique")], ["dark", t(fr, "Dark", "Foncé")], ["light", t(fr, "White", "Blanc")]], "auto")}
        {choice("align", t(fr, "Alignment", "Alignement"), [["left", t(fr, "Left", "À gauche")], ["center", t(fr, "Centred", "Centré")]], "left")}
        {choice("width", t(fr, "Content width", "Largeur du contenu"), [["narrow", t(fr, "Narrow", "Étroite")], ["normal", t(fr, "Normal", "Normale")], ["wide", t(fr, "Wide", "Large")]], "normal")}
        {choice("spacing", t(fr, "Spacing", "Espacement"), [["compact", t(fr, "Compact", "Compact")], ["normal", t(fr, "Normal", "Normal")], ["airy", t(fr, "Airy", "Aéré")]], "normal")}
        {choice("navigation", t(fr, "Button at the end of the section", "Bouton en fin de section"), [["button", t(fr, "Centred button", "Bouton centré")], ["full", t(fr, "Full-width bar", "Barre pleine largeur")]], "button")}
        <L label={t(fr, "Button text", "Texte du bouton")} hint={t(fr, "Empty = CONTINUE", "Vide = CONTINUER")}><Input value={str(value.buttonLabel)} onChange={(event) => set({ buttonLabel: event.target.value })} /></L>
        {choice("gate", t(fr, "To go on", "Pour continuer"), [["activities", t(fr, "The section’s activities must be done", "Les activités de la section doivent être faites")], ["none", t(fr, "Free (activities stay required for the lesson)", "Libre (les activités restent obligatoires pour la leçon)")]], "activities")}
        </div>
      </details>
    </div>
  );
}
