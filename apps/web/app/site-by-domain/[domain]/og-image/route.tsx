import { ImageResponse } from "next/og";
import { publicWebsiteMetadata } from "@/lib/seo";
import { seoProfileForHost } from "@/lib/site-seo-profiles";

/**
 * Social preview picture (1200×630 PNG) of one page of a customer website:
 * its brand, the page title and its domain. Social networks do not read SVG
 * illustrations, so pages without a photo use this one.
 */
export async function GET(request: Request, { params }: { params: Promise<{ domain: string }> }) {
  const { domain } = await params;
  const url = new URL(request.url);
  const page = (url.searchParams.get("page") ?? "").toLowerCase();
  const lang = url.searchParams.get("lang") === "fr" ? "fr" : "en";
  const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(page) ? page : undefined;
  const detail = await publicWebsiteMetadata(domain, slug);
  const profile = seoProfileForHost(domain);
  const brand = profile?.brand ?? detail?.website?.displayName ?? domain;
  const en = lang === "en";
  const title =
    (detail?.page?.isHome && profile ? profile.homeTitle[en ? 0 : 1].split("|").pop()?.trim() : null) ||
    (en ? detail?.page?.titleEn : detail?.page?.titleFr) ||
    detail?.page?.titleFr ||
    brand;
  const tagline = (en ? detail?.page?.descriptionEn : detail?.page?.descriptionFr) || detail?.website?.tagline || "";
  const host = domain.replace(/^www\./, "");
  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", background: "linear-gradient(135deg,#050816 0%,#17195a 55%,#3a1f86 100%)", color: "white", fontFamily: "Arial, sans-serif", padding: "64px", position: "relative", overflow: "hidden" }}>
        <div style={{ position: "absolute", right: "-140px", top: "-160px", width: "560px", height: "560px", borderRadius: "999px", border: "2px solid rgba(34,211,238,.35)" }} />
        <div style={{ position: "absolute", right: "-60px", top: "-80px", width: "400px", height: "400px", borderRadius: "999px", background: "rgba(99,102,241,.25)" }} />
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: "100%", position: "relative" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
            <div style={{ display: "flex", width: "64px", height: "64px", borderRadius: "18px", background: "linear-gradient(135deg,#22d3ee,#6366f1,#f472b6)", alignItems: "center", justifyContent: "center", fontSize: "34px", fontWeight: 800, color: "#050816" }}>{brand.slice(0, 1).toUpperCase()}</div>
            <div style={{ fontSize: "38px", fontWeight: 800 }}>{brand}</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", maxWidth: "980px" }}>
            <div style={{ fontSize: "64px", fontWeight: 800, lineHeight: 1.08, letterSpacing: "-2px" }}>{title.slice(0, 90)}</div>
            {tagline ? <div style={{ marginTop: "22px", fontSize: "27px", lineHeight: 1.35, color: "#c7cdf5" }}>{tagline.slice(0, 150)}</div> : null}
          </div>
          <div style={{ display: "flex", fontSize: "24px", color: "#67e8f9", fontWeight: 700 }}>{host}</div>
        </div>
      </div>
    ),
    { width: 1200, height: 630, headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" } },
  );
}
