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
  publishWebsiteDesign,
  saveWebsiteDesignDraft,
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
  template: "company" | "operations" | "contact" | "legal" | "blank" | "careers";
  isHome?: boolean;
  /** Menus showing the link (default: every menu). */
  menu?: Array<"topbar" | "header" | "footer">;
  sections?: Section[]; // omitted = keep the builder's own blocks (legal page)
};

/* ------------------------------------------------------------------ content */

const BRANDS = {
  litehubs: "https://litehubs.com",
  liteevent: "https://liteevent.com",
  gobrendy: "https://gobrendy.com",
  congoomega: "https://congoomega.com",
};

/** Official logos of the brands (served by LiteHubs or by each brand). */
const LOGOS = {
  litehubs: "/web-app-manifest-512x512.png",
  liteevent: "https://liteevent.com/logo.png",
  gobrendy: "/website/brands/gobrendy.svg",
  congoomega:
    "https://res.cloudinary.com/aplodelx/image/upload/v1791002767/litehubs/887028f9-6367-4fa6-9e1b-5d8b10fdd9f8/public-website/media-library/purple-yellow-retro-y2k-fashion-store-logo-c913cd83-ae36-4c4d-9877-555491926a43.png",
};
// Animated illustrations (SVG animations run inside <img>).
const IMAGES = {
  hero: "/website/lakenah/hero.svg",
  global: "/website/lakenah/global.svg",
  services: "/website/lakenah/services.svg",
};

/** Scroll-reveal animations of a block (builder "Animation" settings). */
function reveal(items = 0, extra: Record<string, unknown> = {}): Record<string, unknown> {
  const styles: Record<string, unknown> = {
    eyebrow: { animType: "fade", animDuration: 600 },
    title: { animType: "slide-up", animDuration: 800 },
    body: { animType: "fade", animDuration: 900, animDelay: 150 },
    buttons: { animType: "slide-up", animDuration: 700, animDelay: 250 },
    media: { animType: "zoom", animDuration: 900 },
  };
  for (let i = 0; i < items; i++) styles[`item:${i}`] = { animType: "tilt-up", animDuration: 900, animDelay: 120 * i };
  return { ...styles, ...extra };
}
/** Hero: title word by word, then text, buttons and badges. */
const heroReveal = {
  title: { animType: "words", animDuration: 900 },
  body: { animType: "slide-up", animDuration: 800, animDelay: 300 },
  buttons: { animType: "slide-up", animDuration: 700, animDelay: 500 },
  badges: { animType: "fade", animDuration: 900, animDelay: 700 },
};
/** Digital badges under every hero (replaces the builder's default ones). */
const heroBadges = {
  badge1En: "", badge1Fr: "",
  badge2En: "Cloud · AI · Mobile", badge2Fr: "Cloud · IA · Mobile",
  badge3En: "USA · China · Dubai · DR Congo", badge3Fr: "USA · Chine · Dubaï · RD Congo",
};

/** One page per service, in the same order as the service cards. */
const SERVICE_SLUGS = ["digital-transformation", "websites-mobile-apps", "ai-marketing", "business-software", "event-technology", "cloud-security"];

const serviceCards = [
  { titleEn: "Digital transformation", titleFr: "Transformation numérique", tagEn: "STRATEGY", tagFr: "STRATÉGIE", bodyEn: "We audit how your business runs today and move it to the cloud: processes, data, teams and tools.", bodyFr: "Nous analysons votre fonctionnement et passons votre entreprise au cloud : processus, données, équipes et outils." },
  { titleEn: "Websites & apps", titleFr: "Sites et applications", tagEn: "BUILD", tagFr: "CRÉATION", bodyEn: "Fast, bilingual websites, online booking and custom web or mobile apps that convert visitors into customers.", bodyFr: "Sites rapides et bilingues, réservation en ligne, applications web et mobiles sur mesure qui convertissent." },
  { titleEn: "Digital marketing & AI ads", titleFr: "Marketing digital et pubs IA", tagEn: "GROWTH", tagFr: "CROISSANCE", bodyEn: "Social media, SEO and AI-generated video ads with GoBrendy — campaigns that bring measurable leads.", bodyFr: "Réseaux sociaux, SEO et pubs vidéo IA avec GoBrendy : des campagnes qui rapportent des clients mesurables." },
  { titleEn: "Business software rollout", titleFr: "Déploiement de logiciels", tagEn: "OPERATIONS", tagFr: "OPÉRATIONS", bodyEn: "We set up LiteHubs for your team — HR, attendance, payroll, projects — and train your staff.", bodyFr: "Nous installons LiteHubs pour votre équipe — RH, présences, paie, projets — et formons votre personnel." },
  { titleEn: "Event digitalization", titleFr: "Événements numériques", tagEn: "EVENTS", tagFr: "ÉVÉNEMENTS", bodyEn: "Digital invitations, ticketing and QR check-in with LiteEvent for conferences, galas and weddings.", bodyFr: "Invitations numériques, billetterie et entrée QR avec LiteEvent pour conférences, galas et mariages." },
  { titleEn: "Cloud, data & security", titleFr: "Cloud, données et sécurité", tagEn: "INFRASTRUCTURE", tagFr: "INFRASTRUCTURE", bodyEn: "Domains, business e-mail, hosting, backups and access control, managed for you.", bodyFr: "Domaines, e-mails professionnels, hébergement, sauvegardes et contrôle des accès, gérés pour vous." },
];

const brandCards = [
  {
    titleEn: "LiteHubs", titleFr: "LiteHubs", imageUrl: LOGOS.litehubs,
    tagEn: "SAAS · BUSINESS OS", tagFr: "SAAS · GESTION",
    bodyEn: "The cloud platform that runs a company: people, attendance, payroll, inventory, sales, finance, hiring and website — in one secure workspace.",
    bodyFr: "La plateforme cloud qui fait tourner une entreprise : équipes, présences, paie, stock, ventes, finances, recrutement et site web, dans un espace sécurisé.",
    href: BRANDS.litehubs, linkEn: "Visit litehubs.com", linkFr: "Voir litehubs.com",
  },
  {
    titleEn: "LiteEvent", titleFr: "LiteEvent", imageUrl: LOGOS.liteevent,
    tagEn: "EVENT TECH", tagFr: "TECH ÉVÉNEMENTIELLE",
    bodyEn: "Web and mobile event platform: digital invitations, RSVPs, seating plans, ticketing and QR-code check-in for weddings and business events.",
    bodyFr: "Plateforme web et mobile : invitations numériques, confirmations, plan de table, billetterie et entrée par QR code.",
    href: BRANDS.liteevent, linkEn: "Visit liteevent.com", linkFr: "Voir liteevent.com",
  },
  {
    titleEn: "GoBrendy", titleFr: "GoBrendy", imageUrl: LOGOS.gobrendy,
    tagEn: "AI MARKETING", tagFr: "MARKETING IA",
    bodyEn: "AI marketing studio: realistic video ads with voice-over, deep analysis of viral videos and scroll-stopping hooks — no agency needed.",
    bodyFr: "Studio marketing par IA : pubs vidéo réalistes avec voix off, analyse des vidéos virales et accroches qui retiennent l’attention.",
    href: BRANDS.gobrendy, linkEn: "Visit gobrendy.com", linkFr: "Voir gobrendy.com",
  },
  {
    titleEn: "Congo Omega", titleFr: "Congo Omega", imageUrl: LOGOS.congoomega,
    tagEn: "AGRITECH · DR CONGO", tagFr: "AGRITECH · RD CONGO",
    bodyEn: "Our venture in the DR Congo, run end-to-end on LiteHubs — real operations powered by Lakenah software.",
    bodyFr: "Notre activité en RD Congo, gérée de bout en bout sur LiteHubs — de vraies opérations propulsées par nos logiciels.",
    href: BRANDS.congoomega, linkEn: "Visit congoomega.com", linkFr: "Voir congoomega.com",
  },
];

const presenceCards = [
  { titleEn: "United States — Headquarters", titleFr: "États-Unis — Siège", tagEn: "HQ · AURORA, CO", tagFr: "SIÈGE · AURORA, CO", bodyEn: "Lakenah LLC is a US company. Product, engineering, cloud infrastructure and corporate leadership are based in Colorado.", bodyFr: "Lakenah LLC est une société américaine. Produit, ingénierie, infrastructure cloud et direction sont basés au Colorado." },
  { titleEn: "China", titleFr: "Chine", tagEn: "SOURCING · PARTNERS", tagFr: "APPROVISIONNEMENT", bodyEn: "Technology partners, hardware sourcing and supply-chain relationships that support our products and operations.", bodyFr: "Partenaires technologiques, approvisionnement en matériel et chaîne logistique au service de nos produits et opérations." },
  { titleEn: "Dubai — UAE", titleFr: "Dubaï — EAU", tagEn: "MIDDLE EAST HUB", tagFr: "HUB MOYEN-ORIENT", bodyEn: "A business hub connecting our partners across the Middle East, Africa and Asia for trade, partnerships and growth.", bodyFr: "Un hub d’affaires qui relie nos partenaires du Moyen-Orient, d’Afrique et d’Asie pour le commerce et les partenariats." },
  { titleEn: "DR Congo — Africa", titleFr: "RD Congo — Afrique", tagEn: "OPERATIONS · KINSHASA", tagFr: "OPÉRATIONS · KINSHASA", bodyEn: "Field operations with Congo Omega and local teams bringing LiteHubs to African businesses.", bodyFr: "Opérations de terrain avec Congo Omega et des équipes locales qui apportent LiteHubs aux entreprises africaines." },
];

const ctaBlock = (en: string, fr: string): Section => ({
  type: "cta",
  content: {
    kickerEn: "LET’S BUILD TOGETHER", kickerFr: "CONSTRUISONS ENSEMBLE",
    titleEn: en, titleFr: fr,
    bodyEn: "Customers, partners, investors or future teammates — we’d love to hear from you.",
    bodyFr: "Clients, partenaires, investisseurs ou futurs collègues : parlons-en.",
    buttonLabelEn: "Contact Lakenah", buttonLabelFr: "Contacter Lakenah",
    buttonHref: "/contact",
    elementStyles: reveal(),
  },
});

/* ---------------------------------------------- service and product pages */

type Bi = [string, string]; // [English, French]
type ServicePage = {
  slug: string; name: Bi; kicker: Bi; title: Bi; body: Bi; seoDescription: Bi;
  included: Array<[Bi, Bi]>; faq: Array<[Bi, Bi]>; related: string;
};
const SERVICE_PAGES: ServicePage[] = [
  {
    slug: "digital-transformation", name: ["Digital transformation", "Transformation numérique"],
    kicker: ["DIGITAL TRANSFORMATION · USA", "TRANSFORMATION NUMÉRIQUE · USA"],
    title: ["Digital transformation for growing businesses.", "La transformation numérique des entreprises qui grandissent."],
    body: ["We map how your company works today, then move your processes, data and teams to simple cloud tools — step by step, without stopping your business.", "Nous analysons le fonctionnement de votre entreprise, puis passons vos processus, données et équipes sur des outils cloud simples — étape par étape, sans arrêter votre activité."],
    seoDescription: ["Digital transformation services by Lakenah: process audit, cloud migration, data and team tools for small and mid-size businesses in the USA.", "Services de transformation numérique Lakenah : audit des processus, migration cloud, données et outils d’équipe pour les PME."],
    included: [
      [["Process audit", "Audit des processus"], ["We review your workflows, tools and costs and show where digital tools save time.", "Nous étudions vos méthodes, outils et coûts et montrons où le numérique fait gagner du temps."]],
      [["Cloud migration", "Migration cloud"], ["Spreadsheets, paper and old software moved to secure cloud platforms.", "Fichiers Excel, papier et anciens logiciels passés sur des plateformes cloud sécurisées."]],
      [["Data & reporting", "Données et rapports"], ["Dashboards that show the figures that matter, every day.", "Des tableaux de bord avec les chiffres qui comptent, chaque jour."]],
      [["Team training", "Formation des équipes"], ["Your staff learns the new tools, in English or French.", "Votre personnel apprend les nouveaux outils, en anglais ou en français."]],
    ],
    faq: [
      [["How long does a digital transformation take?", "Combien de temps dure une transformation numérique ?"], ["Most small businesses see the first tools live within a few weeks; we plan the rest in clear phases.", "La plupart des PME voient les premiers outils en service en quelques semaines ; le reste est planifié par étapes."]],
      [["Do we need to replace all our software?", "Faut-il remplacer tous nos logiciels ?"], ["No. We keep what works and connect or replace only what slows you down.", "Non. Nous gardons ce qui fonctionne et ne remplaçons que ce qui vous ralentit."]],
    ],
    related: "business-software",
  },
  {
    slug: "websites-mobile-apps", name: ["Websites and mobile apps", "Sites web et applications mobiles"],
    kicker: ["WEBSITES & MOBILE APPS", "SITES WEB ET APPLICATIONS"],
    title: ["Websites and mobile apps that turn visitors into customers.", "Des sites et des applications qui transforment les visiteurs en clients."],
    body: ["Fast, bilingual, search-friendly websites and custom web and mobile apps — designed, built and hosted by Lakenah.", "Sites rapides, bilingues et bien référencés, applications web et mobiles sur mesure — conçus, développés et hébergés par Lakenah."],
    seoDescription: ["Website and mobile app development by Lakenah: fast bilingual websites, online booking, 3D experiences and custom web and mobile applications.", "Création de sites et d’applications mobiles par Lakenah : sites bilingues rapides, réservation en ligne, expériences 3D et applications sur mesure."],
    included: [
      [["Business websites", "Sites d’entreprise"], ["Modern, fast and SEO-ready websites in English and French.", "Des sites modernes, rapides et optimisés pour le référencement, en anglais et en français."]],
      [["Online booking & forms", "Réservation et formulaires"], ["Appointments, quotes and contact requests straight to your team.", "Rendez-vous, devis et demandes de contact directement à votre équipe."]],
      [["Web & mobile apps", "Applications web et mobiles"], ["Custom applications for iOS, Android and the browser.", "Applications sur mesure pour iOS, Android et le navigateur."]],
      [["3D & interactive pages", "Pages 3D et interactives"], ["Product viewers and animated landing pages that stand out.", "Produits en 3D et pages animées qui se démarquent."]],
    ],
    faq: [
      [["Do you host and maintain the website?", "Hébergez-vous et maintenez-vous le site ?"], ["Yes. Hosting, security updates, backups and your domain can be managed by Lakenah.", "Oui. L’hébergement, les mises à jour, les sauvegardes et votre domaine peuvent être gérés par Lakenah."]],
      [["Will I be able to edit my site myself?", "Pourrai-je modifier mon site moi-même ?"], ["Yes. Our website builder lets you change texts, images and blocks without code.", "Oui. Notre créateur de site permet de changer textes, images et blocs sans code."]],
    ],
    related: "ai-marketing",
  },
  {
    slug: "ai-marketing", name: ["AI marketing", "Marketing IA"],
    kicker: ["AI MARKETING", "MARKETING IA"],
    title: ["AI marketing that brings measurable leads.", "Un marketing IA qui apporte des prospects mesurables."],
    body: ["Social media, SEO and AI-generated video ads made with GoBrendy — campaigns built from what already works in your market.", "Réseaux sociaux, SEO et pubs vidéo générées par IA avec GoBrendy — des campagnes construites à partir de ce qui marche déjà dans votre marché."],
    seoDescription: ["AI marketing services by Lakenah: AI video ads with voice-over, social media, SEO and viral video analysis powered by GoBrendy.", "Services de marketing IA Lakenah : pubs vidéo IA avec voix off, réseaux sociaux, SEO et analyse de vidéos virales avec GoBrendy."],
    included: [
      [["AI video ads", "Pubs vidéo IA"], ["Realistic video ads with voice-over for TikTok, Instagram and Facebook.", "Des pubs vidéo réalistes avec voix off pour TikTok, Instagram et Facebook."]],
      [["Viral video analysis", "Analyse des vidéos virales"], ["We study the videos that work in your niche and adapt their structure.", "Nous étudions les vidéos qui marchent dans votre secteur et adaptons leur structure."]],
      [["Social media management", "Gestion des réseaux sociaux"], ["Content calendar, publishing and community replies.", "Calendrier de contenu, publications et réponses à la communauté."]],
      [["SEO & local search", "SEO et recherche locale"], ["Be found on Google and in maps by customers near you.", "Soyez trouvé sur Google et sur les cartes par les clients proches de vous."]],
    ],
    faq: [
      [["Do I need to film anything?", "Dois-je filmer quelque chose ?"], ["No. GoBrendy creates video ads from your product photos and a short brief.", "Non. GoBrendy crée des pubs vidéo à partir de photos de vos produits et d’un court brief."]],
      [["How do you measure results?", "Comment mesurez-vous les résultats ?"], ["Every campaign is tracked: views, clicks, leads and cost per lead, reported monthly.", "Chaque campagne est suivie : vues, clics, prospects et coût par prospect, avec un rapport mensuel."]],
    ],
    related: "websites-mobile-apps",
  },
  {
    slug: "business-software", name: ["Business software implementation", "Déploiement de logiciels de gestion"],
    kicker: ["BUSINESS SOFTWARE", "LOGICIELS DE GESTION"],
    title: ["Business software, set up and running for your team.", "Des logiciels de gestion installés et utilisés par votre équipe."],
    body: ["We implement LiteHubs for your company — people, attendance, payroll, projects and website — configure it to your rules and train your staff.", "Nous déployons LiteHubs pour votre entreprise — personnel, présences, paie, projets et site — le configurons selon vos règles et formons votre personnel."],
    seoDescription: ["Business software implementation by Lakenah: LiteHubs setup for HR, attendance, payroll and projects, data import and staff training.", "Déploiement de logiciels de gestion par Lakenah : installation de LiteHubs pour les RH, les présences, la paie et les projets, import des données et formation."],
    included: [
      [["Setup & configuration", "Installation et configuration"], ["Roles, sites, schedules and approval rules matched to your company.", "Rôles, sites, horaires et règles d’approbation adaptés à votre entreprise."]],
      [["Data import", "Import des données"], ["Employees, records and history imported from your files.", "Employés, fiches et historique importés depuis vos fichiers."]],
      [["Training", "Formation"], ["Managers and staff trained on web and mobile.", "Managers et personnel formés sur le web et sur mobile."]],
      [["Ongoing support", "Support continu"], ["A reachable team when you need help or a change.", "Une équipe joignable quand vous avez besoin d’aide ou d’un changement."]],
    ],
    faq: [
      [["Which software do you implement?", "Quels logiciels déployez-vous ?"], ["Mainly LiteHubs, our own platform, connected to the tools you already use.", "Principalement LiteHubs, notre propre plateforme, connectée aux outils que vous utilisez déjà."]],
      [["Can it work across several sites or countries?", "Peut-il fonctionner sur plusieurs sites ou pays ?"], ["Yes. LiteHubs handles several sites, languages and currencies.", "Oui. LiteHubs gère plusieurs sites, langues et devises."]],
    ],
    related: "digital-transformation",
  },
  {
    slug: "event-technology", name: ["Event technology", "Technologie événementielle"],
    kicker: ["EVENT TECHNOLOGY", "TECHNOLOGIE ÉVÉNEMENTIELLE"],
    title: ["Event technology from invitation to check-in.", "La technologie événementielle, de l’invitation à l’entrée."],
    body: ["Digital invitations, RSVPs, seating plans, ticketing and QR check-in with LiteEvent — for conferences, galas, weddings and corporate events.", "Invitations numériques, confirmations, plan de table, billetterie et entrée par QR code avec LiteEvent — pour conférences, galas, mariages et événements d’entreprise."],
    seoDescription: ["Event technology by Lakenah: digital invitations, RSVPs, seating plans, online ticketing and QR code check-in powered by LiteEvent.", "Technologie événementielle Lakenah : invitations numériques, confirmations, plans de table, billetterie en ligne et entrée QR avec LiteEvent."],
    included: [
      [["Digital invitations", "Invitations numériques"], ["Branded invitations by e-mail and messaging with live RSVPs.", "Invitations à vos couleurs par e-mail et messagerie, avec confirmations en direct."]],
      [["Ticketing", "Billetterie"], ["Sell tickets online with secure payment.", "Vente de billets en ligne avec paiement sécurisé."]],
      [["Seating plans", "Plans de table"], ["Seat hundreds of guests in minutes.", "Placez des centaines d’invités en quelques minutes."]],
      [["QR check-in", "Entrée par QR code"], ["Fast, controlled entry with a phone.", "Une entrée rapide et contrôlée avec un téléphone."]],
    ],
    faq: [
      [["Can guests use their phones?", "Les invités peuvent-ils utiliser leur téléphone ?"], ["Yes. Invitations, tickets and check-in all work on mobile.", "Oui. Invitations, billets et entrée fonctionnent sur mobile."]],
      [["Do you support large events?", "Gérez-vous les grands événements ?"], ["Yes, from private receptions to conferences with large guest lists.", "Oui, des réceptions privées aux conférences avec de grandes listes d’invités."]],
    ],
    related: "websites-mobile-apps",
  },
  {
    slug: "cloud-security", name: ["Cloud and security", "Cloud et sécurité"],
    kicker: ["CLOUD & SECURITY", "CLOUD ET SÉCURITÉ"],
    title: ["Cloud and security, managed for you.", "Le cloud et la sécurité, gérés pour vous."],
    body: ["Domains, business e-mail, hosting, backups and access control — configured properly and watched over, so you can focus on your business.", "Domaines, e-mails professionnels, hébergement, sauvegardes et contrôle des accès — bien configurés et surveillés, pour que vous restiez concentré sur votre activité."],
    seoDescription: ["Cloud and security services by Lakenah: domains, business e-mail, hosting, backups, access control and monitoring for small businesses.", "Services cloud et sécurité Lakenah : domaines, e-mails professionnels, hébergement, sauvegardes, contrôle des accès et surveillance pour les PME."],
    included: [
      [["Domains & e-mail", "Domaines et e-mails"], ["Professional e-mail on your domain, set up with the right security records.", "E-mails professionnels sur votre domaine, avec les bons enregistrements de sécurité."]],
      [["Hosting", "Hébergement"], ["Reliable cloud hosting for your website and apps.", "Un hébergement cloud fiable pour votre site et vos applications."]],
      [["Backups", "Sauvegardes"], ["Automatic backups and a tested recovery plan.", "Des sauvegardes automatiques et un plan de reprise testé."]],
      [["Access control", "Contrôle des accès"], ["Roles, strong passwords and an audit trail of who did what.", "Rôles, mots de passe forts et historique de qui a fait quoi."]],
    ],
    faq: [
      [["Can you move our existing e-mail and website?", "Pouvez-vous transférer nos e-mails et notre site existants ?"], ["Yes. We plan the move so e-mail and the website keep working during the change.", "Oui. Nous planifions le transfert pour que les e-mails et le site continuent de fonctionner."]],
      [["Do you monitor our services?", "Surveillez-vous nos services ?"], ["Yes. Uptime, renewals and certificates are watched, with alerts before anything expires.", "Oui. Disponibilité, renouvellements et certificats sont surveillés, avec des alertes avant toute expiration."]],
    ],
    related: "digital-transformation",
  },
];

type ProductPage = { slug: string; name: string; url: string; logo: string; kicker: Bi; title: Bi; body: Bi; seoDescription: Bi; features: Array<[Bi, Bi]> };
const PRODUCT_PAGES: ProductPage[] = [
  {
    slug: "litehubs", name: "LiteHubs", url: "https://litehubs.com", logo: "/web-app-manifest-512x512.png",
    kicker: ["LITEHUBS · BY LAKENAH", "LITEHUBS · PAR LAKENAH"],
    title: ["LiteHubs: the cloud platform that runs your business.", "LiteHubs : la plateforme cloud qui fait tourner votre entreprise."],
    body: ["People, attendance, payroll, projects, hiring and website in one secure workspace — built and operated by Lakenah.", "Personnel, présences, paie, projets, recrutement et site web dans un seul espace sécurisé — créé et exploité par Lakenah."],
    seoDescription: ["LiteHubs by Lakenah: cloud business software for HR, attendance, payroll, projects, hiring and website building, in English and French.", "LiteHubs par Lakenah : logiciel de gestion cloud pour les RH, les présences, la paie, les projets, le recrutement et la création de site."],
    features: [
      [["People & attendance", "Personnel et présences"], ["Employee records, clock-in, shifts and leave.", "Fiches employés, pointage, horaires et congés."]],
      [["Payroll", "Paie"], ["Payslips and pay history for every employee.", "Bulletins et historique de paie pour chaque employé."]],
      [["Projects & tasks", "Projets et tâches"], ["Plan work, assign tasks and follow budgets.", "Planifier, assigner les tâches et suivre les budgets."]],
      [["Website builder", "Créateur de site"], ["Publish your company website on your own domain.", "Publiez le site de votre entreprise sur votre propre domaine."]],
    ],
  },
  {
    slug: "liteevent", name: "LiteEvent", url: "https://liteevent.com", logo: "https://liteevent.com/logo.png",
    kicker: ["LITEEVENT · BY LAKENAH", "LITEEVENT · PAR LAKENAH"],
    title: ["LiteEvent: events made simple, on web and mobile.", "LiteEvent : des événements simples, sur le web et sur mobile."],
    body: ["Invitations, RSVPs, seating plans, ticketing and QR check-in in one platform with a mobile app.", "Invitations, confirmations, plans de table, billetterie et entrée QR dans une seule plateforme avec application mobile."],
    seoDescription: ["LiteEvent by Lakenah: event management software with digital invitations, RSVPs, seating plans, ticketing and QR code check-in.", "LiteEvent par Lakenah : logiciel de gestion d’événements avec invitations numériques, confirmations, plans de table, billetterie et entrée QR."],
    features: [
      [["Invitations & RSVPs", "Invitations et confirmations"], ["Send invitations and follow answers live.", "Envoyez les invitations et suivez les réponses en direct."]],
      [["Seating plans", "Plans de table"], ["Drag-and-drop seating for any venue.", "Plan de table glisser-déposer pour toutes les salles."]],
      [["Ticketing", "Billetterie"], ["Online ticket sales with secure payment.", "Vente de billets en ligne avec paiement sécurisé."]],
      [["QR check-in", "Entrée QR"], ["Scan guests at the door with a phone.", "Scannez les invités à l’entrée avec un téléphone."]],
    ],
  },
  {
    slug: "gobrendy", name: "GoBrendy", url: "https://gobrendy.com", logo: "/website/brands/gobrendy.svg",
    kicker: ["GOBRENDY · BY LAKENAH", "GOBRENDY · PAR LAKENAH"],
    title: ["GoBrendy: the AI marketing studio for small businesses.", "GoBrendy : le studio marketing IA des petites entreprises."],
    body: ["Create realistic video ads with voice-over, analyze viral videos and write hooks that stop the scroll — no agency needed.", "Créez des pubs vidéo réalistes avec voix off, analysez les vidéos virales et écrivez des accroches qui arrêtent le scroll — sans agence."],
    seoDescription: ["GoBrendy by Lakenah: AI marketing studio to create video ads with voice-over, analyze viral videos and generate hooks for social media.", "GoBrendy par Lakenah : studio marketing IA pour créer des pubs vidéo avec voix off, analyser les vidéos virales et générer des accroches."],
    features: [
      [["AI video ads", "Pubs vidéo IA"], ["Video ads from your product photos.", "Des pubs vidéo à partir de vos photos produit."]],
      [["Voice-over", "Voix off"], ["Natural voices in several languages.", "Des voix naturelles en plusieurs langues."]],
      [["Video Analyzer", "Analyse vidéo"], ["Understand why a video goes viral.", "Comprenez pourquoi une vidéo devient virale."]],
      [["Hook Lab", "Hook Lab"], ["Hooks built for the first 3 seconds.", "Des accroches pour les 3 premières secondes."]],
    ],
  },
];

function servicePage(service: ServicePage): PageDef {
  const related = SERVICE_PAGES.find((item) => item.slug === service.related);
  return {
    slug: service.slug, template: "company", menu: [],
    navEn: service.name[0], navFr: service.name[1],
    titleEn: `${service.name[0]} Services`, titleFr: service.name[1],
    descEn: service.seoDescription[0], descFr: service.seoDescription[1],
    sections: [
      {
        type: "hero",
        content: {
          kickerEn: service.kicker[0], kickerFr: service.kicker[1],
          titleEn: service.title[0], titleFr: service.title[1],
          bodyEn: service.body[0], bodyFr: service.body[1],
          imageUrl: IMAGES.services,
          primaryLabelEn: "Book a free consultation", primaryLabelFr: "Consultation gratuite", primaryHref: "/contact",
          secondaryLabelEn: "All services", secondaryLabelFr: "Tous les services", secondaryHref: "/services",
          ...heroBadges,
          elementStyles: heroReveal,
        },
      },
      {
        type: "feature_grid",
        content: {
          kickerEn: "WHAT’S INCLUDED", kickerFr: "CE QUI EST INCLUS",
          titleEn: `${service.name[0]}, end to end.`, titleFr: `${service.name[1]}, de bout en bout.`,
          items: service.included.map(([title, body]) => ({ titleEn: title[0], titleFr: title[1], bodyEn: body[0], bodyFr: body[1] })),
          elementStyles: reveal(service.included.length),
        },
      },
      {
        type: "feature_grid",
        content: {
          kickerEn: "HOW IT WORKS", kickerFr: "COMMENT ÇA SE PASSE",
          titleEn: "Four clear steps.", titleFr: "Quatre étapes claires.",
          blockVariant: "cards-numbered",
          items: [
            { titleEn: "Discover", titleFr: "Comprendre", bodyEn: "A free call about your goals and budget.", bodyFr: "Un appel gratuit sur vos objectifs et votre budget." },
            { titleEn: "Plan", titleFr: "Planifier", bodyEn: "A clear proposal with scope, timing and price.", bodyFr: "Une proposition claire : périmètre, délais et prix." },
            { titleEn: "Deliver", titleFr: "Réaliser", bodyEn: "We build, test and launch with your team.", bodyFr: "Nous créons, testons et lançons avec votre équipe." },
            { titleEn: "Support", titleFr: "Accompagner", bodyEn: "Ongoing help and improvements.", bodyFr: "Aide et améliorations continues." },
          ],
          elementStyles: reveal(4),
        },
      },
      {
        type: "faq",
        content: {
          kickerEn: "FAQ", kickerFr: "QUESTIONS FRÉQUENTES",
          titleEn: `${service.name[0]}: questions`, titleFr: `${service.name[1]} : questions`,
          items: service.faq.map(([q, a]) => ({ questionEn: q[0], questionFr: q[1], answerEn: a[0], answerFr: a[1] })),
          elementStyles: reveal(),
        },
      },
      {
        type: "cta",
        content: {
          kickerEn: related ? `ALSO SEE: ${related.name[0].toUpperCase()}` : "LET’S TALK", kickerFr: related ? `À VOIR AUSSI : ${related.name[1].toUpperCase()}` : "PARLONS-EN",
          titleEn: `Start your ${service.name[0].toLowerCase()} project.`, titleFr: `Lancez votre projet : ${service.name[1].toLowerCase()}.`,
          bodyEn: "Free consultation · reply within one business day.", bodyFr: "Consultation gratuite · réponse sous un jour ouvré.",
          buttonLabelEn: "Contact Lakenah", buttonLabelFr: "Contacter Lakenah", buttonHref: "/contact",
          elementStyles: reveal(),
        },
      },
    ],
  };
}

function productPage(product: ProductPage): PageDef {
  return {
    slug: product.slug, template: "company", menu: [],
    navEn: product.name, navFr: product.name,
    titleEn: `${product.name} by Lakenah`, titleFr: `${product.name} par Lakenah`,
    descEn: product.seoDescription[0], descFr: product.seoDescription[1],
    sections: [
      {
        type: "hero",
        content: {
          kickerEn: product.kicker[0], kickerFr: product.kicker[1],
          titleEn: product.title[0], titleFr: product.title[1],
          bodyEn: product.body[0], bodyFr: product.body[1],
          imageUrl: IMAGES.hero,
          primaryLabelEn: `Go to ${product.url.replace("https://", "")}`, primaryLabelFr: `Aller sur ${product.url.replace("https://", "")}`, primaryHref: product.url,
          secondaryLabelEn: "All platforms", secondaryLabelFr: "Toutes les plateformes", secondaryHref: "/platforms",
          ...heroBadges,
          elementStyles: heroReveal,
        },
      },
      {
        type: "feature_grid",
        content: {
          kickerEn: "FEATURES", kickerFr: "FONCTIONNALITÉS",
          titleEn: `What ${product.name} does.`, titleFr: `Ce que fait ${product.name}.`,
          items: [
            ...product.features.map(([title, body]) => ({ titleEn: title[0], titleFr: title[1], bodyEn: body[0], bodyFr: body[1] })),
          ],
          elementStyles: reveal(product.features.length),
        },
      },
      {
        type: "image_callout",
        content: {
          kickerEn: "BUILT BY LAKENAH", kickerFr: "CRÉÉ PAR LAKENAH",
          titleEn: `${product.name} is designed, built and run by Lakenah.`, titleFr: `${product.name} est conçu, développé et exploité par Lakenah.`,
          bodyEn: "A US digital company with teams and partners in China, Dubai and the DR Congo. Need help getting started? Our team sets it up for you.",
          bodyFr: "Une entreprise numérique américaine, avec des équipes et partenaires en Chine, à Dubaï et en RD Congo. Besoin d’aide pour démarrer ? Notre équipe s’en occupe.",
          imageUrl: IMAGES.global,
          buttonLabelEn: "Talk to our team", buttonLabelFr: "Parler à l’équipe", buttonHref: "/contact",
          elementStyles: reveal(),
        },
      },
      {
        type: "cta",
        content: {
          kickerEn: product.name.toUpperCase(), kickerFr: product.name.toUpperCase(),
          titleEn: `Start with ${product.name} today.`, titleFr: `Commencez avec ${product.name} dès aujourd’hui.`,
          bodyEn: `Visit ${product.url.replace("https://", "")} to see plans and create your account.`, bodyFr: `Rendez-vous sur ${product.url.replace("https://", "")} pour voir les offres et créer votre compte.`,
          buttonLabelEn: `Visit ${product.name}`, buttonLabelFr: `Voir ${product.name}`, buttonHref: product.url,
          elementStyles: reveal(),
        },
      },
    ],
  };
}

function pages(): PageDef[] {
  return [
    {
      slug: "accueil", isHome: true, template: "company",
      navEn: "Home", navFr: "Accueil",
      titleEn: "Lakenah | Software, AI & Digital Solutions",
      titleFr: "Lakenah — Entreprise numérique américaine : logiciels, IA et transformation digitale",
      descEn: "Transform your business with Lakenah. Explore software development, websites, AI marketing, cloud solutions and innovative digital platforms.",
      descFr: "Lakenah LLC est une entreprise numérique américaine. Nous créons LiteHubs, LiteEvent, GoBrendy et Congo Omega, et accompagnons les entreprises dans leur transformation digitale.",
      sections: [
        {
          type: "hero",
          content: {
            kickerEn: "LAKENAH · DIGITAL COMPANY · USA", kickerFr: "LAKENAH · ENTREPRISE NUMÉRIQUE · USA",
            titleEn: "We build the digital future of business.",
            titleFr: "Nous construisons l’avenir numérique des entreprises.",
            bodyEn: "Lakenah is a US technology company. We create cloud platforms, AI products and mobile apps — and we help companies across the United States go digital.",
            bodyFr: "Lakenah est une entreprise technologique américaine. Nous créons des plateformes cloud, des produits IA et des applications mobiles — et nous aidons les entreprises à passer au numérique.",
            imageUrl: IMAGES.hero,
            // Live 3D globe (USA HQ → China, Dubai, DR Congo, brands in orbit).
            embedUrl: "/website/lakenah/3d.html?embed=1",
            primaryLabelEn: "Start your digital project", primaryLabelFr: "Lancer votre projet digital", primaryHref: "/services",
            secondaryLabelEn: "Our platforms", secondaryLabelFr: "Nos plateformes", secondaryHref: "/platforms",
            ...heroBadges,
            elementStyles: heroReveal,
          },
        },
        {
          type: "metrics",
          content: {
            kickerEn: "LAKENAH AT A GLANCE", kickerFr: "LAKENAH EN BREF",
            titleEn: "Built in the USA. Working worldwide.",
            titleFr: "Conçu aux États-Unis. Actif dans le monde.",
            items: [
              { value: "4", labelEn: "Digital platforms", labelFr: "Plateformes numériques" },
              { value: "4", labelEn: "Regions · USA · China · UAE · DR Congo", labelFr: "Régions · USA · Chine · EAU · RD Congo" },
              { value: "24/7", labelEn: "Cloud availability", labelFr: "Disponibilité cloud" },
              { value: "EN · FR", labelEn: "Multilingual by design", labelFr: "Multilingue par conception" },
            ],
            elementStyles: reveal(4),
          },
        },
        {
          type: "feature_grid",
          content: {
            kickerEn: "DIGITAL SERVICES", kickerFr: "SERVICES NUMÉRIQUES", anchor: "services",
            titleEn: "Your digital transformation partner in the US.",
            titleFr: "Votre partenaire de transformation numérique aux États-Unis.",
            bodyEn: "From the first website to a fully digital company: strategy, software, marketing and support from one team.",
            bodyFr: "Du premier site web à l’entreprise 100 % numérique : stratégie, logiciels, marketing et accompagnement par une seule équipe.",
            items: serviceCards.slice(0, 3).map((card, index) => ({ ...card, href: `/${SERVICE_SLUGS[index]}`, linkEn: "Learn more", linkFr: "En savoir plus" })),
            elementStyles: reveal(3),
          },
        },
        {
          type: "feature_grid",
          content: {
            kickerEn: "OUR PLATFORMS", kickerFr: "NOS PLATEFORMES", anchor: "platforms",
            titleEn: "One company. Four digital brands.",
            titleFr: "Une entreprise. Quatre marques numériques.",
            bodyEn: "Products we design, build and run ourselves — trusted by businesses and event organizers.",
            bodyFr: "Des produits que nous concevons, développons et exploitons nous-mêmes.",
            items: brandCards,
            elementStyles: reveal(4),
          },
        },
        {
          type: "image_callout",
          content: {
            kickerEn: "HOW WE WORK", kickerFr: "NOTRE MÉTHODE",
            titleEn: "Strategy, build, launch, grow.",
            titleFr: "Stratégie, création, lancement, croissance.",
            bodyEn: "A clear four-step method: we understand your goals, build the right tools, launch them with your team, then grow your results with data and marketing.",
            bodyFr: "Une méthode claire en quatre étapes : comprendre vos objectifs, créer les bons outils, les lancer avec votre équipe, puis faire grandir vos résultats.",
            imageUrl: IMAGES.services,
            buttonLabelEn: "Book a free consultation", buttonLabelFr: "Consultation gratuite", buttonHref: "/contact",
            elementStyles: reveal(),
          },
        },
        {
          type: "image_callout",
          content: {
            kickerEn: "GLOBAL PRESENCE", kickerFr: "PRÉSENCE MONDIALE",
            titleEn: "Headquartered in the USA, active on three continents.",
            titleFr: "Siège aux États-Unis, actifs sur trois continents.",
            bodyEn: "Our headquarters are in Aurora, Colorado. Partners in China, a hub in Dubai and operations in the DR Congo keep us close to the businesses we serve.",
            bodyFr: "Notre siège est à Aurora (Colorado). Des partenaires en Chine, un hub à Dubaï et des opérations en RD Congo nous rapprochent de nos clients.",
            imageUrl: IMAGES.global,
            buttonLabelEn: "Explore it in 3D", buttonLabelFr: "Explorer en 3D", buttonHref: "/experience",
            blockVariant: "callout-left",
            elementStyles: reveal(),
          },
        },
        {
          type: "faq",
          content: {
            kickerEn: "FAQ", kickerFr: "QUESTIONS FRÉQUENTES",
            titleEn: "Frequently asked questions", titleFr: "Questions fréquentes",
            items: [
              { questionEn: "What is Lakenah?", questionFr: "Qu’est-ce que Lakenah ?", answerEn: "Lakenah LLC is a US digital company. We build and operate LiteHubs, LiteEvent, GoBrendy and Congo Omega, and we deliver digital transformation and marketing projects for businesses.", answerFr: "Lakenah LLC est une entreprise numérique américaine. Nous créons et exploitons LiteHubs, LiteEvent, GoBrendy et Congo Omega, et réalisons des projets de transformation numérique et de marketing." },
              { questionEn: "Can Lakenah digitalize my business?", questionFr: "Lakenah peut-elle digitaliser mon entreprise ?", answerEn: "Yes. We build websites and apps, set up business software, run digital marketing and AI video campaigns, and train your team. Start with a free consultation.", answerFr: "Oui. Sites et applications, logiciels de gestion, marketing digital et campagnes vidéo IA, formation de vos équipes. Commencez par une consultation gratuite." },
              { questionEn: "Where is Lakenah based?", questionFr: "Où est basée Lakenah ?", answerEn: "Our headquarters are in Aurora, Colorado, USA, with partners in China, a hub in Dubai (UAE) and operations in the DR Congo.", answerFr: "Notre siège est à Aurora (Colorado, États-Unis), avec des partenaires en Chine, un hub à Dubaï (EAU) et des opérations en RD Congo." },
              { questionEn: "Do you offer partnerships?", questionFr: "Proposez-vous des partenariats ?", answerEn: "Yes — distribution, integration, reseller or investment. Tell us about your project from the Contact page.", answerFr: "Oui : distribution, intégration, revente ou investissement. Présentez-nous votre projet depuis la page Contact." },
            ],
            elementStyles: reveal(),
          },
        },
        ctaBlock("Ready to take your business digital?", "Prêt à passer votre entreprise au numérique ?"),
      ],
    },
    {
      slug: "services", template: "company",
      navEn: "Services", navFr: "Services",
      titleEn: "Digital transformation & marketing services — Lakenah", titleFr: "Services de transformation numérique et marketing — Lakenah",
      descEn: "Websites, apps, business software, digital marketing and AI video ads for US businesses — by Lakenah LLC.",
      descFr: "Sites, applications, logiciels de gestion, marketing digital et pubs vidéo IA pour les entreprises — par Lakenah LLC.",
      sections: [
        {
          type: "hero",
          content: {
            kickerEn: "DIGITAL SERVICES · USA", kickerFr: "SERVICES NUMÉRIQUES · USA",
            titleEn: "Take your business digital — with one partner.",
            titleFr: "Passez votre entreprise au numérique — avec un seul partenaire.",
            bodyEn: "Lakenah helps American small and mid-size businesses modernize: websites, apps, cloud software, digital marketing and AI-powered advertising.",
            bodyFr: "Lakenah aide les PME à se moderniser : sites, applications, logiciels cloud, marketing digital et publicité propulsée par l’IA.",
            imageUrl: IMAGES.services,
            primaryLabelEn: "Book a free consultation", primaryLabelFr: "Consultation gratuite", primaryHref: "/contact",
            secondaryLabelEn: "See our services", secondaryLabelFr: "Voir nos services", secondaryHref: "#offer",
            ...heroBadges,
            elementStyles: heroReveal,
          },
        },
        {
          type: "feature_grid",
          content: {
            kickerEn: "WHAT WE DO", kickerFr: "CE QUE NOUS FAISONS", anchor: "offer",
            titleEn: "Everything you need to go digital.",
            titleFr: "Tout ce qu’il faut pour passer au numérique.",
            items: serviceCards.map((card, index) => ({ ...card, href: `/${SERVICE_SLUGS[index]}`, linkEn: "Learn more", linkFr: "En savoir plus" })),
            elementStyles: reveal(6),
          },
        },
        {
          type: "feature_grid",
          content: {
            kickerEn: "OUR PROCESS", kickerFr: "NOTRE MÉTHODE",
            titleEn: "From idea to measurable results.",
            titleFr: "De l’idée aux résultats mesurables.",
            blockVariant: "cards-numbered",
            items: [
              { titleEn: "Discover", titleFr: "Comprendre", bodyEn: "A free call to understand your business, goals and budget.", bodyFr: "Un appel gratuit pour comprendre votre activité, vos objectifs et votre budget." },
              { titleEn: "Design & build", titleFr: "Concevoir et créer", bodyEn: "We design and build your website, app or software setup.", bodyFr: "Nous concevons et créons votre site, application ou logiciel." },
              { titleEn: "Launch & train", titleFr: "Lancer et former", bodyEn: "We go live with you and train your team.", bodyFr: "Nous lançons avec vous et formons votre équipe." },
              { titleEn: "Grow", titleFr: "Faire grandir", bodyEn: "Marketing, AI ads and monthly reports to keep growing.", bodyFr: "Marketing, pubs IA et rapports mensuels pour continuer à grandir." },
            ],
            elementStyles: reveal(4),
          },
        },
        {
          type: "metrics",
          content: {
            kickerEn: "WHY LAKENAH", kickerFr: "POURQUOI LAKENAH",
            titleEn: "We use the tools we sell.",
            titleFr: "Nous utilisons les outils que nous vendons.",
            items: [
              { value: "1", labelEn: "Partner for strategy, tech and marketing", labelFr: "Partenaire pour stratégie, tech et marketing" },
              { value: "4", labelEn: "In-house platforms", labelFr: "Plateformes maison" },
              { value: "EN · FR", labelEn: "Bilingual team", labelFr: "Équipe bilingue" },
              { value: "USA", labelEn: "US company, global reach", labelFr: "Société américaine, portée mondiale" },
            ],
            elementStyles: reveal(4),
          },
        },
        ctaBlock("Let’s plan your digital project.", "Planifions votre projet numérique."),
      ],
    },
    {
      slug: "platforms", template: "operations",
      navEn: "Platforms", navFr: "Plateformes",
      titleEn: "Our digital platforms", titleFr: "Nos plateformes numériques",
      descEn: "LiteHubs, LiteEvent, GoBrendy and Congo Omega in detail.",
      descFr: "LiteHubs, LiteEvent, GoBrendy et Congo Omega en détail.",
      sections: [
        {
          type: "hero",
          content: {
            kickerEn: "OUR PLATFORMS", kickerFr: "NOS PLATEFORMES",
            titleEn: "Software to run, celebrate, market and grow.",
            titleFr: "Des logiciels pour gérer, célébrer, vendre et grandir.",
            bodyEn: "Discover what each Lakenah brand does, then visit its website to get started.",
            bodyFr: "Découvrez chaque marque Lakenah, puis rendez-vous sur son site pour commencer.",
            imageUrl: IMAGES.hero,
            primaryLabelEn: "LiteHubs", primaryLabelFr: "LiteHubs", primaryHref: "#litehubs",
            secondaryLabelEn: "GoBrendy", secondaryLabelFr: "GoBrendy", secondaryHref: "#gobrendy",
            ...heroBadges,
            elementStyles: heroReveal,
          },
        },
        brandSection("litehubs", LOGOS.litehubs, "LITEHUBS · SAAS BUSINESS PLATFORM", "LITEHUBS · PLATEFORME SAAS",
          "Your whole company in one cloud workspace.", "Toute votre entreprise dans un espace cloud.",
          "LiteHubs replaces spreadsheets and scattered tools. Every company gets its own secure workspace with only the modules it needs.",
          "LiteHubs remplace les fichiers Excel et les outils éparpillés. Chaque entreprise a son espace sécurisé avec les modules dont elle a besoin.",
          [
            ["People & attendance", "Équipes et présences", "Employee records, clock-in, shifts, leave and payroll.", "Fiches employés, pointage, horaires, congés et paie."],
            ["Projects & tasks", "Projets et tâches", "Plan projects, assign tasks and follow budgets.", "Planifiez les projets, assignez les tâches, suivez les budgets."],
            ["Hiring & website", "Recrutement et site web", "Job posts, applications and a built-in website builder.", "Offres, candidatures et créateur de site intégré."],
          ], BRANDS.litehubs, "Go to litehubs.com", "Aller sur litehubs.com"),
        brandSection("liteevent", LOGOS.liteevent, "LITEEVENT · EVENT TECH", "LITEEVENT · TECH ÉVÉNEMENTIELLE",
          "Flawless events, from the first invite to the last ticket.", "Des événements réussis, de la première invitation au dernier billet.",
          "LiteEvent powers weddings, conferences and business events on the web and in its mobile app.",
          "LiteEvent accompagne mariages, conférences et événements professionnels sur le web et sur mobile.",
          [
            ["Invitations & RSVPs", "Invitations et confirmations", "Send digital invitations and track who’s coming in real time.", "Invitations numériques et suivi des confirmations en temps réel."],
            ["Seating plans", "Plan de table", "Seat hundreds of guests in minutes.", "Placez des centaines d’invités en quelques minutes."],
            ["Tickets & QR check-in", "Billets et QR code", "Sell tickets and scan guests at the door.", "Vendez des billets et scannez les invités à l’entrée."],
          ], BRANDS.liteevent, "Go to liteevent.com", "Aller sur liteevent.com"),
        brandSection("gobrendy", LOGOS.gobrendy, "GOBRENDY · AI MARKETING", "GOBRENDY · MARKETING IA",
          "Ads that stop the scroll, made in minutes with AI.", "Des pubs qui arrêtent le scroll, créées en minutes par l’IA.",
          "GoBrendy is our AI marketing studio for businesses that want professional video without an agency.",
          "GoBrendy est notre studio marketing IA pour les entreprises qui veulent des vidéos professionnelles sans agence.",
          [
            ["AI video ads", "Pubs vidéo IA", "Realistic videos with voice-over for TikTok, Instagram and Facebook.", "Vidéos réalistes avec voix off pour TikTok, Instagram et Facebook."],
            ["Video Analyzer", "Analyse vidéo", "Understand why a video goes viral, second by second.", "Comprendre pourquoi une vidéo devient virale, seconde par seconde."],
            ["Hook Lab", "Hook Lab", "Hooks built to win the first 3 seconds.", "Des accroches pour gagner les 3 premières secondes."],
          ], BRANDS.gobrendy, "Go to gobrendy.com", "Aller sur gobrendy.com"),
        brandSection("congo-omega", LOGOS.congoomega, "CONGO OMEGA · AGRITECH · DR CONGO", "CONGO OMEGA · AGRITECH · RD CONGO",
          "Technology applied to the field in Africa.", "La technologie appliquée au terrain en Afrique.",
          "Congo Omega is Lakenah’s venture in the DR Congo, run end-to-end on LiteHubs — proof that our software works in real operations.",
          "Congo Omega est l’activité de Lakenah en RD Congo, gérée de bout en bout sur LiteHubs — la preuve que nos logiciels fonctionnent sur le terrain.",
          [
            ["Run on LiteHubs", "Géré sur LiteHubs", "Teams, projects and reporting in one workspace.", "Équipes, projets et rapports dans un seul espace."],
            ["Data-driven", "Piloté par les données", "Daily figures and dashboards for every decision.", "Chiffres quotidiens et tableaux de bord pour décider."],
            ["Local jobs", "Emplois locaux", "Creating value and jobs in Kinshasa.", "Créer de la valeur et des emplois à Kinshasa."],
          ], BRANDS.congoomega, "Go to congoomega.com", "Aller sur congoomega.com"),
        ctaBlock("Questions about one of our platforms?", "Une question sur l’une de nos plateformes ?"),
      ],
    },
    {
      slug: "about", template: "company", menu: ["footer"],
      navEn: "Company", navFr: "Entreprise",
      titleEn: "About Lakenah", titleFr: "À propos de Lakenah",
      descEn: "Lakenah LLC: a US digital company, its mission, its values and its global footprint.",
      descFr: "Lakenah LLC : entreprise numérique américaine, sa mission, ses valeurs et sa présence mondiale.",
      sections: [
        {
          type: "hero",
          content: {
            kickerEn: "ABOUT LAKENAH", kickerFr: "À PROPOS",
            titleEn: "A US technology company with a global mindset.",
            titleFr: "Une entreprise technologique américaine, ouverte sur le monde.",
            bodyEn: "Lakenah LLC designs, builds and operates digital products, and helps businesses go digital. We run our own companies on our software — that is how we keep it simple, reliable and useful.",
            bodyFr: "Lakenah LLC conçoit, développe et exploite des produits numériques, et accompagne les entreprises vers le numérique. Nos propres activités tournent sur nos logiciels.",
            imageUrl: IMAGES.hero,
            primaryLabelEn: "Our services", primaryLabelFr: "Nos services", primaryHref: "/services",
            secondaryLabelEn: "Global presence", secondaryLabelFr: "Présence mondiale", secondaryHref: "/global-presence",
            ...heroBadges,
            elementStyles: heroReveal,
          },
        },
        {
          type: "rich_text",
          content: {
            kickerEn: "OUR MISSION", kickerFr: "NOTRE MISSION",
            titleEn: "Make world-class technology accessible to every business.",
            titleFr: "Rendre la technologie de pointe accessible à toutes les entreprises.",
            bodyEn: "Too many tools are complex, expensive or designed for a single market. Lakenah builds clear, multilingual and affordable platforms — for a startup in the United States, a trader in Dubai or a company in Africa.\n\nWe are an American company, registered and headquartered in Colorado, and we design every product to work across borders from day one.",
            bodyFr: "Trop d’outils sont complexes, chers ou pensés pour un seul marché. Lakenah crée des plateformes claires, multilingues et abordables — pour une startup aux États-Unis, un commerçant à Dubaï ou une entreprise en Afrique.\n\nNous sommes une entreprise américaine, enregistrée et basée au Colorado, et chaque produit est pensé pour fonctionner au-delà des frontières.",
            elementStyles: reveal(),
          },
        },
        {
          type: "feature_grid",
          content: {
            kickerEn: "OUR VALUES", kickerFr: "NOS VALEURS",
            titleEn: "What drives us.", titleFr: "Ce qui nous guide.",
            items: [
              { titleEn: "Simplicity", titleFr: "Simplicité", bodyEn: "Fewer screens, fewer clicks, more results.", bodyFr: "Moins d’écrans, moins de clics, plus de résultats." },
              { titleEn: "Security", titleFr: "Sécurité", bodyEn: "Data isolated per company, role-based access, encryption and audit trails.", bodyFr: "Données isolées, accès par rôle, chiffrement et historique." },
              { titleEn: "Global by design", titleFr: "Global dès la conception", bodyEn: "Multilingual, multi-currency products built for many markets.", bodyFr: "Des produits multilingues et multidevises pour plusieurs marchés." },
              { titleEn: "Real impact", titleFr: "Impact réel", bodyEn: "Technology that creates value and jobs where we operate.", bodyFr: "Une technologie qui crée de la valeur et des emplois là où nous sommes." },
            ],
            elementStyles: reveal(4),
          },
        },
        ctaBlock("Want to know more about Lakenah?", "Envie d’en savoir plus sur Lakenah ?"),
      ],
    },
    {
      slug: "global-presence", template: "company", menu: ["footer"],
      navEn: "Global", navFr: "International",
      titleEn: "Global presence — USA, China, Dubai, DR Congo", titleFr: "Présence mondiale — USA, Chine, Dubaï, RD Congo",
      descEn: "Lakenah is headquartered in the United States with presence in China, Dubai (UAE) and the DR Congo.",
      descFr: "Lakenah a son siège aux États-Unis et une présence en Chine, à Dubaï (EAU) et en RD Congo.",
      sections: [
        {
          type: "hero",
          content: {
            kickerEn: "GLOBAL PRESENCE", kickerFr: "PRÉSENCE MONDIALE",
            titleEn: "American company. Global reach.",
            titleFr: "Entreprise américaine. Portée mondiale.",
            bodyEn: "Lakenah LLC is headquartered in Aurora, Colorado, and works with partners and teams in China, Dubai and the DR Congo.",
            bodyFr: "Lakenah LLC a son siège à Aurora (Colorado) et travaille avec des partenaires et des équipes en Chine, à Dubaï et en RD Congo.",
            imageUrl: IMAGES.global,
            primaryLabelEn: "Contact our team", primaryLabelFr: "Contacter l’équipe", primaryHref: "/contact",
            secondaryLabelEn: "Our services", secondaryLabelFr: "Nos services", secondaryHref: "/services",
            ...heroBadges,
            elementStyles: heroReveal,
          },
        },
        {
          type: "feature_grid",
          content: {
            kickerEn: "WHERE WE WORK", kickerFr: "OÙ NOUS TRAVAILLONS",
            titleEn: "Four regions, one team.", titleFr: "Quatre régions, une équipe.",
            items: presenceCards,
            elementStyles: reveal(4),
          },
        },
        ctaBlock("Want to work with us in your region?", "Travailler avec nous dans votre région ?"),
      ],
    },
    {
      slug: "our-work", template: "company",
      navEn: "Our work", navFr: "Réalisations",
      titleEn: "Our work — products and projects built by Lakenah", titleFr: "Nos réalisations — produits et projets créés par Lakenah",
      descEn: "Platforms, apps, AI tools and websites designed, built and run by Lakenah.",
      descFr: "Plateformes, applications, outils IA et sites conçus, développés et exploités par Lakenah.",
      sections: [
        {
          type: "hero",
          content: {
            kickerEn: "OUR WORK", kickerFr: "NOS RÉALISATIONS",
            titleEn: "Built by Lakenah. Running in the real world.",
            titleFr: "Créé par Lakenah. En service dans le monde réel.",
            bodyEn: "Everything here was designed, built and is operated by our own team — the best proof of what we can build for you.",
            bodyFr: "Tout ce qui suit a été conçu, développé et est exploité par notre équipe — la meilleure preuve de ce que nous pouvons créer pour vous.",
            imageUrl: IMAGES.services,
            primaryLabelEn: "Start your project", primaryLabelFr: "Lancer votre projet", primaryHref: "/contact",
            secondaryLabelEn: "Our services", secondaryLabelFr: "Nos services", secondaryHref: "/services",
            ...heroBadges,
            elementStyles: heroReveal,
          },
        },
        {
          type: "feature_grid",
          content: {
            kickerEn: "CASE STUDIES", kickerFr: "ÉTUDES DE CAS",
            titleEn: "Products we designed, built and run.", titleFr: "Des produits que nous concevons, créons et exploitons.",
            items: [
              { titleEn: "LiteHubs — business platform", titleFr: "LiteHubs — plateforme de gestion", imageUrl: LOGOS.litehubs, tagEn: "SAAS", tagFr: "SAAS", bodyEn: "Multi-company cloud platform: HR, attendance, payroll, projects, website builder and owner portfolio, in English and French.", bodyFr: "Plateforme cloud multi-entreprises : RH, présences, paie, projets, créateur de site et portefeuille du propriétaire, en anglais et en français.", href: BRANDS.litehubs, linkEn: "Visit", linkFr: "Voir" },
              { titleEn: "Congo Omega — digitalized operations", titleFr: "Congo Omega — opérations numérisées", imageUrl: LOGOS.congoomega, tagEn: "DIGITAL TRANSFORMATION", tagFr: "TRANSFORMATION", bodyEn: "A company in the DR Congo run end-to-end on LiteHubs: teams, daily work, reporting, website and customer area.", bodyFr: "Une entreprise en RD Congo gérée de bout en bout sur LiteHubs : équipes, travail quotidien, rapports, site et espace client.", href: BRANDS.congoomega, linkEn: "Visit", linkFr: "Voir" },
              { titleEn: "LiteEvent — web & mobile apps", titleFr: "LiteEvent — applications web et mobile", imageUrl: LOGOS.liteevent, tagEn: "APPS", tagFr: "APPS", bodyEn: "Event platform with a mobile app: invitations, RSVPs, seating plans, ticketing and QR check-in.", bodyFr: "Plateforme événementielle avec application mobile : invitations, confirmations, plan de table, billetterie et entrée QR.", href: BRANDS.liteevent, linkEn: "Visit", linkFr: "Voir" },
              { titleEn: "GoBrendy — AI video studio", titleFr: "GoBrendy — studio vidéo IA", imageUrl: LOGOS.gobrendy, tagEn: "AI", tagFr: "IA", bodyEn: "AI video ads with voice-over, viral video analysis and a hook lab for social media marketing.", bodyFr: "Pubs vidéo IA avec voix off, analyse des vidéos virales et laboratoire d’accroches pour les réseaux sociaux.", href: BRANDS.gobrendy, linkEn: "Visit", linkFr: "Voir" },
            ],
            elementStyles: reveal(4),
          },
        },
        {
          type: "image_callout",
          content: {
            kickerEn: "3D & INTERACTIVE", kickerFr: "3D ET INTERACTIF",
            titleEn: "This website, in 3D.", titleFr: "Ce site, en 3D.",
            bodyEn: "Our own 3D globe experience, built with WebGL: the kind of interactive page we create for product launches and brands.",
            bodyFr: "Notre propre expérience de globe 3D, construite en WebGL : le type de page interactive que nous créons pour les lancements et les marques.",
            imageUrl: IMAGES.global,
            buttonLabelEn: "Open the experience", buttonLabelFr: "Ouvrir l’expérience", buttonHref: "/experience",
            elementStyles: reveal(),
          },
        },
        ctaBlock("Your project could be next.", "Votre projet pourrait être le prochain."),
      ],
    },
    {
      slug: "experience", template: "company",
      navEn: "Experience", navFr: "Expérience",
      titleEn: "Lakenah in 3D — fly around our digital world", titleFr: "Lakenah en 3D — survolez notre monde numérique",
      descEn: "An interactive 3D globe: Lakenah’s headquarters in the USA, our presence in China, Dubai and DR Congo, and our four platforms in orbit.",
      descFr: "Un globe 3D interactif : le siège de Lakenah aux États-Unis, notre présence en Chine, à Dubaï et en RD Congo, et nos quatre plateformes en orbite.",
      sections: [
        {
          type: "hero",
          content: {
            kickerEn: "LAKENAH EXPERIENCE · 3D", kickerFr: "EXPÉRIENCE LAKENAH · 3D",
            titleEn: "Fly around the Lakenah digital world.",
            titleFr: "Survolez le monde numérique de Lakenah.",
            bodyEn: "A live 3D globe built with WebGL: data flows from our US headquarters to China, Dubai and the DR Congo, with our four platforms in orbit. Launch the full experience and scroll to travel.",
            bodyFr: "Un globe 3D en direct, construit en WebGL : les données partent de notre siège américain vers la Chine, Dubaï et la RD Congo, avec nos quatre plateformes en orbite. Lancez l’expérience complète et faites défiler pour voyager.",
            imageUrl: IMAGES.global,
            embedUrl: "/website/lakenah/3d.html?embed=1",
            primaryLabelEn: "Launch the full 3D experience", primaryLabelFr: "Lancer l’expérience 3D complète", primaryHref: "/website/lakenah/3d.html",
            secondaryLabelEn: "Build yours with us", secondaryLabelFr: "Créons la vôtre", secondaryHref: "/contact",
            badge1En: "", badge1Fr: "",
            badge2En: "three.js · WebGL · GSAP", badge2Fr: "three.js · WebGL · GSAP",
            badge3En: "Works on phone and desktop", badge3Fr: "Sur téléphone et ordinateur",
            elementStyles: heroReveal,
          },
        },
        {
          type: "feature_grid",
          content: {
            kickerEn: "WHAT YOU ARE SEEING", kickerFr: "CE QUE VOUS VOYEZ",
            titleEn: "Our company, as a living map.", titleFr: "Notre entreprise, en carte vivante.",
            items: [
              { titleEn: "Four regions", titleFr: "Quatre régions", tagEn: "GLOBE", tagFr: "GLOBE", bodyEn: "Aurora, Colorado (HQ), China, Dubai and Kinshasa light up where Lakenah works.", bodyFr: "Aurora (Colorado, siège), la Chine, Dubaï et Kinshasa s’allument là où Lakenah travaille." },
              { titleEn: "Live data flows", titleFr: "Flux de données", tagEn: "ARCS", tagFr: "ARCS", bodyEn: "Glowing arcs carry data from our US headquarters to every region, in real time.", bodyFr: "Des arcs lumineux transportent les données de notre siège américain vers chaque région." },
              { titleEn: "Platforms in orbit", titleFr: "Plateformes en orbite", tagEn: "SATELLITES", tagFr: "SATELLITES", bodyEn: "LiteHubs, LiteEvent, GoBrendy and Congo Omega circle the planet like satellites.", bodyFr: "LiteHubs, LiteEvent, GoBrendy et Congo Omega tournent autour de la planète comme des satellites." },
            ],
            elementStyles: reveal(3),
          },
        },
        {
          type: "feature_grid",
          content: {
            kickerEn: "FOR YOUR BRAND", kickerFr: "POUR VOTRE MARQUE",
            titleEn: "Interactive 3D for your business.", titleFr: "De la 3D interactive pour votre entreprise.",
            bodyEn: "We create the same kind of experience for your products and launches: 3D product viewers, animated landing pages and scroll stories that make visitors stop and stay.",
            bodyFr: "Nous créons le même type d’expérience pour vos produits et lancements : produits en 3D, pages animées et histoires au défilement qui retiennent les visiteurs.",
            items: [
              { titleEn: "3D product viewer", titleFr: "Produit en 3D", bodyEn: "Your product rotating in the browser, from every angle.", bodyFr: "Votre produit qui tourne dans le navigateur, sous tous les angles." },
              { titleEn: "Animated landing pages", titleFr: "Pages animées", bodyEn: "Launch pages with motion that tells your story.", bodyFr: "Des pages de lancement animées qui racontent votre histoire." },
              { titleEn: "Scroll experiences", titleFr: "Expériences au défilement", bodyEn: "The camera moves as visitors scroll — memorable and shareable.", bodyFr: "La caméra bouge au défilement — mémorable et partageable." },
            ],
            elementStyles: reveal(3),
          },
        },
        ctaBlock("Want a 3D experience for your brand?", "Une expérience 3D pour votre marque ?"),
      ],
    },
    {
      slug: "partners", template: "company", menu: ["footer"],
      navEn: "Partners & investors", navFr: "Partenaires et investisseurs",
      titleEn: "Partners & investors — grow with Lakenah", titleFr: "Partenaires et investisseurs — grandir avec Lakenah",
      descEn: "Reseller, technology, distribution and investment partnerships with Lakenah in the USA, China, Dubai and Africa.",
      descFr: "Partenariats de revente, technologie, distribution et investissement avec Lakenah aux États-Unis, en Chine, à Dubaï et en Afrique.",
      sections: [
        {
          type: "hero",
          content: {
            kickerEn: "PARTNERS & INVESTORS", kickerFr: "PARTENAIRES ET INVESTISSEURS",
            titleEn: "Grow with a US digital company on three continents.",
            titleFr: "Grandissez avec une entreprise numérique américaine présente sur trois continents.",
            bodyEn: "We work with resellers, technology partners, distributors and investors who want to bring digital tools to more businesses.",
            bodyFr: "Nous travaillons avec des revendeurs, des partenaires technologiques, des distributeurs et des investisseurs qui veulent apporter le numérique à plus d’entreprises.",
            imageUrl: IMAGES.global,
            primaryLabelEn: "Become a partner", primaryLabelFr: "Devenir partenaire", primaryHref: "/contact",
            secondaryLabelEn: "Our platforms", secondaryLabelFr: "Nos plateformes", secondaryHref: "/platforms",
            ...heroBadges,
            elementStyles: heroReveal,
          },
        },
        {
          type: "feature_grid",
          content: {
            kickerEn: "WAYS TO PARTNER", kickerFr: "FAÇONS DE COLLABORER",
            titleEn: "Find the partnership that fits.", titleFr: "Trouvez le partenariat qui vous convient.",
            items: [
              { titleEn: "Resellers & agencies", titleFr: "Revendeurs et agences", bodyEn: "Offer LiteHubs, LiteEvent and GoBrendy to your clients.", bodyFr: "Proposez LiteHubs, LiteEvent et GoBrendy à vos clients." },
              { titleEn: "Technology partners", titleFr: "Partenaires technologiques", bodyEn: "Integrations, hardware and services that complete our platforms.", bodyFr: "Intégrations, matériel et services qui complètent nos plateformes." },
              { titleEn: "Regional distribution", titleFr: "Distribution régionale", bodyEn: "Bring our products to businesses in Africa, the Middle East and Asia.", bodyFr: "Apportez nos produits aux entreprises d’Afrique, du Moyen-Orient et d’Asie." },
              { titleEn: "Investors", titleFr: "Investisseurs", bodyEn: "Support the growth of a multi-product digital company.", bodyFr: "Soutenez la croissance d’une entreprise numérique multi-produits." },
            ],
            elementStyles: reveal(4),
          },
        },
        {
          type: "rich_text",
          content: {
            kickerEn: "WHY LAKENAH", kickerFr: "POURQUOI LAKENAH",
            titleEn: "Products that already run real businesses.",
            titleFr: "Des produits qui font déjà tourner de vraies entreprises.",
            bodyEn: "Our platforms are in production today, used by our own companies and customers. A US company with presence in China, Dubai and the DR Congo gives partners a bridge between markets.",
            bodyFr: "Nos plateformes sont en production aujourd’hui, utilisées par nos propres entreprises et nos clients. Une société américaine présente en Chine, à Dubaï et en RD Congo offre aux partenaires un pont entre les marchés.",
            elementStyles: reveal(),
          },
        },
        ctaBlock("Let’s talk partnership.", "Parlons partenariat."),
      ],
    },
    {
      slug: "careers", template: "careers", menu: ["footer"],
      navEn: "Careers", navFr: "Carrières",
      titleEn: "Careers at Lakenah", titleFr: "Carrières chez Lakenah",
      descEn: "Join Lakenah: product, engineering, marketing and operations roles in the USA and the DR Congo.",
      descFr: "Rejoignez Lakenah : postes en produit, ingénierie, marketing et opérations aux États-Unis et en RD Congo.",
      sections: [
        {
          type: "hero",
          content: {
            kickerEn: "CAREERS", kickerFr: "CARRIÈRES",
            titleEn: "Build the digital future with us.",
            titleFr: "Construisez l’avenir numérique avec nous.",
            bodyEn: "We are a small team building products used on several continents. Join us in the USA or the DR Congo.",
            bodyFr: "Nous sommes une petite équipe qui crée des produits utilisés sur plusieurs continents. Rejoignez-nous aux États-Unis ou en RD Congo.",
            imageUrl: IMAGES.hero,
            primaryLabelEn: "See open roles", primaryLabelFr: "Voir les postes", primaryHref: "#careers",
            secondaryLabelEn: "About Lakenah", secondaryLabelFr: "À propos de Lakenah", secondaryHref: "/about",
            ...heroBadges,
            elementStyles: heroReveal,
          },
        },
        {
          type: "feature_grid",
          content: {
            kickerEn: "WHY JOIN", kickerFr: "POURQUOI NOUS REJOINDRE",
            titleEn: "Real products. Real impact.", titleFr: "De vrais produits. Un vrai impact.",
            items: [
              { titleEn: "Ship what matters", titleFr: "Livrer ce qui compte", bodyEn: "Your work goes live on platforms used by real businesses.", bodyFr: "Votre travail part en production sur des plateformes utilisées par de vraies entreprises." },
              { titleEn: "Global team", titleFr: "Équipe internationale", bodyEn: "Work across the USA, Africa, the Middle East and Asia.", bodyFr: "Travaillez entre les États-Unis, l’Afrique, le Moyen-Orient et l’Asie." },
              { titleEn: "Learn fast", titleFr: "Apprendre vite", bodyEn: "Cloud, AI, mobile and marketing — all in one company.", bodyFr: "Cloud, IA, mobile et marketing — dans une seule entreprise." },
            ],
            elementStyles: reveal(3),
          },
        },
        {
          type: "careers",
          content: {
            anchor: "careers",
            titleEn: "Open roles", titleFr: "Postes ouverts",
            bodyEn: "Our current openings are published here. Don’t see your role? Write to us anyway.",
            bodyFr: "Nos offres en cours sont publiées ici. Votre poste n’y est pas ? Écrivez-nous quand même.",
            buttonLabelEn: "View roles", buttonLabelFr: "Voir les postes",
            elementStyles: reveal(),
          },
        },
      ],
    },
    ...SERVICE_PAGES.map(servicePage),
    ...PRODUCT_PAGES.map(productPage),
    {
      slug: "contact", template: "contact",
      navEn: "Contact", navFr: "Contact",
      titleEn: "Contact Lakenah", titleFr: "Contacter Lakenah",
      descEn: "Talk to Lakenah LLC about a digital project, a platform, a partnership or press.",
      descFr: "Parlez à Lakenah LLC d’un projet numérique, d’une plateforme, d’un partenariat ou de presse.",
      sections: [
        {
          type: "hero",
          content: {
            kickerEn: "CONTACT LAKENAH", kickerFr: "CONTACTER LAKENAH",
            titleEn: "Let’s build something great together.",
            titleFr: "Construisons quelque chose de grand ensemble.",
            bodyEn: "Tell us about your project. A Lakenah specialist replies within one business day.",
            bodyFr: "Parlez-nous de votre projet. Un spécialiste Lakenah vous répond sous un jour ouvré.",
            imageUrl: IMAGES.global,
            primaryLabelEn: "Send a message", primaryLabelFr: "Envoyer un message", primaryHref: "#contact",
            secondaryLabelEn: "Our services", secondaryLabelFr: "Nos services", secondaryHref: "/services",
            badge1En: "", badge1Fr: "",
            badge2En: "Reply within 1 business day", badge2Fr: "Réponse sous 1 jour ouvré",
            badge3En: "Mon–Fri · 9am–6pm MT", badge3Fr: "Lun–Ven · 9h–18h (heure des Rocheuses)",
            elementStyles: heroReveal,
          },
        },
        {
          type: "feature_grid",
          content: {
            kickerEn: "HOW CAN WE HELP?", kickerFr: "COMMENT POUVONS-NOUS AIDER ?",
            titleEn: "Choose the right team.", titleFr: "Choisissez la bonne équipe.",
            items: [
              { titleEn: "New digital project", titleFr: "Nouveau projet numérique", tagEn: "SALES", tagFr: "VENTES", bodyEn: "Website, app, software rollout or marketing campaign — get a free consultation and a quote.", bodyFr: "Site, application, logiciel ou campagne marketing : consultation gratuite et devis.", href: "#contact", linkEn: "Write to us", linkFr: "Nous écrire" },
              { titleEn: "Our platforms", titleFr: "Nos plateformes", tagEn: "SUPPORT", tagFr: "SUPPORT", bodyEn: "Questions about LiteHubs, LiteEvent or GoBrendy: plans, onboarding or help.", bodyFr: "Questions sur LiteHubs, LiteEvent ou GoBrendy : offres, démarrage ou aide.", href: "/platforms", linkEn: "See platforms", linkFr: "Voir les plateformes" },
              { titleEn: "Partners & investors", titleFr: "Partenaires et investisseurs", tagEn: "PARTNERSHIPS", tagFr: "PARTENARIATS", bodyEn: "Distribution, integration, reseller programs and investment in the US, China, Dubai and Africa.", bodyFr: "Distribution, intégration, revente et investissement aux États-Unis, en Chine, à Dubaï et en Afrique.", href: "#contact", linkEn: "Start a conversation", linkFr: "Démarrer l’échange" },
            ],
            elementStyles: reveal(3),
          },
        },
        {
          type: "contact",
          content: {
            kickerEn: "SEND US A MESSAGE", kickerFr: "ENVOYEZ-NOUS UN MESSAGE",
            titleEn: "Tell us about your project", titleFr: "Parlez-nous de votre projet",
            bodyEn: "Lakenah LLC — headquarters: 17200 E Iliff Ave, Ste A12 PMB 1011, Aurora, CO 80013, USA. Presence in China, Dubai (UAE) and the DR Congo.",
            bodyFr: "Lakenah LLC — siège : 17200 E Iliff Ave, Ste A12 PMB 1011, Aurora, CO 80013, USA. Présence en Chine, à Dubaï (EAU) et en RD Congo.",
            sideTextEn: "Business hours: Monday–Friday, 9am–6pm Mountain Time.",
            sideTextFr: "Horaires : lundi–vendredi, 9h–18h (heure des Rocheuses).",
            hiddenElements: ["primaryButton"],
            elementStyles: reveal(),
          },
        },
        {
          type: "faq",
          content: {
            kickerEn: "BEFORE YOU WRITE", kickerFr: "AVANT D’ÉCRIRE",
            titleEn: "Quick answers", titleFr: "Réponses rapides",
            items: [
              { questionEn: "How fast do you reply?", questionFr: "En combien de temps répondez-vous ?", answerEn: "Within one business day, Monday to Friday.", answerFr: "Sous un jour ouvré, du lundi au vendredi." },
              { questionEn: "Is the first consultation free?", questionFr: "La première consultation est-elle gratuite ?", answerEn: "Yes. We review your needs and send a clear proposal at no cost.", answerFr: "Oui. Nous étudions vos besoins et envoyons une proposition claire, sans frais." },
              { questionEn: "Do you work outside the United States?", questionFr: "Travaillez-vous hors des États-Unis ?", answerEn: "Yes — with partners in China, from our Dubai hub and with our teams in the DR Congo.", answerFr: "Oui : avec nos partenaires en Chine, depuis Dubaï et avec nos équipes en RD Congo." },
            ],
            elementStyles: reveal(),
          },
        },
      ],
    },
    {
      // Privacy page: the builder's own legal blocks are kept as they are.
      slug: "privacy", template: "legal", menu: ["footer"],
      navEn: "Privacy", navFr: "Confidentialité",
      titleEn: "Privacy policy", titleFr: "Politique de confidentialité",
      descEn: "How Lakenah LLC protects your data.", descFr: "Comment Lakenah LLC protège vos données.",
    },
  ];
}

function brandSection(
  anchor: string, logo: string, kickerEn: string, kickerFr: string,
  titleEn: string, titleFr: string, bodyEn: string, bodyFr: string,
  features: Array<[string, string, string, string]>,
  href: string, linkEn: string, linkFr: string,
): Section {
  return {
    type: "feature_grid",
    content: {
      anchor, kickerEn, kickerFr, titleEn, titleFr, bodyEn, bodyFr,
      elementStyles: reveal(features.length + 1),
      items: [
        ...features.map(([tEn, tFr, bEn, bFr]) => ({ titleEn: tEn, titleFr: tFr, bodyEn: bEn, bodyFr: bFr, tagEn: "", tagFr: "" })),
        PRODUCT_PAGES.some((product) => product.slug === anchor)
          ? { titleEn: linkEn, titleFr: linkFr, bodyEn: href.replace("https://", ""), bodyFr: href.replace("https://", ""), href: `/${anchor}`, linkEn: "Learn more", linkFr: "En savoir plus", imageUrl: logo, tagEn: "", tagFr: "" }
          : { titleEn: linkEn, titleFr: linkFr, bodyEn: href.replace("https://", ""), bodyFr: href.replace("https://", ""), href, linkEn, linkFr, imageUrl: logo, tagEn: "", tagFr: "" },
      ],
    },
  };
}

/** Site design: the "Digital" template (theme, header, footer, block designs). */
const LAKENAH_DESIGN = {
  version: 1,
  theme: "digital",
  template: "numerique",
  colors: "theme",
  zonesFromTheme: true,
  subtitle: { en: "Digital company · USA", fr: "Entreprise numérique · USA" },
  blockVariants: {
    hero: "hero-split",
    rich_text: "text-split",
    feature_grid: "cards-default",
    metrics: "metrics-inline",
    image_callout: "callout-right",
    gallery: "gallery-grid",
    faq: "faq-split",
    cta: "cta-accent",
  },
};

/* ------------------------------------------------------------------ runner */

/** Block widths: bands of figures and calls to action span the screen, texts
 * and questions sit in a narrower card, images alternate. */
function withLayout(content: Record<string, unknown>, type: string, sameTypeBefore: number): Record<string, unknown> {
  if (content.layout) return content;
  const layout =
    type === "metrics" || type === "cta" ? "full"
    : type === "faq" || type === "rich_text" || type === "contact" ? "narrow"
    : type === "image_callout" ? (sameTypeBefore % 2 === 0 ? "full" : "narrow")
    : type === "feature_grid" && Array.isArray(content.items) && content.items.length <= 3 ? "narrow"
    : undefined;
  return layout ? { ...content, layout } : content;
}

/** Cards without a tag show none (the renderer would otherwise print "IMPACT"). */
function withoutDefaultTags(section: Section): Record<string, unknown> {
  if (section.type !== "feature_grid" || !Array.isArray(section.content.items)) return section.content;
  return {
    ...section.content,
    items: (section.content.items as Array<Record<string, unknown>>).map((item) => ({ tagEn: "", tagFr: "", ...item })),
  };
}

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
  // Lakenah is a US company: English first, French second.
  const locale = readFlag("locale") === "fr" ? "fr" : "en";
  if (!ownerEmail) {
    console.error("Usage: npx tsx scripts/seed-lakenah-website.ts --owner-email <owner email> [--slug lakenah] [--domain lakenah.com] [--email contact@lakenah.com] [--phone ...] [--locale fr|en] [--publish]");
    process.exit(1);
  }
  const context = await ownerContext(slug, ownerEmail);
  const before = await getWebsiteBuilder(context);
  const current = before.website as { logoUrl?: string | null; contactPhone?: string | null } | null;

  // 1. Site settings (also creates the website and the builder's starter pages the first time).
  await saveWebsiteSettings(context, websiteSettingsInputSchema.parse({
    displayName: "Lakenah",
    tagline: locale === "fr"
      ? "Entreprise numérique américaine — USA · Chine · Dubaï · RD Congo."
      : "US digital company — USA · China · Dubai · DR Congo.",
    defaultLocale: locale,
    themePreset: "cobalt",
    primaryColor: "#4F46E5",
    accentColor: "#06B6D4",
    // The logo uploaded in the builder is kept.
    logoUrl: current?.logoUrl ?? null,
    contactEmail,
    contactPhone: contactPhone ?? current?.contactPhone ?? null,
    addressText: "17200 E Iliff Ave, Ste A12 PMB 1011, Aurora, CO 80013, United States",
    footerText: "© Lakenah LLC · Aurora, Colorado, USA — LiteHubs · LiteEvent · GoBrendy · Congo Omega",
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
      ...(def.menu ? { settings: def.menu.length ? { menuZones: def.menu } : { hideFromMenu: true } } : {}),
      isHome: Boolean(def.isHome),
    });
    const existing = builder.pages.find((p) => p.slug === def.slug);
    const page = existing ? await updateWebsitePage(context, existing.id, input) : await createWebsitePage(context, input);
    if (def.sections) {
      await replaceWebsiteSections(context, page.id, websiteSectionsInputSchema.parse({
        sections: def.sections.map((s) => ({ type: s.type, isVisible: true, content: withLayout(withoutDefaultTags(s), s.type, def.sections!.slice(0, def.sections!.indexOf(s)).filter((x) => x.type === s.type).length) })),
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

  // 4. Design: the "Digital" template (dark header, footer, block designs).
  await saveWebsiteDesignDraft(context, LAKENAH_DESIGN);
  if (hasFlag("publish")) await publishWebsiteDesign(context);
  console.log(`  ✓ design "Digital" ${hasFlag("publish") ? "published" : "saved as draft"}`);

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
