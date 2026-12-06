import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicWebsiteDomainPage } from "@/components/website/public-website-domain-page";
import { PublicWebsiteRenderer } from "@/components/website/public-website-renderer";
import { publicWebsiteRendererData } from "@/components/website/public-website-data";
import { PublicCustomerAccount } from "@/components/website/public-customer-account";
import {
  companyForPrivacy,
  isPrivacySlug,
  privacyPolicyContent,
} from "@/components/website/privacy-policy";
import {
  CONGO_OMEGA_PUBLIC_ICONS,
  INDEXABLE,
  isCongoOmegaHost,
  publicOriginForHost,
  publicWebsiteImage,
  publicWebsiteMetadata,
  publicWebsiteMetadataResult,
  publicWebsiteStructuredData,
  serializeJsonLd,
  type PublicWebsiteSeo,
} from "@/lib/seo";
import { seoIdentifiers, seoProfileForHost, type SiteLanguage, type SiteSeoProfile } from "@/lib/site-seo-profiles";
import { SiteAnalytics } from "@/components/website/site-analytics";

/**
 * The page for this address, or — for /confidentialite and its aliases when
 * the company has not published its own — the built-in privacy policy shown
 * inside the site's normal header and footer.
 */
async function pageResult(domain: string, slug: string | undefined) {
  const result = await publicWebsiteMetadataResult(domain, slug);
  if (!isPrivacySlug(slug) || result.detail?.page) return result;
  const home = await publicWebsiteMetadataResult(domain, undefined);
  if (!home.detail?.website) return result;
  const website = home.detail.website;
  const content = privacyPolicyContent(
    companyForPrivacy({
      host: domain,
      displayName: website.displayName,
      contactEmail: website.contactEmail,
      contactPhone: website.contactPhone,
      addressText: website.addressText,
    }),
  );
  const homePage = home.detail.page as (PublicWebsiteSeo["page"] & { settings?: Record<string, unknown> }) | undefined;
  const detail = {
    ...home.detail,
    page: {
      settings: homePage?.settings,
      slug: slug!,
      titleFr: content.title_fr,
      titleEn: content.title_en,
      descriptionFr: content.intro_fr,
      descriptionEn: content.intro_en,
      seoTitleFr: content.title_fr,
      seoDescriptionFr: content.intro_fr,
      isHome: false,
      sections: [{ id: "privacy-policy", type: "legal", content: content as unknown as Record<string, unknown> }],
    },
  } as unknown as PublicWebsiteSeo;
  return { detail, status: 200 };
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Language of the request: ?lang=fr|en, else the site's own language. */
function requestLanguage(
  detail: PublicWebsiteSeo | null,
  profile: SiteSeoProfile | null,
  query: Record<string, string | string[] | undefined>,
): SiteLanguage {
  const asked = typeof query.lang === "string" ? query.lang.toLowerCase() : "";
  if (asked === "en" || asked === "fr") return asked;
  return profile?.defaultLanguage ?? detail?.website?.defaultLocale ?? "fr";
}

function defaultLanguageOf(detail: PublicWebsiteSeo | null, profile: SiteSeoProfile | null): SiteLanguage {
  return profile?.defaultLanguage ?? detail?.website?.defaultLocale ?? "fr";
}

/** Both languages are written for this page: hreflang alternates are honest. */
function isBilingual(detail: PublicWebsiteSeo): boolean {
  return Boolean(detail.page?.titleEn?.trim() && detail.page?.titleFr?.trim());
}

function pageSeo(
  detail: NonNullable<Awaited<ReturnType<typeof publicWebsiteMetadata>>>,
  language: SiteLanguage = "fr",
  profile: SiteSeoProfile | null = null,
) {
  const en = language === "en";
  const page = detail.page;
  const isHome = Boolean(page?.isHome);
  if (isHome && profile)
    return { title: profile.homeTitle[en ? 0 : 1], description: profile.homeDescription[en ? 0 : 1], absolute: true };
  const title =
    (en ? page?.seoTitleEn || page?.titleEn : page?.seoTitleFr || page?.titleFr) ||
    page?.seoTitleFr ||
    page?.titleFr ||
    detail.website?.displayName ||
    "Site";
  const description =
    (en ? page?.seoDescriptionEn || page?.descriptionEn : page?.seoDescriptionFr || page?.descriptionFr) ||
    page?.seoDescriptionFr ||
    page?.descriptionFr ||
    detail.website?.tagline ||
    "";
  return { title, description, absolute: false };
}

/** Canonical address of a page in one language (the site language has no ?lang). */
function pageUrl(origin: string, slug: string | undefined, language: SiteLanguage, defaultLanguage: SiteLanguage) {
  const path = slug ? `/${encodeURIComponent(slug)}` : "";
  return `${origin}${path}${language === defaultLanguage ? "" : `?lang=${language}`}`;
}

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ domain: string; pageSlug?: string[] }>;
  searchParams: SearchParams;
}): Promise<Metadata> {
  const { domain, pageSlug } = await params;
  const query = await searchParams;
  const slug = pageSlug?.[0];
  const isCongoOmega = isCongoOmegaHost(domain);
  const profile = seoProfileForHost(domain);
  const ids = seoIdentifiers(profile);
  // A customer domain never carries LiteHubs' own verification tags or manifest.
  const ownTags: Metadata = {
    verification: {
      ...(ids.google ? { google: ids.google } : {}),
      ...(ids.bing ? { other: { "msvalidate.01": ids.bing } } : {}),
    },
  };
  if (slug === "account") {
    return {
      title: "Votre espace client",
      robots: { index: false, follow: false },
      ...ownTags,
      ...(isCongoOmega ? CONGO_OMEGA_PUBLIC_ICONS : {}),
    };
  }
  const detail = isPrivacySlug(slug)
    ? (await pageResult(domain, slug)).detail
    : await publicWebsiteMetadata(domain, slug);
  if (!detail?.page || !detail.website)
    return { title: "Site indisponible", robots: { index: false, follow: false }, ...ownTags };
  const language = requestLanguage(detail, profile, query);
  const defaultLanguage = defaultLanguageOf(detail, profile);
  const en = language === "en";
  const { title, description, absolute } = pageSeo(detail, language, profile);
  const origin = publicOriginForHost(domain);
  const canonical = pageUrl(origin, slug, language, defaultLanguage);
  const brand = profile?.brand ?? (isCongoOmega ? "Congo Omega" : detail.website.displayName ?? "Entreprise");
  const publicTitle = absolute || title.toLowerCase().includes(brand.toLowerCase()) ? title : `${title} | ${brand}`;
  // Social networks do not read SVG: a generated picture is used instead.
  const pageImage = publicWebsiteImage(detail, origin);
  const image =
    pageImage && !/\.svg(\?|$)/i.test(pageImage)
      ? pageImage
      : `${origin}/og-image${slug ? `?page=${encodeURIComponent(slug)}&lang=${language}` : `?lang=${language}`}`;
  const logo = detail.website.logoUrl && /^https:\/\//.test(detail.website.logoUrl) ? detail.website.logoUrl : null;
  const bilingual = isBilingual(detail);
  return {
    metadataBase: new URL(origin),
    title: profile || isCongoOmega ? { absolute: publicTitle } : title,
    description,
    keywords: profile?.keywords ?? (isCongoOmega ? [brand, "agriculture locale", "élevage", "production responsable"] : [brand]),
    authors: [{ name: brand }],
    creator: brand,
    publisher: brand,
    applicationName: brand,
    alternates: {
      canonical,
      ...(bilingual
        ? {
            languages: {
              en: pageUrl(origin, slug, "en", defaultLanguage),
              fr: pageUrl(origin, slug, "fr", defaultLanguage),
              "x-default": pageUrl(origin, slug, defaultLanguage, defaultLanguage),
            },
          }
        : {}),
    },
    robots: INDEXABLE,
    openGraph: {
      type: "website",
      locale: en ? "en_US" : "fr_FR",
      ...(bilingual ? { alternateLocale: [en ? "fr_FR" : "en_US"] } : {}),
      siteName: brand,
      url: canonical,
      title: publicTitle,
      description,
      images: [{ url: image, width: 1200, height: 630, alt: publicTitle }],
    },
    twitter: {
      card: "summary_large_image",
      title: publicTitle,
      description,
      images: [image],
    },
    ...ownTags,
    ...(isCongoOmega
      ? CONGO_OMEGA_PUBLIC_ICONS
      : {
          manifest: null,
          ...(logo ? { icons: { icon: [{ url: logo }], apple: [{ url: logo }], shortcut: [{ url: logo }] } } : {}),
        }),
  };
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ domain: string; pageSlug?: string[] }>;
  searchParams: SearchParams;
}) {
  const { domain, pageSlug } = await params;
  const query = await searchParams;
  if (pageSlug?.[0] === "account") {
    return <PublicCustomerAccount domain={domain} />;
  }
  const slug = pageSlug?.[0];
  const result = await pageResult(domain, slug);
  if (slug && result.status === 404) notFound();
  const detail = result.detail;
  if (!detail?.website || !detail.page) {
    return <PublicWebsiteDomainPage domain={domain} pageSlug={slug} />;
  }
  const profile = seoProfileForHost(domain);
  const language = requestLanguage(detail, profile, query);
  const origin = publicOriginForHost(domain);
  const canonical = pageUrl(origin, slug, language, defaultLanguageOf(detail, profile));
  const { title, description } = pageSeo(detail, language, profile);
  const structuredData = publicWebsiteStructuredData({
    detail,
    origin,
    canonical,
    title,
    description,
    language,
    profile,
  });
  const rendered = publicWebsiteRendererData(detail);
  const { ga4 } = seoIdentifiers(profile);
  return <>
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(structuredData) }}
    />
    {ga4 ? <SiteAnalytics measurementId={ga4} /> : null}
    <PublicWebsiteRenderer
      website={rendered.website}
      page={rendered.page}
      pathPrefix=""
      contactDomain={domain}
      initialLanguage={language}
    />
  </>;
}
