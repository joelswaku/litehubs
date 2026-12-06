# Lakenah — SEO (lakenah.com)

Lakenah's site is a LiteHubs website served on its own domain. Its SEO is
produced by the application, per domain, with no WordPress plugin.

## Where it lives

| Piece | File |
| --- | --- |
| Lakenah profile (titles, keywords, services, products, address, old URLs, env names) | `web/lib/site-seo-profiles.ts` |
| Page metadata (title, description, canonical, hreflang, Open Graph, Twitter, icons, verification) | `web/app/site-by-domain/[domain]/[[...pageSlug]]/page.tsx` |
| JSON-LD (Organization, WebSite, WebPage, BreadcrumbList, Service, SoftwareApplication, FAQPage) | `web/lib/seo.ts` → `publicWebsiteStructuredData` |
| sitemap.xml (per domain, with en/fr alternates) | `web/app/sitemap.ts` |
| robots.txt (per domain) | `web/app/robots.ts` |
| Social image 1200×630 | `web/app/site-by-domain/[domain]/og-image/route.tsx` |
| GA4 | `web/components/website/site-analytics.tsx` |
| 301 redirects (www → apex, old WordPress and French URLs) | `web/proxy.ts` + profile `legacyRedirects` |

## Railway variables (service `litehubs-web`)

| Variable | Value |
| --- | --- |
| `LAKENAH_GA4_ID` | GA4 measurement id, `G-XXXXXXX` |
| `LAKENAH_GOOGLE_SITE_VERIFICATION` | content of Google's `google-site-verification` meta tag (optional if verified by DNS) |
| `LAKENAH_BING_SITE_VERIFICATION` | content of Bing's `msvalidate.01` meta tag (optional) |

Unset = the tag is simply not written. These never appear on LiteHubs or any other domain.

## Languages

English is the site language (`https://lakenah.com/<page>`); French is
`https://lakenah.com/<page>?lang=fr`. Each page declares `hreflang` en, fr and
x-default, and the sitemap lists both.

## Pages

Home, services, 6 service pages (`/digital-transformation`, `/websites-mobile-apps`,
`/ai-marketing`, `/business-software`, `/event-technology`, `/cloud-security`),
platforms, 3 product pages (`/litehubs`, `/liteevent`, `/gobrendy`), our-work,
experience, about, global-presence, partners, careers, contact, privacy.
Service and product pages are linked from the Services and Platforms pages
(not in the header menu).

## Old addresses

French slugs of the first version (`/notre-entreprise`, `/activites`, …) and
the usual WordPress paths (`/about-us`, `/contact-us`, `/blog/…`, `/category/…`,
`/?p=123`, `/wp-admin`…) answer with a permanent redirect to the closest page.
Add any other old URL found in Search Console to `legacyRedirects`.
