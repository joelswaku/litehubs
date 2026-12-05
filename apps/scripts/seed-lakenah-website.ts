/**
 * Lakenah website: fills the Lakenah organization's LiteHubs website with its
 * pages and content (FR + EN), through the same website-builder services the
 * owner UI uses. Run it again at any time: pages are matched by slug and their
 * blocks are replaced, nothing else in the workspace is touched.
 *
 *   1. Create the workspace once (if it does not exist yet):
 *      npm run create:organization -- --slug lakenah --name "Lakenah LLC" \
 *        --owner-email <your email> --owner-name "Joel Makila" --country US
 *
 *   2. Fill the website:
 *      npx tsx scripts/seed-lakenah-website.ts --owner-email <your email> \
 *        [--slug lakenah] [--domain lakenah.com] [--email contact@lakenah.com] \
 *        [--phone "+1 ..."] [--publish]
 *
 * Without --publish the pages stay drafts: review them in the builder
 * (Workspace › Website), then publish from there or re-run with --publish.
 * The domain only answers publicly once its DNS points to LiteHubs
 * (see docs/lakenah-website.md).
 */
import path from "node:path";
import dotenv from "dotenv";

dotenv.config({ path: path.resolve(__dirname, "../.env"), quiet: true });

import { closeDatabase, db, query } from "../api/src/config/database";
import { setRequestContext } from "../api/src/utils/tenant-query";
import {
  websitePageCreateSchema,
  websiteSectionsInputSchema,
  websiteSettingsInputSchema,
} from "../api/src/modules/company-setup/company-setup.validation";
import {
  archiveWebsitePage,
  createWebsitePage,
  getWebsiteBuilder,
  publishWebsitePage,
  reorderWebsitePages,
  replaceWebsiteSections,
  saveWebsiteSettings,
  setWebsitePublication,
  updateWebsitePage,
} from "../api/src/modules/company-setup/website-builder.service";
import type { SetupContext } from "../api/src/modules/company-setup/company-setup.service";

function readFlag(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}
const hasFlag = (name: string) => process.argv.includes(`--${name}`);

type Section = { type: string; content: Record<string, unknown> };
type PageDef = {
  slug: string;
  navFr: string; navEn: string;
  titleFr: string; titleEn: string;
  descFr: string; descEn: string;
  template: "company" | "operations" | "contact" | "legal" | "blank";
  isHome?: boolean;
  sections?: Section[]; // omitted = keep the builder's own blocks (legal page)
};

/* ------------------------------------------------------------------ content */

const BRANDS = {
  litehubs: "https://litehubs.com",
  liteevent: "https://liteevent.com",
  gobrendy: "https://gobrendy.com",
  congoomega: "https://congoomega.com",
};

const brandCards = [
  {
    titleFr: "LiteHubs", titleEn: "LiteHubs",
    tagFr: "GESTION D’ENTREPRISE", tagEn: "BUSINESS MANAGEMENT",
    bodyFr: "La plateforme qui fait tourner une entreprise : équipes, présences, paie, stock, ventes, finances, recrutement et site web, dans un seul espace.",
    bodyEn: "The platform that runs a business: teams, attendance, payroll, inventory, sales, finance, hiring and website, in one workspace.",
    href: BRANDS.litehubs, linkFr: "Découvrir LiteHubs", linkEn: "Explore LiteHubs", icon: "chart",
  },
  {
    titleFr: "LiteEvent", titleEn: "LiteEvent",
    tagFr: "ÉVÉNEMENTS", tagEn: "EVENTS",
    bodyFr: "Organiser un mariage ou un événement sans stress : invitations, confirmations, plan de table, billets et entrée par QR code, sur le web et sur mobile.",
    bodyEn: "Plan a wedding or any event without stress: invitations, RSVPs, seating plan, tickets and QR check-in, on the web and on mobile.",
    href: BRANDS.liteevent, linkFr: "Découvrir LiteEvent", linkEn: "Explore LiteEvent", icon: "users",
  },
  {
    titleFr: "GoBrendy", titleEn: "GoBrendy",
    tagFr: "MARKETING IA · BIENTÔT", tagEn: "AI MARKETING · COMING SOON",
    bodyFr: "Le studio marketing par IA : des pubs vidéo réalistes avec voix off, l’analyse des vidéos qui marchent et des accroches qui retiennent l’attention.",
    bodyEn: "The AI marketing studio: realistic video ads with voice-over, analysis of what makes videos work, and hooks that hold attention.",
    href: BRANDS.gobrendy, linkFr: "Voir GoBrendy", linkEn: "See GoBrendy", icon: "sparkles",
  },
  {
    titleFr: "Congo Omega", titleEn: "Congo Omega",
    tagFr: "AGRICULTURE · RD CONGO", tagEn: "AGRICULTURE · DR CONGO",
    bodyFr: "Agriculture, aviculture, élevage porcin et alimentation animale : une production locale menée avec rigueur, au service des familles congolaises.",
    bodyEn: "Crops, poultry, pig farming and animal feed: local production run with rigor, serving Congolese families.",
    href: BRANDS.congoomega, linkFr: "Découvrir Congo Omega", linkEn: "Explore Congo Omega", icon: "sprout",
  },
];

const contactBlock: Section = {
  type: "contact",
  content: {
    titleFr: "Parlons de votre projet",
    titleEn: "Let’s talk about your project",
    bodyFr: "Une question sur l’une de nos marques, un partenariat ou un projet ? Écrivez-nous, notre équipe vous répond rapidement.",
    bodyEn: "A question about one of our brands, a partnership or a project? Write to us and our team will get back to you quickly.",
    buttonLabelFr: "Écrire à Lakenah",
    buttonLabelEn: "Write to Lakenah",
    buttonHref: "/contact",
  },
};

const ctaBlock = (fr: string, en: string): Section => ({
  type: "cta",
  content: {
    kickerFr: "TRAVAILLONS ENSEMBLE", kickerEn: "LET’S WORK TOGETHER",
    titleFr: fr, titleEn: en,
    bodyFr: "Clients, partenaires, investisseurs ou futurs collègues : nous serons ravis d’échanger avec vous.",
    bodyEn: "Customers, partners, investors or future colleagues: we would love to hear from you.",
    buttonLabelFr: "Nous contacter", buttonLabelEn: "Contact us",
    buttonHref: "/contact",
  },
});

function pages(): PageDef[] {
  return [
    {
      slug: "accueil", isHome: true, template: "company",
      navFr: "Accueil", navEn: "Home",
      titleFr: "Lakenah — Des technologies et des entreprises qui font avancer",
      titleEn: "Lakenah — Technology and businesses that move people forward",
      descFr: "Lakenah LLC crée et développe LiteHubs, LiteEvent, GoBrendy et Congo Omega : des logiciels utiles et des activités concrètes, des États-Unis à la RD Congo.",
      descEn: "Lakenah LLC builds and grows LiteHubs, LiteEvent, GoBrendy and Congo Omega: useful software and real-world businesses, from the United States to the DR Congo.",
      sections: [
        {
          type: "hero",
          content: {
            kickerFr: "LAKENAH · TECHNOLOGIE & ENTREPRISES", kickerEn: "LAKENAH · TECHNOLOGY & VENTURES",
            titleFr: "Nous construisons les outils qui font avancer les entreprises.",
            titleEn: "We build the tools that move businesses forward.",
            bodyFr: "Lakenah crée des logiciels simples et puissants — et les met à l’épreuve dans de vraies entreprises, des États-Unis à la RD Congo.",
            bodyEn: "Lakenah builds simple, powerful software — and proves it in real businesses, from the United States to the DR Congo.",
            primaryLabelFr: "Découvrir nos marques", primaryLabelEn: "Discover our brands", primaryHref: "/activites",
            secondaryLabelFr: "Nous contacter", secondaryLabelEn: "Contact us", secondaryHref: "/contact",
          },
        },
        {
          type: "feature_grid",
          content: {
            kickerFr: "NOS MARQUES", kickerEn: "OUR BRANDS", anchor: "marques",
            titleFr: "Quatre marques, une même exigence.",
            titleEn: "Four brands, one standard.",
            bodyFr: "Chaque marque répond à un vrai besoin, avec la même promesse : simple à utiliser, sérieuse dans les résultats.",
            bodyEn: "Each brand answers a real need with the same promise: simple to use, serious about results.",
            items: brandCards,
          },
        },
        {
          type: "metrics",
          content: {
            kickerFr: "LAKENAH EN BREF", kickerEn: "LAKENAH AT A GLANCE",
            titleFr: "Du logiciel au terrain, une seule équipe.",
            titleEn: "From software to the field, one team.",
            bodyFr: "Nos logiciels sont utilisés par nos propres entreprises avant d’être proposés aux vôtres.",
            bodyEn: "Our software runs our own businesses before we offer it to yours.",
            items: [
              { value: "4", labelFr: "Marques", labelEn: "Brands" },
              { value: "2", labelFr: "Pays : États-Unis et RD Congo", labelEn: "Countries: United States and DR Congo" },
              { value: "FR · EN", labelFr: "Produits bilingues", labelEn: "Bilingual products" },
              { value: "Web + mobile", labelFr: "Partout où vous travaillez", labelEn: "Wherever you work" },
            ],
          },
        },
        {
          type: "feature_grid",
          content: {
            kickerFr: "NOTRE FAÇON DE FAIRE", kickerEn: "HOW WE WORK",
            titleFr: "Utile d’abord. Simple toujours.",
            titleEn: "Useful first. Simple always.",
            bodyFr: "Nous partons des problèmes du quotidien — gérer une équipe, organiser un événement, vendre plus — et nous construisons la solution la plus directe.",
            bodyEn: "We start from everyday problems — running a team, planning an event, selling more — and build the most direct solution.",
            items: [
              { titleFr: "Pensé pour le terrain", titleEn: "Built for the field", bodyFr: "Testé dans nos propres activités avant d’arriver chez nos clients.", bodyEn: "Tested in our own operations before it reaches our customers.", icon: "sprout", hideNumber: false },
              { titleFr: "Sécurité et confidentialité", titleEn: "Security and privacy", bodyFr: "Données séparées par entreprise, accès par rôle et historique des actions.", bodyEn: "Data separated per company, role-based access and an audit trail.", icon: "shield" },
              { titleFr: "Accompagnement humain", titleEn: "Human support", bodyFr: "Une équipe joignable qui parle votre langue, en français comme en anglais.", bodyEn: "A reachable team that speaks your language, in French and in English.", icon: "users" },
            ],
          },
        },
        {
          type: "faq",
          content: {
            kickerFr: "QUESTIONS FRÉQUENTES", kickerEn: "FAQ",
            titleFr: "Vous vous demandez peut-être…", titleEn: "You may be wondering…",
            items: [
              { questionFr: "Qu’est-ce que Lakenah ?", questionEn: "What is Lakenah?", answerFr: "Lakenah LLC est la société qui crée et développe LiteHubs, LiteEvent, GoBrendy et Congo Omega.", answerEn: "Lakenah LLC is the company that builds and grows LiteHubs, LiteEvent, GoBrendy and Congo Omega." },
              { questionFr: "Où êtes-vous situés ?", questionEn: "Where are you based?", answerFr: "Notre siège est à Aurora, dans le Colorado (États-Unis), et nous menons des activités en RD Congo.", answerEn: "Our headquarters are in Aurora, Colorado (United States), and we operate in the DR Congo." },
              { questionFr: "Comment utiliser l’une de vos solutions ?", questionEn: "How can I use one of your products?", answerFr: "Chaque marque a son propre site avec ses offres. Pour toute question, écrivez-nous depuis la page Contact.", answerEn: "Each brand has its own website and plans. For any question, write to us from the Contact page." },
              { questionFr: "Proposez-vous des partenariats ?", questionEn: "Do you offer partnerships?", answerFr: "Oui. Distribution, intégration ou investissement : présentez-nous votre projet depuis la page Contact.", answerEn: "Yes. Distribution, integration or investment: tell us about your project from the Contact page." },
            ],
          },
        },
        ctaBlock("Un projet, une idée, un partenariat ?", "A project, an idea, a partnership?"),
      ],
    },
    {
      slug: "notre-entreprise", template: "company",
      navFr: "Lakenah", navEn: "About",
      titleFr: "À propos de Lakenah", titleEn: "About Lakenah",
      descFr: "Qui nous sommes, ce qui nous guide et comment nous construisons nos marques.",
      descEn: "Who we are, what guides us and how we build our brands.",
      sections: [
        {
          type: "hero",
          content: {
            kickerFr: "À PROPOS", kickerEn: "ABOUT US",
            titleFr: "Une entreprise qui construit — et qui utilise ce qu’elle construit.",
            titleEn: "A company that builds — and uses what it builds.",
            bodyFr: "Lakenah LLC réunit des logiciels et des entreprises réelles. Ce lien direct avec le terrain rend nos produits plus simples, plus fiables et plus utiles.",
            bodyEn: "Lakenah LLC brings software and real businesses together. That direct link to the field makes our products simpler, more reliable and more useful.",
            primaryLabelFr: "Nos marques", primaryLabelEn: "Our brands", primaryHref: "/activites",
            secondaryLabelFr: "Nous écrire", secondaryLabelEn: "Write to us", secondaryHref: "/contact",
          },
        },
        {
          type: "rich_text",
          content: {
            kickerFr: "NOTRE MISSION", kickerEn: "OUR MISSION",
            titleFr: "Rendre la technologie utile au quotidien.",
            titleEn: "Make technology useful every day.",
            bodyFr: "Trop d’outils sont compliqués, chers ou pensés pour d’autres réalités. Nous créons des solutions claires, bilingues et accessibles — pour une PME aux États-Unis comme pour une ferme en RD Congo.\n\nNous faisons tourner nos propres entreprises avec nos logiciels. Quand quelque chose ne marche pas, nous le voyons les premiers, et nous le corrigeons.",
            bodyEn: "Too many tools are complicated, expensive or designed for other realities. We create clear, bilingual and accessible solutions — for a small business in the United States as much as for a farm in the DR Congo.\n\nWe run our own businesses on our software. When something doesn’t work, we are the first to see it, and we fix it.",
          },
        },
        {
          type: "feature_grid",
          content: {
            kickerFr: "NOS VALEURS", kickerEn: "OUR VALUES",
            titleFr: "Ce qui nous guide.", titleEn: "What guides us.",
            items: [
              { titleFr: "Simplicité", titleEn: "Simplicity", bodyFr: "Moins d’écrans, moins de clics, plus de résultats.", bodyEn: "Fewer screens, fewer clicks, more results.", icon: "sparkles" },
              { titleFr: "Rigueur", titleEn: "Rigor", bodyFr: "Des données exactes, des engagements tenus, des produits testés.", bodyEn: "Accurate data, promises kept, tested products.", icon: "chart" },
              { titleFr: "Respect", titleEn: "Respect", bodyFr: "De nos clients, de leurs données et des communautés où nous travaillons.", bodyEn: "For our customers, their data and the communities we work in.", icon: "shield" },
              { titleFr: "Impact local", titleEn: "Local impact", bodyFr: "Créer de la valeur et des emplois là où nous sommes présents.", bodyEn: "Create value and jobs where we operate.", icon: "sprout" },
            ],
          },
        },
        ctaBlock("Envie d’en savoir plus sur Lakenah ?", "Want to know more about Lakenah?"),
      ],
    },
    {
      slug: "activites", template: "operations",
      navFr: "Nos marques", navEn: "Our brands",
      titleFr: "Nos marques", titleEn: "Our brands",
      descFr: "LiteHubs, LiteEvent, GoBrendy et Congo Omega en détail.",
      descEn: "LiteHubs, LiteEvent, GoBrendy and Congo Omega in detail.",
      sections: [
        {
          type: "hero",
          content: {
            kickerFr: "NOS MARQUES", kickerEn: "OUR BRANDS",
            titleFr: "Des solutions concrètes pour travailler, célébrer, vendre et produire.",
            titleEn: "Practical solutions to work, celebrate, sell and produce.",
            bodyFr: "Découvrez ce que fait chacune de nos marques, et rendez-vous sur son site pour commencer.",
            bodyEn: "See what each of our brands does, then visit its website to get started.",
            primaryLabelFr: "LiteHubs", primaryLabelEn: "LiteHubs", primaryHref: "#litehubs",
            secondaryLabelFr: "LiteEvent", secondaryLabelEn: "LiteEvent", secondaryHref: "#liteevent",
          },
        },
        brandSection("litehubs", "LITEHUBS · GESTION D’ENTREPRISE", "LITEHUBS · BUSINESS MANAGEMENT",
          "Toute votre entreprise dans un seul espace.", "Your whole business in one workspace.",
          "LiteHubs remplace les cahiers, les fichiers Excel et les outils éparpillés. Chaque entreprise a son espace sécurisé, avec les modules dont elle a besoin.",
          "LiteHubs replaces notebooks, spreadsheets and scattered tools. Each company gets its own secure workspace with the modules it needs.",
          [
            ["Équipes et présences", "Teams and attendance", "Fiches employés, pointage, horaires, congés et paie.", "Employee records, clock-in, shifts, leave and payroll."],
            ["Stock, ventes et finances", "Inventory, sales and finance", "Suivi des produits, des ventes, des dépenses et des fournisseurs.", "Track products, sales, expenses and suppliers."],
            ["Recrutement et site web", "Hiring and website", "Offres d’emploi, candidatures et site public de l’entreprise.", "Job offers, applications and the company’s public website."],
            ["Modules par secteur", "Industry modules", "Agriculture, aviculture et élevage, avec d’autres secteurs à venir.", "Agriculture, poultry and livestock, with more industries to come."],
          ], BRANDS.litehubs, "Aller sur litehubs.com", "Go to litehubs.com"),
        brandSection("liteevent", "LITEEVENT · ÉVÉNEMENTS", "LITEEVENT · EVENTS",
          "Des événements réussis, du premier invité au dernier billet.", "Successful events, from the first guest to the last ticket.",
          "LiteEvent accompagne les mariages, fêtes et événements professionnels sur le web et dans l’application mobile.",
          "LiteEvent supports weddings, parties and business events on the web and in the mobile app.",
          [
            ["Invitations et confirmations", "Invitations and RSVPs", "Envoyez vos invitations et suivez qui vient, en temps réel.", "Send invitations and see who is coming, in real time."],
            ["Plan de table", "Seating plan", "Placez vos invités en quelques minutes, même pour un grand mariage.", "Seat your guests in minutes, even for a big wedding."],
            ["Billets et QR code", "Tickets and QR codes", "Vendez vos billets et contrôlez les entrées avec un QR code.", "Sell tickets and check guests in with a QR code."],
            ["Planification", "Planning", "Tâches, équipe et budget de l’événement au même endroit.", "Tasks, team and event budget in one place."],
          ], BRANDS.liteevent, "Aller sur liteevent.com", "Go to liteevent.com"),
        brandSection("gobrendy", "GOBRENDY · MARKETING IA · BIENTÔT", "GOBRENDY · AI MARKETING · COMING SOON",
          "Des pubs qui attirent, créées en quelques minutes.", "Ads that attract, created in minutes.",
          "GoBrendy est notre studio marketing par intelligence artificielle, conçu pour les petites entreprises qui veulent des vidéos professionnelles sans agence.",
          "GoBrendy is our AI marketing studio, built for small businesses that want professional videos without an agency.",
          [
            ["Pubs vidéo avec voix off", "Video ads with voice-over", "Des vidéos réalistes pour TikTok, Instagram et Facebook.", "Realistic videos for TikTok, Instagram and Facebook."],
            ["Analyse des vidéos", "Video analysis", "Comprendre pourquoi une vidéo marche, seconde par seconde.", "Understand why a video works, second by second."],
            ["Hook Lab", "Hook Lab", "Des accroches testées pour retenir l’attention dès les 3 premières secondes.", "Hooks built to hold attention in the first 3 seconds."],
          ], BRANDS.gobrendy, "Voir gobrendy.com", "See gobrendy.com"),
        brandSection("congo-omega", "CONGO OMEGA · AGRICULTURE · RD CONGO", "CONGO OMEGA · AGRICULTURE · DR CONGO",
          "Nourrir demain, ici même.", "Nourishing tomorrow, right here.",
          "Congo Omega développe une agriculture et un élevage locaux, menés avec rigueur, respect et ambition, au service des familles congolaises.",
          "Congo Omega develops local agriculture and livestock, run with rigor, care and ambition, serving Congolese families.",
          [
            ["Agriculture", "Crops", "Des cultures planifiées selon les saisons et les besoins réels.", "Crops planned around seasons and real needs."],
            ["Aviculture", "Poultry", "Des élevages suivis chaque jour avec exigence.", "Flocks followed every day with care."],
            ["Élevage porcin", "Pig farming", "Une production suivie, de la santé animale à la vente.", "Production followed from animal health to sale."],
            ["Alimentation animale", "Animal feed", "Des aliments maîtrisés pour une production traçable.", "Controlled feed for traceable production."],
          ], BRANDS.congoomega, "Aller sur congoomega.com", "Go to congoomega.com"),
        ctaBlock("Une question sur l’une de nos marques ?", "A question about one of our brands?"),
      ],
    },
    {
      slug: "contact", template: "contact",
      navFr: "Contact", navEn: "Contact",
      titleFr: "Contacter Lakenah", titleEn: "Contact Lakenah",
      descFr: "Écrivez-nous pour une question, un partenariat ou un projet.",
      descEn: "Write to us about a question, a partnership or a project.",
      sections: [
        {
          type: "hero",
          content: {
            kickerFr: "CONTACT", kickerEn: "CONTACT",
            titleFr: "Une question ? Nous sommes là.",
            titleEn: "A question? We’re here.",
            bodyFr: "Clients, partenaires, presse ou candidats : envoyez-nous un message, nous vous répondons rapidement.",
            bodyEn: "Customers, partners, press or candidates: send us a message and we’ll reply quickly.",
          },
        },
        contactBlock,
      ],
    },
    {
      // Privacy page: the builder's own legal blocks are kept as they are.
      slug: "confidentialite", template: "legal",
      navFr: "Confidentialité", navEn: "Privacy",
      titleFr: "Politique de confidentialité", titleEn: "Privacy policy",
      descFr: "Comment Lakenah LLC protège vos données.", descEn: "How Lakenah LLC protects your data.",
    },
  ];
}

function brandSection(
  anchor: string, kickerFr: string, kickerEn: string,
  titleFr: string, titleEn: string, bodyFr: string, bodyEn: string,
  features: Array<[string, string, string, string]>,
  href: string, linkFr: string, linkEn: string,
): Section {
  return {
    type: "feature_grid",
    content: {
      anchor, kickerFr, kickerEn, titleFr, titleEn, bodyFr, bodyEn,
      items: [
        ...features.map(([tFr, tEn, bFr, bEn]) => ({ titleFr: tFr, titleEn: tEn, bodyFr: bFr, bodyEn: bEn })),
        { titleFr: linkFr, titleEn: linkEn, bodyFr: href.replace("https://", ""), bodyEn: href.replace("https://", ""), href, linkFr, linkEn },
      ],
    },
  };
}

/* ------------------------------------------------------------------ runner */

async function ownerContext(slug: string, ownerEmail: string): Promise<SetupContext> {
  const user = await query<{ id: string }>("SELECT id FROM users WHERE lower(email) = lower($1)", [ownerEmail]);
  const userId = user.rows[0]?.id;
  if (!userId) throw new Error(`No LiteHubs user with the e-mail ${ownerEmail}`);
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    await setRequestContext(client, { userId, organizationId: null });
    const found = await client.query<{ organization_id: string; member_id: string; is_owner: boolean }>(
      `SELECT o.id AS organization_id, m.id AS member_id, m.is_owner
         FROM organizations o
         JOIN organization_members m ON m.organization_id = o.id AND m.user_id = $2 AND m.status = 'active'
        WHERE o.slug = $1`,
      [slug, userId],
    );
    await client.query("COMMIT");
    const row = found.rows[0];
    if (!row) throw new Error(`Workspace "${slug}" not found for ${ownerEmail}. Create it first (see the top of this file).`);
    if (!row.is_owner) throw new Error(`${ownerEmail} is not the owner of "${slug}".`);
    return { organizationId: row.organization_id, userId, memberId: row.member_id, isOwner: true, permissions: [] };
  } finally {
    client.release();
  }
}

async function main(): Promise<void> {
  const slug = (readFlag("slug") ?? "lakenah").trim().toLowerCase();
  const ownerEmail = readFlag("owner-email")?.trim();
  const domain = (readFlag("domain") ?? "lakenah.com").trim().toLowerCase().replace(/^www\./, "");
  const contactEmail = readFlag("email")?.trim() || null;
  const contactPhone = readFlag("phone")?.trim() || null;
  const locale = readFlag("locale") === "en" ? "en" : "fr";
  if (!ownerEmail) {
    console.error("Usage: npx tsx scripts/seed-lakenah-website.ts --owner-email <owner email> [--slug lakenah] [--domain lakenah.com] [--email contact@lakenah.com] [--phone ...] [--locale fr|en] [--publish]");
    process.exit(1);
  }
  const context = await ownerContext(slug, ownerEmail);

  // 1. Site settings (also creates the website and the builder's starter pages the first time).
  await saveWebsiteSettings(context, websiteSettingsInputSchema.parse({
    displayName: "Lakenah",
    tagline: locale === "fr" ? "Des technologies et des entreprises qui font avancer." : "Technology and businesses that move people forward.",
    defaultLocale: locale,
    themePreset: "cobalt",
    primaryColor: "#1E3A8A",
    accentColor: "#F59E0B",
    logoUrl: null,
    contactEmail,
    contactPhone,
    addressText: "17200 E Iliff Ave, Ste A12 PMB 1011, Aurora, CO 80013, United States",
    footerText: "© Lakenah LLC — LiteHubs · LiteEvent · GoBrendy · Congo Omega",
    customDomain: domain,
  }));

  // 2. Pages: create or update by slug, then replace their blocks.
  const defs = pages();
  let builder = await getWebsiteBuilder(context);
  const ids: string[] = [];
  for (const def of defs) {
    const input = websitePageCreateSchema.parse({
      slug: def.slug,
      navigationLabelFr: def.navFr, navigationLabelEn: def.navEn,
      titleFr: def.titleFr, titleEn: def.titleEn,
      descriptionFr: def.descFr, descriptionEn: def.descEn,
      seoTitleFr: def.titleFr.slice(0, 180), seoTitleEn: def.titleEn.slice(0, 180),
      seoDescriptionFr: def.descFr.slice(0, 320), seoDescriptionEn: def.descEn.slice(0, 320),
      templateCode: def.template,
      isHome: Boolean(def.isHome),
    });
    const existing = builder.pages.find((p) => p.slug === def.slug);
    const page = existing ? await updateWebsitePage(context, existing.id, input) : await createWebsitePage(context, input);
    if (def.sections) {
      await replaceWebsiteSections(context, page.id, websiteSectionsInputSchema.parse({
        sections: def.sections.map((s) => ({ type: s.type, isVisible: true, content: s.content })),
      }));
    }
    if (hasFlag("publish")) await publishWebsitePage(context, page.id);
    ids.push(page.id);
    console.log(`  ✓ ${def.slug}`);
  }

  // 3. Starter pages Lakenah does not use (projects, impact, careers) are archived, not deleted.
  builder = await getWebsiteBuilder(context);
  const keep = new Set(defs.map((d) => d.slug));
  for (const page of builder.pages) {
    if (!keep.has(page.slug) && page.status !== "archived" && !page.isHome) {
      await archiveWebsitePage(context, page.id);
      console.log(`  – archived ${page.slug}`);
    }
  }
  await reorderWebsitePages(context, { pageIds: [...ids, ...builder.pages.filter((p) => !ids.includes(p.id)).map((p) => p.id)] });

  if (hasFlag("publish")) await setWebsitePublication(context, "published");

  console.log(`\nLakenah website ready (${hasFlag("publish") ? "published" : "draft — review it in the builder"}).`);
  console.log(`  Domain saved: ${domain} (+ www.${domain})`);
  if (!contactEmail) console.log("  ⚠ No --email given: the contact form needs a mailbox. Add it in Website › Settings.");
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => closeDatabase());
