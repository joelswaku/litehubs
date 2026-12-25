import { NextResponse, type NextRequest } from "next/server";
import { jwtVerify } from "jose";
import { ACCESS_COOKIE, PUBLIC_PATHS } from "@/lib/constants";
import { legacyRedirectFor, seoProfileForHost } from "@/lib/site-seo-profiles";

/**
 * Edge guard. Keeps a signed-out visitor from ever reaching a dashboard route.
 *
 * Named `proxy` in `proxy.ts`: Next 16 renamed the edge interceptor, and
 * `middleware.ts` is now only a legacy alias. Next resolves either, so keeping
 * both files would be ambiguous — structure.md still says `middleware.ts`,
 * which predates the rename.
 *
 * What this is and is not:
 *
 * **It is** a redirect, so nobody sees a shell flash before being bounced to
 * login. Doing that in a client component means rendering the layout first.
 *
 * **It is not** authorization. It only asks "is there a plausibly valid token".
 * Whether this person may read *this workspace's* data is decided by the API on
 * every request, backed by row-level security. Someone editing the org slug in
 * the URL gets a 404 from the API, not data — the check below neither knows nor
 * needs to know which workspaces they belong to.
 *
 * Verifying the signature here rather than just checking the cookie exists
 * means a forged or expired cookie is caught before any page work happens. An
 * expired token still redirects to login, where the client can refresh — the
 * API's refresh flow handles the routine 15-minute expiry.
 */

const encoder = new TextEncoder();

function requestedCustomDomain(request: NextRequest): string | null {
  const rawHost = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const host = rawHost?.split(",")[0]?.trim().toLowerCase().replace(/:\d+$/, "") ?? "";
  // Congo Omega is an independently branded public website.  Its DNS points
  // to the same web service as LiteHubs, so it must be identified by hostname
  // before looking at the service's own public URL.  This keeps a production
  // `NEXT_PUBLIC_SITE_URL=https://congoomega.com` configuration from ever
  // rendering the LiteHubs product landing at the Congo Omega domain.
  if (host === "congoomega.com" || host === "www.congoomega.com") {
    return "congoomega.com";
  }
  const primary = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://litehubs.com")
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/:\d+$/, "");
  // Keep the LiteHubs application, local development and internal rewrites on
  // their normal routes. Every other syntactically safe host is verified by the
  // API before any public content is returned.
  // Railway sends health checks through an internal or service hostname. Those
  // hosts are infrastructure, not public customer domains: routing them into
  // the website builder would make a healthy `/login` check look like an
  // unknown public site and prevent an otherwise valid release from starting.
  const isInfrastructureHost =
    host.endsWith(".railway.app") ||
    host.endsWith(".railway.internal") ||
    host.endsWith(".railway.local");
  if (
    !host ||
    host === "localhost" ||
    host === primary ||
    host === `www.${primary}` ||
    host.endsWith(".localhost") ||
    isInfrastructureHost
  ) return null;
  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)) return null;
  return host.replace(/^www\./, "");
}

function secret(): Uint8Array | null {
  const value = process.env.JWT_SECRET;
  return value ? encoder.encode(value) : null;
}

function isPublic(pathname: string): boolean {
  return PUBLIC_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );
}

/**
 * Congo Omega used WordPress before its public site moved into LiteHubs.
 * Search engines and shared links can retain those old addresses for some
 * time.  Send visitors to the closest current page instead of rewriting an
 * obsolete path as a website-builder page, which would otherwise produce a
 * misleading 200 "site unavailable" screen.
 *
 * These rules are intentionally scoped to Congo Omega. They can be removed or
 * refined later once the old URLs have disappeared from search results.
 */
function congoOmegaLegacyDestination(pathname: string): string | null {
  const path = pathname.length > 1 ? pathname.replace(/[/]+$/, "").toLowerCase() : pathname;

  const exactRedirects: Record<string, string> = {
    "/a-propos-congo-omega": "/notre-entreprise",
    "/a-propos": "/notre-entreprise",
    "/about": "/notre-entreprise",
    "/services": "/activites",
    "/service": "/activites",
    "/produits": "/boutique",
    "/products": "/boutique",
    "/product": "/boutique",
    "/shop": "/boutique",
    "/product-category": "/boutique",
    "/carriere": "/carrieres",
  };
  if (exactRedirects[path]) return exactRedirects[path];

  if (
    path.startsWith("/product-category/") ||
    path.startsWith("/product/") ||
    path.startsWith("/products/") ||
    path.startsWith("/shop/")
  ) {
    // Old WordPress shop links now lead to the LiteHubs online shop page.
    return "/boutique";
  }
  if (path.startsWith("/category/") || path.startsWith("/tag/")) {
    return "/activites";
  }

  return null;
}

/**
 * Dedicated recruitment hostnames. Each one shows a single company's careers
 * pages: "/" is the job list and "/<path>" is the matching careers route
 * (job offer, application follow-up, onboarding link). Nothing else from the
 * application is reachable on these hosts.
 */
const CAREERS_HOSTS: Record<string, string> = {
  "carrieres.congoomega.com": "congo-omega",
  "www.carrieres.congoomega.com": "congo-omega",
};

function careersRewrite(request: NextRequest): NextResponse | null {
  const rawHost = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const host = rawHost?.split(",")[0]?.trim().toLowerCase().replace(/:\d+$/, "") ?? "";
  const orgSlug = CAREERS_HOSTS[host];
  if (!orgSlug) return null;
  const { pathname } = request.nextUrl;
  const base = `/careers/${orgSlug}`;
  // Already a careers route (links inside the careers pages use full paths).
  if (pathname === base || pathname.startsWith(`${base}/`)) return NextResponse.next();
  // Any other part of the application is not offered on the careers host.
  const firstSegment = pathname.split("/")[1] ?? "";
  if (
    pathname.startsWith("/careers/") ||
    ["login", "staff", "platform", "account", "select-organization", "dashboard", "forgot-password", "reset-password", "accept-invitation"].includes(firstSegment)
  ) {
    return NextResponse.redirect(new URL("/", request.url), 307);
  }
  const target = request.nextUrl.clone();
  target.pathname = pathname === "/" ? base : `${base}${pathname}`;
  return NextResponse.rewrite(target);
}

export async function proxy(request: NextRequest) {
  const careers = careersRewrite(request);
  if (careers) return careers;
  const { pathname, search } = request.nextUrl;
  const token = request.cookies.get(ACCESS_COOKIE)?.value;

  const customDomain = requestedCustomDomain(request);
  // A customer who visits Congo Omega's public domain is never sent to the
  // LiteHubs workforce sign-in.  Keep old bookmarks and typed /login URLs in
  // the isolated customer journey instead; staff sign in only on LiteHubs.
  const isWorkforceAccessPath =
    pathname === "/login" ||
    pathname === "/forgot-password" ||
    pathname === "/reset-password" ||
    pathname === "/accept-invitation" ||
    pathname === "/staff" ||
    pathname.startsWith("/staff/") ||
    pathname === "/select-organization" ||
    pathname === "/platform" ||
    pathname.startsWith("/platform/");
  if (customDomain && isWorkforceAccessPath) {
    return NextResponse.redirect(new URL("/account", request.url), 307);
  }
  // Congo Omega previously used WordPress.  Visitors may still follow an old
  // wp-admin or wp-login bookmark; it must never be mistaken for a LiteHubs
  // dashboard route and send them to the workspace sign-in screen.  Bring
  // those obsolete paths back to the company home page instead.
  const isLegacyWordPressPath = /^(?:\/wp-admin(?:\/|$)|\/wp-login\.php$|\/wp-content(?:\/|$)|\/wp-includes(?:\/|$)|\/xmlrpc\.php$)/i.test(pathname);
  if (customDomain && isLegacyWordPressPath) {
    return NextResponse.redirect(new URL("/", request.url), 308);
  }
  // One address per page for search engines: www.<domain> answers with a
  // permanent redirect to the bare domain of a site that has an SEO profile.
  const profile = customDomain ? seoProfileForHost(customDomain) : null;
  if (profile) {
    const rawHost = (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "").split(",")[0]!.trim().toLowerCase();
    if (rawHost.startsWith("www.")) {
      const apex = new URL(request.url);
      apex.protocol = "https:";
      apex.host = profile.host;
      apex.port = "";
      return NextResponse.redirect(apex, 301);
    }
    // Old addresses (previous website, renamed pages) keep their links and rankings.
    const destination = legacyRedirectFor(profile, pathname);
    if (destination && destination !== pathname) {
      const redirect = request.nextUrl.clone();
      redirect.pathname = destination;
      // WordPress ids (?p=12, ?page_id=3, ?cat=…) mean nothing here any more.
      for (const key of ["p", "page_id", "cat", "s", "attachment_id"]) redirect.searchParams.delete(key);
      return NextResponse.redirect(redirect, 301);
    }
    if (pathname === "/" && ["p", "page_id", "cat", "attachment_id"].some((key) => request.nextUrl.searchParams.has(key))) {
      const home = request.nextUrl.clone();
      home.search = "";
      return NextResponse.redirect(home, 301);
    }
    // The 3D experience is this site's home page (English); ?lang=fr keeps
    // the builder's French home so both languages stay crawlable.
    if (pathname === "/" && profile.homeFile && request.nextUrl.searchParams.get("lang") !== "fr") {
      const home = request.nextUrl.clone();
      home.pathname = profile.homeFile;
      home.search = "";
      return NextResponse.rewrite(home);
    }
  }
  if (customDomain === "congoomega.com") {
    const destination = congoOmegaLegacyDestination(pathname);
    if (destination && destination !== pathname) {
      const redirect = request.nextUrl.clone();
      redirect.pathname = destination;
      return NextResponse.redirect(redirect, 308);
    }
  }
  // Recruitment and appointment booking are real public application routes,
  // not website-builder pages. Keep them reachable from the company domain;
  // their own route then scopes the request to the organisation.
  const isPublicCompanyService =
    pathname.startsWith("/careers/") ||
    pathname === "/rendezvous" ||
    pathname === "/rendez-vous" ||
    pathname.startsWith("/book/");
  // A domain only ever shows its own site: an internal /site-by-domain/<other>
  // address typed on it goes back to its own home page.
  if (customDomain && pathname.startsWith("/site-by-domain/")) {
    const requested = decodeURIComponent(pathname.split("/")[2] ?? "").toLowerCase().replace(/^www\./, "");
    if (requested !== customDomain) return NextResponse.redirect(new URL("/", request.url), 307);
  }
  // Files of LiteHubs' public /website/ folder (3D pages, illustrations, brand
  // logos) are served as they are on every domain, never as builder pages.
  const isPublicWebsiteFile = pathname.startsWith("/website/");
  if (customDomain && !pathname.startsWith("/site-by-domain/") && !isPublicCompanyService && !isPublicWebsiteFile) {
    const route = `/site-by-domain/${encodeURIComponent(customDomain)}${pathname === "/" ? "" : pathname}`;
    return NextResponse.rewrite(new URL(route, request.url));
  }

  let hasValidToken = false;
  if (token) {
    const key = secret();
    if (key) {
      try {
        await jwtVerify(token, key, {
          issuer: "litehubs",
          audience: "litehubs-api",
        });
        hasValidToken = true;
      } catch {
        // Expired or forged. Treated as signed out; the client refreshes if it
        // can, and the API is the one that decides either way.
      }
    } else {
      // Without JWT_SECRET the edge cannot verify anything. Falling back to
      // "cookie present" keeps the app usable in a misconfigured environment
      // while the API continues to do the real check.
      hasValidToken = true;
    }
  }

  // Always leave a sign-in page reachable. A browser can retain a valid-looking
  // access cookie after its server session has expired or been revoked. Sending
  // that visitor away from /login would create a redirect loop that can only be
  // escaped by deleting browser data. The login form safely replaces any stale
  // session with a fresh one after successful authentication.
  if (isPublic(pathname)) {
    return NextResponse.next();
  }

  if (!hasValidToken) {
    const login = new URL("/login", request.url);
    // So an expired session returns the user to where they were.
    if (pathname !== "/") login.searchParams.set("next", pathname + search);
    return NextResponse.redirect(login);
  }

  return NextResponse.next();
}

export const config = {
  /**
   * Skips the API rewrite, static assets and Next internals.
   *
   * `/api` in particular must not be guarded here: the login and refresh calls
   * are how a session is obtained in the first place, and guarding them would
   * make signing in impossible.
   */
  matcher: [
    "/((?!api|_next/static|_next/image|robots\\.txt|sitemap\\.xml|.*\\.webmanifest|favicon\\.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|pdf)$).*)",
  ],
};
