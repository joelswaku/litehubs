/**
 * Learning components of the LiteHubs training engine: names, groups and the
 * starting content of each one. Shared by the course builder, its preview and
 * the learner player. Keep in sync with blockTypes in the API (lms.validation).
 */
export type BlockGroup = "text" | "media" | "explore" | "practice" | "assessment" | "pacing";

export type BlockDefinition = {
  type: string;
  group: BlockGroup;
  en: string;
  fr: string;
  hintEn: string;
  hintFr: string;
  /** Uses a file from the company library (documentId). */
  usesFile?: "image" | "video" | "audio" | "document" | "any";
};

export const BLOCK_GROUPS: Array<{ id: BlockGroup; en: string; fr: string }> = [
  { id: "text", en: "Text", fr: "Texte" },
  { id: "media", en: "Media", fr: "Médias" },
  { id: "explore", en: "Interactive", fr: "Interactif" },
  { id: "practice", en: "Practice", fr: "Exercices" },
  { id: "assessment", en: "Assessment", fr: "Évaluation" },
  { id: "pacing", en: "Sections and pacing", fr: "Sections et rythme" },
];

export const BLOCK_CATALOG: BlockDefinition[] = [
  { type: "heading", group: "text", en: "Section title", fr: "Titre de section", hintEn: "A full-width coloured title band.", hintFr: "Un bandeau de titre pleine largeur." },
  { type: "text", group: "text", en: "Paragraph", fr: "Paragraphe", hintEn: "Rich text with titles, lists and bold.", hintFr: "Texte enrichi : titres, listes, gras." },
  { type: "banner", group: "text", en: "Banner", fr: "Bannière", hintEn: "Big statement over a background photo.", hintFr: "Grande phrase sur une photo de fond.", usesFile: "image" },
  { type: "quote", group: "text", en: "Quote", fr: "Citation", hintEn: "A quote with its author.", hintFr: "Une citation et son auteur." },
  { type: "callout", group: "text", en: "Key point", fr: "À retenir", hintEn: "Highlighted rule or warning.", hintFr: "Règle ou avertissement mis en valeur." },
  { type: "divider", group: "text", en: "Separator", fr: "Séparateur", hintEn: "Space between two parts.", hintFr: "Espace entre deux parties." },
  { type: "image", group: "media", en: "Image", fr: "Image", hintEn: "Full-width picture, optional text on it.", hintFr: "Image pleine largeur, texte possible dessus.", usesFile: "image" },
  { type: "gallery", group: "media", en: "Gallery", fr: "Galerie", hintEn: "Several pictures with captions.", hintFr: "Plusieurs images avec légendes." },
  { type: "video", group: "media", en: "Video", fr: "Vidéo", hintEn: "Must be watched to continue.", hintFr: "Doit être regardée pour continuer.", usesFile: "video" },
  { type: "audio", group: "media", en: "Audio narration", fr: "Narration audio", hintEn: "Voice-over or podcast.", hintFr: "Voix off ou podcast.", usesFile: "audio" },
  { type: "document", group: "media", en: "Document (PDF)", fr: "Document (PDF)", hintEn: "Read inside the course.", hintFr: "Lu dans la formation.", usesFile: "document" },
  { type: "file", group: "media", en: "Download", fr: "Téléchargement", hintEn: "A file to keep.", hintFr: "Un fichier à garder.", usesFile: "any" },
  { type: "link", group: "media", en: "Link", fr: "Lien", hintEn: "A secure external page.", hintFr: "Une page externe sécurisée." },
  { type: "accordion", group: "explore", en: "Accordion", fr: "Accordéon", hintEn: "Click each heading to learn more.", hintFr: "Cliquer sur chaque titre pour découvrir." },
  { type: "tabs", group: "explore", en: "Tabs", fr: "Onglets", hintEn: "Content split in tabs.", hintFr: "Contenu réparti en onglets." },
  { type: "flashcards", group: "explore", en: "Flip cards", fr: "Cartes recto verso", hintEn: "Click a card to turn it over.", hintFr: "Cliquer sur une carte pour la retourner." },
  { type: "hotspot", group: "explore", en: "Labelled image", fr: "Image à points", hintEn: "Click the points on a picture.", hintFr: "Cliquer sur les points d’une image.", usesFile: "image" },
  { type: "diagram", group: "explore", en: "Diagram", fr: "Diagramme", hintEn: "Process flow or organisation chart.", hintFr: "Processus ou organigramme." },
  { type: "procedure", group: "explore", en: "Step-by-step procedure", fr: "Procédure par étapes", hintEn: "STEP 1, STEP 2… one at a time.", hintFr: "ÉTAPE 1, ÉTAPE 2… une à la fois." },
  { type: "checklist", group: "practice", en: "Checklist", fr: "Checklist", hintEn: "Every item must be ticked.", hintFr: "Chaque élément doit être coché." },
  { type: "matching", group: "practice", en: "Matching", fr: "Association", hintEn: "Link each item to its pair.", hintFr: "Relier chaque élément à sa paire." },
  { type: "sorting", group: "practice", en: "Ordering", fr: "Classement", hintEn: "Put the steps in the right order.", hintFr: "Remettre les étapes dans l’ordre." },
  { type: "scenario", group: "practice", en: "Scenario", fr: "Mise en situation", hintEn: "Decisions and their consequences.", hintFr: "Décisions et conséquences." },
  { type: "reflection", group: "practice", en: "Written answer", fr: "Réponse écrite", hintEn: "The learner writes a short answer.", hintFr: "L’apprenant écrit une courte réponse." },
  { type: "quiz", group: "assessment", en: "Knowledge check", fr: "Questions (QCM)", hintEn: "Graded questions, mid-way or final.", hintFr: "Questions notées, intermédiaires ou finales." },
  { type: "acknowledgment", group: "assessment", en: "Acknowledgment", fr: "Engagement", hintEn: "The learner confirms a rule.", hintFr: "L’apprenant s’engage sur une règle." },
  { type: "supervisor_verification", group: "assessment", en: "Supervisor check", fr: "Vérification responsable", hintEn: "Observed on the job.", hintFr: "Observé sur le terrain." },
  { type: "section", group: "pacing", en: "New section", fr: "Nouvelle section", hintEn: "Starts a section: title, layout, background, navigation.", hintFr: "Ouvre une section : titre, mise en page, fond, navigation." },
  { type: "continue", group: "pacing", en: "Continue button", fr: "Bouton Continuer", hintEn: "Hides what follows until clicked.", hintFr: "Cache la suite jusqu’au clic." },
];

/** Reading content: never asks for a validation (same list as the API). */
export const PASSIVE_TYPES = new Set([
  "heading", "text", "image", "document", "file", "link", "callout", "banner", "quote",
  "gallery", "divider", "accordion", "tabs", "flashcards", "hotspot", "diagram", "section",
]);

/** Interactive components the admin can turn into an activity ("see everything, then confirm"). */
export const COMPLETABLE_TYPES = new Set(["flashcards", "accordion", "tabs", "hotspot"]);
/** True when the component asks nothing of the learner. */
export const isPassiveBlock = (block: { type?: string; block_type?: string; content?: Record<string, unknown> | null }) => {
  const type = String(block.type ?? block.block_type ?? "");
  return PASSIVE_TYPES.has(type) && !(COMPLETABLE_TYPES.has(type) && block.content?.requireCompletion === true);
};

export const blockDefinition = (type: string) =>
  BLOCK_CATALOG.find((item) => item.type === type);

export const blockName = (type: string, fr: boolean) => {
  const item = blockDefinition(type);
  return item ? (fr ? item.fr : item.en) : type;
};

let counter = 0;
/** Short local id for items inside a component (pairs, cards, nodes…). */
export const itemId = (prefix: string) =>
  `${prefix}_${Date.now().toString(36)}${(counter++).toString(36)}`;

/** Starting content of a new component, so the editor is never empty. */
export function defaultContent(type: string, fr: boolean): Record<string, unknown> {
  const t = (en: string, f: string) => (fr ? f : en);
  switch (type) {
    case "heading":
    case "text":
    case "reflection":
    case "acknowledgment":
      return { body: "" };
    case "callout":
      return { message: "" };
    case "banner":
      return { body: "", subtitle: "" };
    case "quote":
      return { body: "", author: "" };
    case "gallery":
      return { images: [] };
    case "accordion":
    case "tabs":
      return { items: [{ id: itemId("it"), title: t("First item", "Premier élément"), body: "" }] };
    case "flashcards":
      return { cards: [{ id: itemId("card"), front: "", back: "" }] };
    case "hotspot":
      return { spots: [] };
    case "diagram":
      return { layout: "flow", nodes: [{ id: itemId("n"), label: t("Step 1", "Étape 1"), parentId: null }] };
    case "checklist":
    case "procedure":
      return { items: [{ id: itemId("item"), label: "", required: true }] };
    case "matching":
      return { instructions: "", pairs: [{ id: itemId("p"), left: "", right: "" }, { id: itemId("p"), left: "", right: "" }] };
    case "sorting":
      return { instructions: "", items: [{ id: itemId("s"), label: "" }, { id: itemId("s"), label: "" }] };
    case "scenario": {
      const start = itemId("node");
      const good = itemId("node");
      const bad = itemId("node");
      return {
        startId: start,
        nodes: [
          { id: start, text: "", choices: [{ id: itemId("c"), label: "", next: good, feedback: "" }, { id: itemId("c"), label: "", next: bad, feedback: "" }] },
          { id: good, text: t("Well done.", "Bonne décision."), outcome: "success", choices: [] },
          { id: bad, text: t("This choice puts people at risk.", "Ce choix met les personnes en danger."), outcome: "failure", choices: [] },
        ],
      };
    }
    case "quiz":
      return {
        passingScore: 80,
        maxAttempts: 3,
        questions: [{ id: itemId("q"), type: "single_choice", question: "", options: ["", ""], correctAnswer: 0, explanation: "", points: 1 }],
      };
    case "continue":
      return { label: "" };
    case "section":
      return { title: "", subtitle: "", layout: "standard", background: "white", textColor: "auto", align: "left", width: "normal", spacing: "normal", navigation: "button", buttonLabel: "", gate: "activities" };
    default:
      return {};
  }
}

/**
 * Converts a component's content to another kind of component, keeping what
 * was written: steps become flip cards, cards become accordion sections, etc.
 */
export function convertContent(from: Record<string, unknown>, type: string, fr: boolean, fromType?: string): Record<string, unknown> {
  const fresh = defaultContent(type, fr);
  // Steps that had to be validated stay an activity once shown as cards, sections or tabs.
  if (COMPLETABLE_TYPES.has(type) && (["procedure", "checklist"].includes(fromType ?? "") || from.requireCompletion === true))
    fresh.requireCompletion = true;
  const rows = (value: unknown) =>
    Array.isArray(value) ? value.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object") : [];
  const s = (value: unknown) => String(value ?? "").trim();
  // Everything listed in the old component, as title + text.
  const entries: Array<{ title: string; body: string }> = [
    ...rows(from.items).map((item) => ({ title: s(item.title ?? item.label), body: s(item.title ? item.body : "") })),
    ...rows(from.cards).map((card) => ({ title: s(card.front), body: s(card.back) })),
    ...rows(from.pairs).map((pair) => ({ title: s(pair.left), body: s(pair.right) })),
    ...rows(from.nodes).filter((node) => node.label !== undefined).map((node) => ({ title: s(node.label), body: s(node.detail) })),
  ].filter((entry) => entry.title || entry.body);
  const text = s(from.body ?? from.message);
  if (text && "body" in fresh) fresh.body = text;
  if (text && "message" in fresh) fresh.message = text;
  if (!entries.length) return fresh;
  const step = (index: number) => (fr ? `Étape ${index + 1}` : `Step ${index + 1}`);
  switch (type) {
    case "checklist":
    case "procedure":
      return { ...fresh, items: entries.map((entry, index) => ({ id: itemId("item"), label: entry.body && entry.title ? `${entry.title} — ${entry.body}` : entry.title || entry.body || step(index), required: true })) };
    case "flashcards":
      // A list of steps: the card shows the step number, the back the action.
      return { ...fresh, cards: entries.map((entry, index) => (entry.body ? { id: itemId("card"), front: entry.title, back: entry.body } : { id: itemId("card"), front: step(index), back: entry.title })) };
    case "accordion":
    case "tabs":
      return { ...fresh, items: entries.map((entry, index) => (entry.body ? { id: itemId("it"), title: entry.title, body: entry.body } : { id: itemId("it"), title: step(index), body: entry.title })) };
    case "sorting":
      return { ...fresh, items: entries.map((entry) => ({ id: itemId("s"), label: entry.title || entry.body })) };
    case "matching":
      return entries.every((entry) => entry.title && entry.body)
        ? { ...fresh, pairs: entries.map((entry) => ({ id: itemId("p"), left: entry.title, right: entry.body })) }
        : fresh;
    case "diagram":
      return { ...fresh, nodes: entries.map((entry) => ({ id: itemId("n"), label: entry.title || entry.body, detail: entry.title ? entry.body : "", parentId: null })) };
    default:
      return fresh;
  }
}
