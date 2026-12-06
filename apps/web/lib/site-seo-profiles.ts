/**
 * Search profiles of customer websites served on their own domain.
 *
 * Each verified custom domain is a separate public site: its titles, sitemap,
 * robots.txt, structured data, analytics and verification tags come only from
 * its own profile (or, without one, from its own published website). Nothing
 * here is ever applied to LiteHubs itself or to another tenant's domain.
 *
 * Tracking and verification identifiers are read from the environment at
 * request time, so they can be set or rotated on Railway without a code change.
 */

export type SiteLanguage = "en" | "fr";

export type SiteSeoService = {
  slug: string;
  name: [string, string];
  description: [string, string];
};

export type SiteSeoProduct = {
  slug: string;
  name: string;
  url: string;
  category: string;
  description: [string, string];
};

export type SiteSeoProfile = {
  host: string;
  brand: string;
  legalName: string;
  defaultLanguage: SiteLanguage;
  /** Home page: exact title and description, per language [en, fr]. */
  homeTitle: [string, string];
  homeDescription: [string, string];
  keywords: string[];
  /** Official profiles and products of the brand (schema.org sameAs). */
  sameAs: string[];
  areaServed: string[];
  address?: {
    streetAddress: string;
    addressLocality: string;
    addressRegion: string;
    postalCode: string;
    addressCountry: string;
  };
  email?: string;
  services: SiteSeoService[];
  products: SiteSeoProduct[];
  /** Page slug of the services overview and of the platforms overview. */
  servicesPage?: string;
  productsPage?: string;
  /** Old addresses (previous website) → current page, answered with 301. */
  legacyRedirects: Record<string, string>;
  legacyPrefixRedirects: Array<[string, string]>;
  /** Home page served as a hand-built page of /website/ (English home only;
   * ?lang=fr keeps the builder's French home). */
  homeFile?: string;
  /** Environment variable names (values are never stored in code). */
  env: { google: string; bing: string; ga4: string };
};

const LAKENAH: SiteSeoProfile = {
  host: "lakenah.com",
  brand: "Lakenah",
  legalName: "Lakenah LLC",
  defaultLanguage: "en",
  homeTitle: ["Lakenah | Software, AI & Digital Solutions", "Lakenah | Logiciels, IA et solutions numériques"],
  homeDescription: [
    "Transform your business with Lakenah. Explore software development, websites, AI marketing, cloud solutions and innovative digital platforms.",
    "Transformez votre entreprise avec Lakenah : développement logiciel, sites web, marketing IA, solutions cloud et plateformes numériques innovantes.",
  ],
  keywords: [
    "Lakenah",
    "digital transformation",
    "software development",
    "website development",
    "mobile app development",
    "AI marketing",
    "cloud solutions",
    "business software",
    "event technology",
    "LiteHubs",
    "LiteEvent",
    "GoBrendy",
  ],
  sameAs: ["https://litehubs.com", "https://liteevent.com", "https://gobrendy.com", "https://congoomega.com"],
  areaServed: ["United States", "China", "United Arab Emirates", "Democratic Republic of the Congo"],
  address: {
    streetAddress: "17200 E Iliff Ave, Ste A12 PMB 1011",
    addressLocality: "Aurora",
    addressRegion: "CO",
    postalCode: "80013",
    addressCountry: "US",
  },
  email: "admin@lakenah.com",
  servicesPage: "services",
  productsPage: "platforms",
  homeFile: "/website/lakenah/3d.html",
  services: [
    {
      slug: "digital-transformation",
      name: ["Digital transformation", "Transformation numérique"],
      description: [
        "Process audit, cloud migration, data and team tooling to move a business to digital.",
        "Audit des processus, migration cloud, données et outils d’équipe pour passer une entreprise au numérique.",
      ],
    },
    {
      slug: "websites-mobile-apps",
      name: ["Websites and mobile apps", "Sites web et applications mobiles"],
      description: [
        "Fast bilingual websites, online booking and custom web and mobile applications.",
        "Sites rapides et bilingues, réservation en ligne, applications web et mobiles sur mesure.",
      ],
    },
    {
      slug: "ai-marketing",
      name: ["AI marketing", "Marketing IA"],
      description: [
        "Social media, SEO and AI-generated video advertising that brings measurable leads.",
        "Réseaux sociaux, SEO et publicité vidéo générée par IA qui apporte des prospects mesurables.",
      ],
    },
    {
      slug: "business-software",
      name: ["Business software implementation", "Déploiement de logiciels de gestion"],
      description: [
        "Setup and training on LiteHubs for HR, attendance, payroll and projects.",
        "Installation et formation sur LiteHubs pour les RH, les présences, la paie et les projets.",
      ],
    },
    {
      slug: "event-technology",
      name: ["Event technology", "Technologie événementielle"],
      description: [
        "Digital invitations, ticketing and QR check-in with LiteEvent.",
        "Invitations numériques, billetterie et entrée par QR code avec LiteEvent.",
      ],
    },
    {
      slug: "cloud-security",
      name: ["Cloud and security", "Cloud et sécurité"],
      description: [
        "Domains, business e-mail, hosting, backups and access control, managed for you.",
        "Domaines, e-mails professionnels, hébergement, sauvegardes et contrôle des accès, gérés pour vous.",
      ],
    },
  ],
  products: [
    {
      slug: "litehubs",
      name: "LiteHubs",
      url: "https://litehubs.com",
      category: "BusinessApplication",
      description: [
        "Cloud business platform: HR, attendance, payroll, projects, hiring and website builder.",
        "Plateforme cloud de gestion : RH, présences, paie, projets, recrutement et créateur de site.",
      ],
    },
    {
      slug: "liteevent",
      name: "LiteEvent",
      url: "https://liteevent.com",
      category: "BusinessApplication",
      description: [
        "Event platform and mobile app: invitations, RSVPs, seating plans, ticketing and QR check-in.",
        "Plateforme et application d’événements : invitations, confirmations, plan de table, billetterie et entrée QR.",
      ],
    },
    {
      slug: "gobrendy",
      name: "GoBrendy",
      url: "https://gobrendy.com",
      category: "MultimediaApplication",
      description: [
        "AI marketing studio: video ads with voice-over, viral video analysis and hooks.",
        "Studio marketing IA : pubs vidéo avec voix off, analyse de vidéos virales et accroches.",
      ],
    },
  ],
  // Previous French addresses of this site, and the usual WordPress paths.
  legacyRedirects: {
    "/notre-entreprise": "/about",
    "/a-propos": "/about",
    "/about-us": "/about",
    "/qui-sommes-nous": "/about",
    "/activites": "/platforms",
    "/products": "/platforms",
    "/produits": "/platforms",
    "/solutions": "/platforms",
    "/realisations": "/our-work",
    "/portfolio": "/our-work",
    "/projects": "/our-work",
    "/projets": "/our-work",
    "/partenaires": "/partners",
    "/carrieres": "/careers",
    "/jobs": "/careers",
    "/emplois": "/careers",
    "/presence": "/global-presence",
    "/contact-us": "/contact",
    "/contactez-nous": "/contact",
    "/nous-contacter": "/contact",
    "/confidentialite": "/privacy",
    "/politique-de-confidentialite": "/privacy",
    "/privacy-policy": "/privacy",
    "/home": "/",
    "/accueil": "/",
    "/index.php": "/",
    "/blog": "/",
    "/feed": "/",
    "/sample-page": "/",
    "/shop": "/platforms",
    "/boutique": "/platforms",
  },
  legacyPrefixRedirects: [
    ["/category/", "/"],
    ["/tag/", "/"],
    ["/author/", "/about"],
    ["/blog/", "/"],
    ["/feed/", "/"],
    ["/comments/feed", "/"],
    ["/product/", "/platforms"],
    ["/product-category/", "/platforms"],
    ["/portfolio/", "/our-work"],
    ["/service/", "/services"],
    ["/services/", "/services"],
  ],
  env: {
    google: "LAKENAH_GOOGLE_SITE_VERIFICATION",
    bing: "LAKENAH_BING_SITE_VERIFICATION",
    ga4: "LAKENAH_GA4_ID",
  },
};

const PROFILES: Record<string, SiteSeoProfile> = { [LAKENAH.host]: LAKENAH };

function bareHost(host: string | null | undefined): string {
  return String(host ?? "")
    .split(",")[0]!
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/:\d+$/, "")
    .replace(/^www\./, "");
}

export function seoProfileForHost(host: string | null | undefined): SiteSeoProfile | null {
  return PROFILES[bareHost(host)] ?? null;
}

/** Verification and analytics identifiers of a profile, from the environment. */
export function seoIdentifiers(profile: SiteSeoProfile | null) {
  const read = (name: string | undefined) => {
    const value = name ? process.env[name]?.trim() : "";
    return value || null;
  };
  const ga4 = read(profile?.env.ga4);
  return {
    google: read(profile?.env.google),
    bing: read(profile?.env.bing),
    // Only a well-formed GA4 measurement id is ever written into a page.
    ga4: ga4 && /^G-[A-Z0-9]{4,20}$/.test(ga4) ? ga4 : null,
  };
}

/** Permanent destination of an old address of this site, if any. */
export function legacyRedirectFor(profile: SiteSeoProfile, pathname: string): string | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "").toLowerCase() : pathname;
  const exact = profile.legacyRedirects[path];
  if (exact) return exact;
  for (const [prefix, destination] of profile.legacyPrefixRedirects)
    if (path.startsWith(prefix)) return destination;
  return null;
}
