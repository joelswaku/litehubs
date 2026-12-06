import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import {
  isCustomerHost,
  isCongoOmegaHost,
  normalizePublicHost,
  publicCareerMetadata,
  publicOriginForHost,
  publicUrl,
  publicWebsiteMetadata,
} from "@/lib/seo";
import { MARKETING_CONTENT_UPDATED, MARKETING_PAGES } from "@/lib/marketing-pages";
import { seoProfileForHost } from "@/lib/site-seo-profiles";

/** A sitemap must describe the host that requested it. Customer domains share
 * this deployment with LiteHubs, but their published pages must never be
 * mixed into LiteHubs' index. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const requestHeaders = await headers();
  const host = normalizePublicHost(
    requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host"),
  );
  const profile = seoProfileForHost(host);
  if (isCustomerHost(host) && !isCongoOmegaHost(host)) {
    // Every published page of this domain's own site, in each language.
    const origin = publicOriginForHost(host);
    const website = await publicWebsiteMetadata(host);
    const defaultLanguage = profile?.defaultLanguage ?? website?.website?.defaultLocale ?? "fr";
    const other = defaultLanguage === "en" ? "fr" : "en";
    const priorityOf = (slug: string, isHome: boolean) =>
      isHome ? 1
      : slug === profile?.servicesPage || slug === profile?.productsPage || slug === "contact" ? 0.9
      : profile?.services.some((item) => item.slug === slug) || profile?.products.some((item) => item.slug === slug) ? 0.8
      : /^(privacy|confidentialite|terms)$/.test(slug) ? 0.3
      : 0.6;
    const entries: MetadataRoute.Sitemap = (website?.website?.pages ?? []).flatMap((page) => {
      if (!page.slug && !page.isHome) return [];
      const path = page.isHome ? "" : `/${encodeURIComponent(page.slug ?? "")}`;
      const url = `${origin}${path}`;
      return [{
        url,
        changeFrequency: page.isHome ? "weekly" as const : "monthly" as const,
        priority: priorityOf(page.slug ?? "", Boolean(page.isHome)),
        alternates: { languages: { [defaultLanguage]: url, [other]: `${url}?lang=${other}` } },
      }];
    });
    return entries;
  }
  if (isCongoOmegaHost(host)) {
    const origin = publicOriginForHost(host);
    const website = await publicWebsiteMetadata(host);
    const pages = website?.website?.pages ?? [];
    const entries: MetadataRoute.Sitemap = pages.flatMap((page) => {
      if (!page.slug && !page.isHome) return [];
      return [{
        url: `${origin}${page.isHome ? "" : `/${encodeURIComponent(page.slug ?? "")}`}`,
        lastModified: now,
        changeFrequency: page.isHome ? "weekly" : "monthly",
        priority: page.isHome ? 1 : 0.8,
      }];
    });
    // Recruitment is a public service attached to Congo Omega. Individual
    // active roles are also listed when the catalogue is available.
    const careersOrgSlug = website?.website?.organizationSlug;
    const careers = careersOrgSlug
      ? await publicCareerMetadata(careersOrgSlug)
      : null;
    if (careers?.jobs?.length) {
      entries.push({
        url: `${origin}/careers/${encodeURIComponent(careersOrgSlug!)}`,
        lastModified: now,
        changeFrequency: "daily",
        priority: 0.8,
      });
      for (const job of careers.jobs) {
        entries.push({
          url: `${origin}/careers/${encodeURIComponent(careersOrgSlug!)}/${encodeURIComponent(job.code)}`,
          lastModified: now,
          changeFrequency: "daily",
          priority: 0.7,
        });
      }
    }
    return entries;
  }

  // Only LiteHubs-owned public marketing pages are listed here. Customer
  // workspaces and private operational routes are intentionally excluded.
  // A fixed lastmod: stamping "now" on every request tells crawlers the
  // pages change constantly, which they learn to ignore.
  const updated = new Date(MARKETING_CONTENT_UPDATED);
  return [
    { url: publicUrl("/"), lastModified: updated, changeFrequency: "weekly", priority: 1 },
    ...MARKETING_PAGES.map((page) => ({
      url: publicUrl(`/logiciel/${page.slug}`),
      lastModified: updated,
      changeFrequency: "monthly" as const,
      priority: 0.9,
    })),
    { url: publicUrl("/contact"), lastModified: updated, changeFrequency: "monthly", priority: 0.6 },
  ];
}
