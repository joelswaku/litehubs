/**
 * Fills Lakenah's Portfolio with its brands, the domains / services we know
 * the projects use, and the usual LLC obligations — costs and dates left
 * empty for the owner to complete. Runs only when the portfolio is empty.
 *
 *   npx tsx scripts/seed-lakenah-portfolio.ts [--slug lakenah]
 */
import path from "node:path";
import dotenv from "dotenv";
import { Pool } from "pg";

dotenv.config({ path: path.resolve(__dirname, "../.env"), quiet: true });

const BRANDS = [
  { key: "lakenah", name: "Lakenah", kind: "website", status: "active", url: "https://lakenah.com", color: "#1E3A8A", description: "Lakenah LLC — société mère et site de la holding." },
  { key: "litehubs", name: "LiteHubs", kind: "software", status: "active", url: "https://litehubs.com", color: "#2563EB", description: "Plateforme de gestion d’entreprise multi-entreprises." },
  { key: "liteevent", name: "LiteEvent", kind: "software", status: "active", url: "https://liteevent.com", color: "#0B94FD", description: "Organisation d’événements : invitations, plan de table, billets, application mobile." },
  { key: "gobrendy", name: "GoBrendy", kind: "software", status: "beta", url: "https://gobrendy.com", color: "#A855F7", description: "Studio marketing IA : pubs vidéo, voix, analyse vidéo, Hook Lab." },
  { key: "congoomega", name: "Congo Omega", kind: "business", status: "active", url: "https://congoomega.com", color: "#16A34A", description: "Agriculture, aviculture, élevage porcin et alimentation animale en RD Congo." },
];

type S = { brand: string | null; category: string; name: string; provider: string; cycle?: string; url?: string };
const SERVICES: S[] = [
  { brand: "lakenah", category: "domain", name: "lakenah.com", provider: "Hostinger", cycle: "yearly", url: "https://hpanel.hostinger.com" },
  { brand: "lakenah", category: "email", name: "E-mails @lakenah.com", provider: "Hostinger", cycle: "yearly", url: "https://mail.hostinger.com" },
  { brand: "litehubs", category: "domain", name: "litehubs.com", provider: "Cloudflare", cycle: "yearly", url: "https://dash.cloudflare.com" },
  { brand: "liteevent", category: "domain", name: "liteevent.com", provider: "Cloudflare", cycle: "yearly", url: "https://dash.cloudflare.com" },
  { brand: "gobrendy", category: "domain", name: "gobrendy.com", provider: "Cloudflare", cycle: "yearly", url: "https://dash.cloudflare.com" },
  { brand: "congoomega", category: "domain", name: "congoomega.com", provider: "Hostinger", cycle: "yearly", url: "https://hpanel.hostinger.com" },
  { brand: "congoomega", category: "email", name: "E-mails @congoomega.com", provider: "Hostinger", cycle: "yearly", url: "https://mail.hostinger.com" },
  { brand: "litehubs", category: "hosting", name: "Railway — projet LiteHubs", provider: "Railway", cycle: "monthly", url: "https://railway.com/dashboard" },
  { brand: "liteevent", category: "hosting", name: "Railway — projet LiteEvent", provider: "Railway", cycle: "monthly", url: "https://railway.com/dashboard" },
  { brand: null, category: "hosting", name: "Cloudflare (DNS)", provider: "Cloudflare", cycle: "free", url: "https://dash.cloudflare.com" },
  { brand: "liteevent", category: "payment", name: "Stripe — LiteEvent", provider: "Stripe", cycle: "usage", url: "https://dashboard.stripe.com" },
  { brand: "liteevent", category: "app_store", name: "Apple Developer Program", provider: "Apple", cycle: "yearly", url: "https://developer.apple.com/account" },
  { brand: "liteevent", category: "app_store", name: "Google Play Console", provider: "Google", cycle: "one_time", url: "https://play.google.com/console" },
  { brand: "gobrendy", category: "ai", name: "ElevenLabs (voix)", provider: "ElevenLabs", cycle: "monthly", url: "https://elevenlabs.io/app" },
  { brand: "gobrendy", category: "ai", name: "fal.ai (vidéo, image, lip sync)", provider: "fal.ai", cycle: "usage", url: "https://fal.ai/dashboard" },
  { brand: "gobrendy", category: "ai", name: "Google Gemini (analyse vidéo)", provider: "Google", cycle: "usage", url: "https://aistudio.google.com" },
  { brand: null, category: "ai", name: "Anthropic Claude (API)", provider: "Anthropic", cycle: "usage", url: "https://console.anthropic.com" },
  { brand: "gobrendy", category: "hosting", name: "Cloudinary (médias)", provider: "Cloudinary", cycle: "monthly", url: "https://console.cloudinary.com" },
  { brand: "lakenah", category: "email", name: "SendGrid (envoi d’e-mails)", provider: "Twilio SendGrid", cycle: "monthly", url: "https://app.sendgrid.com" },
];

const OBLIGATIONS = [
  { title: "Rapport périodique annuel — Lakenah LLC", category: "llc", jurisdiction: "Colorado (Secretary of State)", recurrence: "yearly", link: "https://www.sos.state.co.us",
    notes: "À déposer chaque année autour du mois anniversaire de la création de la LLC. Renseigner la date exacte d’échéance.",
    checklist: ["Vérifier l’adresse et l’agent enregistré", "Déposer le rapport en ligne", "Payer les frais", "Enregistrer la confirmation dans Documents"] },
  { title: "Agent enregistré (registered agent)", category: "llc", jurisdiction: "Colorado", recurrence: "yearly", link: null,
    notes: "Vérifier le renouvellement du service d’agent enregistré s’il est payant.", checklist: ["Vérifier la date de renouvellement", "Payer le service"] },
  { title: "Déclaration fiscale fédérale — Lakenah LLC", category: "tax", jurisdiction: "IRS (États-Unis)", recurrence: "yearly", link: "https://www.irs.gov",
    notes: "Le formulaire dépend du statut fiscal de la LLC — à confirmer avec le comptable.", checklist: ["Rassembler revenus et dépenses de l’année", "Envoyer au comptable", "Déposer la déclaration", "Payer l’impôt dû"] },
  { title: "Impôt de l’État du Colorado", category: "tax", jurisdiction: "Colorado Department of Revenue", recurrence: "yearly", link: "https://tax.colorado.gov",
    notes: "À confirmer avec le comptable.", checklist: ["Préparer la déclaration", "Déposer", "Payer"] },
  { title: "Bilan annuel des dépenses de tous les projets", category: "other", jurisdiction: null, recurrence: "yearly", link: null,
    notes: "Revoir chaque service du Portefeuille : garder, réduire ou résilier.", checklist: ["Revoir les domaines", "Revoir les abonnements IA", "Revoir l’hébergement", "Résilier ce qui ne sert plus"] },
];

async function main() {
  const i = process.argv.indexOf("--slug");
  const slug = i === -1 ? "lakenah" : process.argv[i + 1]!;
  const url = process.env.DATABASE_ADMIN_URL ?? process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_ADMIN_URL is not set");
  const pool = new Pool({ connectionString: url });
  try {
    const org = (await pool.query<{ id: string }>("SELECT id FROM organizations WHERE slug = $1", [slug])).rows[0];
    if (!org) throw new Error(`Organization "${slug}" not found`);
    const count = (await pool.query<{ n: string }>("SELECT count(*)::text n FROM portfolio_brands WHERE organization_id = $1", [org.id])).rows[0]!.n;
    if (Number(count) > 0) { console.log("Portfolio already has brands — nothing added."); return; }
    const ids: Record<string, string> = {};
    for (const [n, b] of BRANDS.entries()) {
      const r = await pool.query<{ id: string }>(
        `INSERT INTO portfolio_brands (organization_id, name, kind, status, website_url, color, description, sort_order)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`, [org.id, b.name, b.kind, b.status, b.url, b.color, b.description, n]);
      ids[b.key] = r.rows[0]!.id;
    }
    for (const s of SERVICES) {
      await pool.query(
        `INSERT INTO portfolio_services (organization_id, brand_id, category, name, provider, billing_cycle, url)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`, [org.id, s.brand ? ids[s.brand] : null, s.category, s.name, s.provider, s.cycle ?? "monthly", s.url ?? null]);
    }
    for (const o of OBLIGATIONS) {
      await pool.query(
        `INSERT INTO portfolio_obligations (organization_id, brand_id, title, category, jurisdiction, recurrence, link_url, notes, checklist)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb)`,
        [org.id, ids.lakenah, o.title, o.category, o.jurisdiction, o.recurrence, o.link, o.notes, JSON.stringify(o.checklist.map((label) => ({ label, done: false })))]);
    }
    console.log(`Added ${BRANDS.length} brands, ${SERVICES.length} services, ${OBLIGATIONS.length} obligations. Complete costs and dates in LiteHubs › Portefeuille.`);
  } finally {
    await pool.end();
  }
}
main().catch((e: unknown) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; });
