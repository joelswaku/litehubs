import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { CONGO_OMEGA_PUBLIC_ICONS, isCongoOmegaHost, normalizePublicHost } from "@/lib/seo";
import { seoProfileForHost } from "@/lib/site-seo-profiles";

async function requestHost() {
  const list = await headers();
  return normalizePublicHost(list.get("x-forwarded-host") ?? list.get("host"));
}

export async function generateMetadata(): Promise<Metadata> {
  const host = await requestHost();
  if (isCongoOmegaHost(host))
    return { title: { absolute: "Page introuvable | Congo Omega" }, robots: { index: false, follow: false }, ...CONGO_OMEGA_PUBLIC_ICONS };
  const profile = seoProfileForHost(host);
  const en = profile?.defaultLanguage === "en";
  return {
    title: { absolute: `${en ? "Page not found" : "Page introuvable"} | ${profile?.brand ?? host}` },
    robots: { index: false, follow: false },
    manifest: null,
  };
}

/** A genuine 404 for a retired URL or a typing error on a public domain, in
 * the words and colours of that domain's own brand (never another tenant's). */
export default async function NotFound() {
  const host = await requestHost();
  const congo = isCongoOmegaHost(host);
  const profile = seoProfileForHost(host);
  const brand = congo ? "Congo Omega" : profile?.brand ?? host;
  const en = !congo && profile?.defaultLanguage === "en";
  const colors = congo
    ? { bg: "#f7faf8", ink: "#143b31", link: "#075c4d", kicker: "#b36d13", text: "#49645d" }
    : { bg: "#050816", ink: "#eef1ff", link: "#818cf8", kicker: "#22d3ee", text: "#a3abd6" };
  return (
    <main className="min-h-screen px-6 py-10 sm:px-10 lg:px-16" style={{ background: colors.bg, color: colors.ink }}>
      <div className="mx-auto flex min-h-[calc(100vh-5rem)] max-w-4xl flex-col justify-center">
        <Link href="/" className="mb-12 inline-flex w-fit items-center gap-2 text-sm font-semibold tracking-wide" style={{ color: colors.link }}>
          <span aria-hidden="true">←</span>
          {brand}
        </Link>
        <p className="mb-4 text-sm font-bold tracking-[0.18em]" style={{ color: colors.kicker }}>{en ? "ERROR 404" : "ERREUR 404"}</p>
        <h1 className="max-w-2xl text-4xl font-semibold tracking-tight sm:text-6xl">
          {en ? "This page doesn’t exist." : "Cette page n’existe plus."}
        </h1>
        <p className="mt-6 max-w-xl text-lg leading-8" style={{ color: colors.text }}>
          {en
            ? `This address may belong to our previous website. Find everything about ${brand} from the home page.`
            : `Cette adresse appartenait peut-être à notre ancien site. Retrouvez les informations actuelles de ${brand} depuis l’accueil.`}
        </p>
        <div className="mt-10 flex flex-wrap gap-3">
          <Link href="/" className="rounded-full px-6 py-3 text-sm font-semibold text-white shadow-sm" style={{ background: congo ? "#075c4d" : "#4f46e5" }}>
            {en ? "Back to home" : "Retour à l’accueil"}
          </Link>
          <Link href={congo ? "/activites" : profile?.servicesPage ? `/${profile.servicesPage}` : "/"} className="rounded-full border px-6 py-3 text-sm font-semibold" style={{ borderColor: colors.link, color: colors.link }}>
            {congo ? "Découvrir nos activités" : en ? "Our services" : "Nos services"}
          </Link>
        </div>
      </div>
    </main>
  );
}
