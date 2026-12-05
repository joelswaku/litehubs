/**
 * "Portefeuille": the owner's control centre for a holding company — brands
 * and their live status, domains / hosting / paid services with renewal
 * dates, legal obligations with checklists, and SEO audits of every site.
 */
import type { PoolClient } from "pg";
import { query } from "../../config/database";
import { logger } from "../../config/logger";
import { sendMail } from "../../services/notification.service";
import { BadRequestError, NotFoundError } from "../../utils/errors";
import { withTenantContext } from "../../utils/tenant-query";
import type {
  BrandInput,
  BrandUpdateInput,
  ObligationInput,
  ObligationUpdateInput,
  ServiceInput,
  ServiceUpdateInput,
} from "./portfolio.validation";

export interface PortfolioContext {
  organizationId: string;
  userId: string;
}

const tx = <T>(context: PortfolioContext, handler: (client: PoolClient) => Promise<T>) =>
  withTenantContext({ organizationId: context.organizationId, userId: context.userId }, handler);

const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : v ?? null);
const day = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : (v as string | null) ?? null);
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

/* ------------------------------------------------------------- mapping -- */

type Row = Record<string, unknown>;
const mapBrand = (r: Row) => ({
  id: r.id, name: r.name, kind: r.kind, status: r.status, websiteUrl: r.website_url, description: r.description,
  color: r.color, notes: r.notes, uptimeStatus: r.uptime_status, uptimeHttp: num(r.uptime_http), uptimeMs: num(r.uptime_ms),
  uptimeCheckedAt: iso(r.uptime_checked_at), sortOrder: r.sort_order,
});
const mapService = (r: Row) => ({
  id: r.id, brandId: r.brand_id, category: r.category, name: r.name, provider: r.provider, accountHint: r.account_hint,
  url: r.url, costAmount: num(r.cost_amount), currency: r.currency, billingCycle: r.billing_cycle,
  renewalDate: day(r.renewal_date), autoRenew: r.auto_renew, status: r.status, notes: r.notes,
});
const mapObligation = (r: Row) => ({
  id: r.id, brandId: r.brand_id, title: r.title, category: r.category, jurisdiction: r.jurisdiction,
  dueDate: day(r.due_date), recurrence: r.recurrence, status: r.status, checklist: r.checklist ?? [],
  linkUrl: r.link_url, notes: r.notes, completedAt: iso(r.completed_at),
});
const mapAudit = (r: Row) => ({ id: r.id, brandId: r.brand_id, url: r.url, score: num(r.score), checks: r.checks ?? [], createdAt: iso(r.created_at) });

/* columns accepted per table (camelCase input → snake_case column) */
const BRAND_COLS: Record<string, string> = {
  name: "name", kind: "kind", status: "status", websiteUrl: "website_url", description: "description", color: "color", notes: "notes",
};
const SERVICE_COLS: Record<string, string> = {
  brandId: "brand_id", category: "category", name: "name", provider: "provider", accountHint: "account_hint", url: "url",
  costAmount: "cost_amount", currency: "currency", billingCycle: "billing_cycle", renewalDate: "renewal_date",
  autoRenew: "auto_renew", status: "status", notes: "notes",
};
const OBLIGATION_COLS: Record<string, string> = {
  brandId: "brand_id", title: "title", category: "category", jurisdiction: "jurisdiction", dueDate: "due_date",
  recurrence: "recurrence", checklist: "checklist", linkUrl: "link_url", notes: "notes", status: "status",
};

function columns(input: Record<string, unknown>, map: Record<string, string>) {
  const cols: string[] = [];
  const vals: unknown[] = [];
  for (const [key, column] of Object.entries(map)) {
    if (input[key] === undefined) continue;
    cols.push(column);
    vals.push(key === "checklist" ? JSON.stringify(input[key]) : input[key]);
  }
  return { cols, vals };
}

async function insert(client: PoolClient, table: string, organizationId: string, input: Record<string, unknown>, map: Record<string, string>) {
  const { cols, vals } = columns(input, map);
  const result = await client.query<Row>(
    `INSERT INTO ${table} (organization_id${cols.map((c) => `, ${c}`).join("")})
     VALUES ($1${cols.map((_, i) => `, $${i + 2}`).join("")}) RETURNING *`,
    [organizationId, ...vals],
  );
  return result.rows[0]!;
}

async function update(client: PoolClient, table: string, organizationId: string, id: string, input: Record<string, unknown>, map: Record<string, string>) {
  const { cols, vals } = columns(input, map);
  const sets = cols.map((c, i) => `${c} = $${i + 3}`);
  sets.push("updated_at = now()");
  const result = await client.query<Row>(
    `UPDATE ${table} SET ${sets.join(", ")} WHERE organization_id = $1 AND id = $2 RETURNING *`,
    [organizationId, id, ...vals],
  );
  if (!result.rows[0]) throw new NotFoundError("Item not found");
  return result.rows[0];
}

async function remove(client: PoolClient, table: string, organizationId: string, id: string) {
  const result = await client.query(`DELETE FROM ${table} WHERE organization_id = $1 AND id = $2`, [organizationId, id]);
  if (!result.rowCount) throw new NotFoundError("Item not found");
  return { deleted: true };
}

/* ------------------------------------------------------------- summary -- */

/** Monthly cost of one service, in its own currency. */
function monthly(service: ReturnType<typeof mapService>): number {
  if (service.status === "cancelled" || service.costAmount == null) return 0;
  if (service.billingCycle === "monthly") return service.costAmount;
  if (service.billingCycle === "yearly") return service.costAmount / 12;
  return 0;
}

export async function summary(context: PortfolioContext) {
  return tx(context, async (client) => {
    const [brands, services, obligations, audits] = await Promise.all([
      client.query<Row>(`SELECT * FROM portfolio_brands WHERE organization_id = $1 ORDER BY sort_order, name`, [context.organizationId]),
      client.query<Row>(`SELECT * FROM portfolio_services WHERE organization_id = $1 ORDER BY renewal_date NULLS LAST, name`, [context.organizationId]),
      client.query<Row>(`SELECT * FROM portfolio_obligations WHERE organization_id = $1 ORDER BY status, due_date NULLS LAST, title`, [context.organizationId]),
      client.query<Row>(
        `SELECT DISTINCT ON (url) * FROM portfolio_seo_audits WHERE organization_id = $1 ORDER BY url, created_at DESC`,
        [context.organizationId],
      ),
    ]);
    const mappedServices = services.rows.map(mapService);
    const costs: Record<string, { monthly: number; yearly: number }> = {};
    for (const s of mappedServices) {
      const m = monthly(s);
      if (!m) continue;
      const cur = String(s.currency);
      costs[cur] ??= { monthly: 0, yearly: 0 };
      costs[cur]!.monthly += m;
      costs[cur]!.yearly += m * 12;
    }
    for (const c of Object.values(costs)) {
      c.monthly = Math.round(c.monthly * 100) / 100;
      c.yearly = Math.round(c.yearly * 100) / 100;
    }
    return {
      brands: brands.rows.map(mapBrand),
      services: mappedServices,
      obligations: obligations.rows.map(mapObligation),
      audits: audits.rows.map(mapAudit),
      costs,
    };
  });
}

/* --------------------------------------------------------------- brands -- */

export const createBrand = (c: PortfolioContext, input: BrandInput) =>
  tx(c, async (client) => mapBrand(await insert(client, "portfolio_brands", c.organizationId, input, BRAND_COLS)));
export const updateBrand = (c: PortfolioContext, id: string, input: BrandUpdateInput) =>
  tx(c, async (client) => mapBrand(await update(client, "portfolio_brands", c.organizationId, id, input, BRAND_COLS)));
export const deleteBrand = (c: PortfolioContext, id: string) => tx(c, (client) => remove(client, "portfolio_brands", c.organizationId, id));

/** Is the brand's website answering? Stores status, HTTP code and response time. */
async function probe(url: string): Promise<{ up: boolean; http: number | null; ms: number | null }> {
  const started = Date.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12_000);
  try {
    const res = await fetch(url, { method: "GET", redirect: "follow", signal: ctrl.signal, headers: { "User-Agent": "LiteHubs-Portfolio-Monitor/1.0" } });
    return { up: res.status < 500, http: res.status, ms: Date.now() - started };
  } catch {
    return { up: false, http: null, ms: null };
  } finally {
    clearTimeout(timer);
  }
}

export async function checkBrands(c: PortfolioContext, id?: string) {
  const rows = await tx(c, async (client) =>
    (await client.query<Row>(
      `SELECT id, website_url FROM portfolio_brands WHERE organization_id = $1 AND website_url IS NOT NULL ${id ? "AND id = $2" : ""}`,
      id ? [c.organizationId, id] : [c.organizationId],
    )).rows);
  const results = await Promise.all(rows.map(async (r) => ({ id: r.id as string, ...(await probe(r.website_url as string)) })));
  await tx(c, async (client) => {
    for (const r of results) {
      await client.query(
        `UPDATE portfolio_brands SET uptime_status = $3, uptime_http = $4, uptime_ms = $5, uptime_checked_at = now()
          WHERE organization_id = $1 AND id = $2`,
        [c.organizationId, r.id, r.up ? "up" : "down", r.http, r.ms],
      );
    }
  });
  return summary(c);
}

/* ------------------------------------------------------------- services -- */

export const createService = (c: PortfolioContext, input: ServiceInput) =>
  tx(c, async (client) => mapService(await insert(client, "portfolio_services", c.organizationId, input, SERVICE_COLS)));
export const updateService = (c: PortfolioContext, id: string, input: ServiceUpdateInput) =>
  tx(c, async (client) => {
    const row = await update(client, "portfolio_services", c.organizationId, id, input, SERVICE_COLS);
    if (input.renewalDate !== undefined)
      await client.query(`UPDATE portfolio_services SET last_reminder_key = NULL WHERE id = $1`, [id]);
    return mapService(row);
  });
export const deleteService = (c: PortfolioContext, id: string) => tx(c, (client) => remove(client, "portfolio_services", c.organizationId, id));

/** Marks a service as renewed: moves its renewal date one cycle forward. */
export const renewService = (c: PortfolioContext, id: string) =>
  tx(c, async (client) => {
    const result = await client.query<Row>(
      `UPDATE portfolio_services
          SET renewal_date = CASE billing_cycle
                WHEN 'monthly' THEN COALESCE(renewal_date, current_date) + interval '1 month'
                WHEN 'yearly'  THEN COALESCE(renewal_date, current_date) + interval '1 year'
                ELSE renewal_date END,
              last_reminder_key = NULL, updated_at = now()
        WHERE organization_id = $1 AND id = $2 RETURNING *`,
      [c.organizationId, id],
    );
    if (!result.rows[0]) throw new NotFoundError("Item not found");
    return mapService(result.rows[0]);
  });

/* ---------------------------------------------------------- obligations -- */

export const createObligation = (c: PortfolioContext, input: ObligationInput) =>
  tx(c, async (client) => mapObligation(await insert(client, "portfolio_obligations", c.organizationId, input, OBLIGATION_COLS)));
export const updateObligation = (c: PortfolioContext, id: string, input: ObligationUpdateInput) =>
  tx(c, async (client) => {
    const row = await update(client, "portfolio_obligations", c.organizationId, id, input, OBLIGATION_COLS);
    if (input.dueDate !== undefined)
      await client.query(`UPDATE portfolio_obligations SET last_reminder_key = NULL WHERE id = $1`, [id]);
    return mapObligation(row);
  });
export const deleteObligation = (c: PortfolioContext, id: string) => tx(c, (client) => remove(client, "portfolio_obligations", c.organizationId, id));

/** Done: a recurring obligation moves to its next due date with a fresh checklist. */
export const completeObligation = (c: PortfolioContext, id: string) =>
  tx(c, async (client) => {
    const current = (await client.query<Row>(`SELECT * FROM portfolio_obligations WHERE organization_id = $1 AND id = $2`, [c.organizationId, id])).rows[0];
    if (!current) throw new NotFoundError("Item not found");
    if (current.recurrence === "none" || !current.due_date) {
      const done = await client.query<Row>(
        `UPDATE portfolio_obligations SET status = 'done', completed_at = now(), updated_at = now() WHERE id = $1 RETURNING *`, [id]);
      return mapObligation(done.rows[0]!);
    }
    const step = { monthly: "1 month", quarterly: "3 months", yearly: "1 year" }[current.recurrence as string] ?? "1 year";
    const checklist = ((current.checklist as Array<{ label: string }>) ?? []).map((item) => ({ label: item.label, done: false }));
    const next = await client.query<Row>(
      `UPDATE portfolio_obligations
          SET due_date = due_date + $2::interval, status = 'todo', completed_at = now(), checklist = $3::jsonb,
              last_reminder_key = NULL, updated_at = now()
        WHERE id = $1 RETURNING *`,
      [id, step, JSON.stringify(checklist)],
    );
    return mapObligation(next.rows[0]!);
  });

/* ------------------------------------------------------------------ SEO -- */

type Check = { key: string; ok: boolean; weight: number; detail: string };

function attr(html: string, re: RegExp): string | null {
  const m = html.match(re);
  return m?.[1]?.trim() ?? null;
}

export async function auditSeo(c: PortfolioContext, rawUrl: string, brandId?: string | null) {
  let target: URL;
  try { target = new URL(rawUrl); } catch { throw new BadRequestError("Invalid address"); }
  const started = Date.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15_000);
  let html = "";
  let status = 0;
  let finalUrl = target.toString();
  let robotsHeader = "";
  try {
    const res = await fetch(target, { redirect: "follow", signal: ctrl.signal, headers: { "User-Agent": "LiteHubs-SEO-Audit/1.0" } });
    status = res.status;
    finalUrl = res.url || finalUrl;
    robotsHeader = res.headers.get("x-robots-tag") ?? "";
    html = (await res.text()).slice(0, 2_000_000);
  } catch {
    throw new BadRequestError("This website could not be reached");
  } finally {
    clearTimeout(timer);
  }
  const ms = Date.now() - started;
  const origin = new URL(finalUrl).origin;
  const head = async (path: string) => {
    try {
      const r = await fetch(`${origin}${path}`, { redirect: "follow", headers: { "User-Agent": "LiteHubs-SEO-Audit/1.0" } });
      return { ok: r.ok, text: r.ok ? (await r.text()).slice(0, 200_000) : "" };
    } catch { return { ok: false, text: "" }; }
  };
  const [robots, sitemap] = await Promise.all([head("/robots.txt"), head("/sitemap.xml")]);

  const title = attr(html, /<title[^>]*>([\s\S]*?)<\/title>/i) ?? "";
  const description = attr(html, /<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)["']/i)
    ?? attr(html, /<meta[^>]+content=["']([^"']*)["'][^>]*name=["']description["']/i) ?? "";
  const h1 = (html.match(/<h1[\s>]/gi) ?? []).length;
  const canonical = /<link[^>]+rel=["']canonical["']/i.test(html);
  const lang = attr(html, /<html[^>]+lang=["']([^"']+)["']/i);
  const viewport = /<meta[^>]+name=["']viewport["']/i.test(html);
  const ogTitle = /<meta[^>]+property=["']og:title["']/i.test(html);
  const ogImage = /<meta[^>]+property=["']og:image["']/i.test(html);
  const jsonLd = /application\/ld\+json/i.test(html);
  const noindex = /<meta[^>]+name=["']robots["'][^>]*content=["'][^"']*noindex/i.test(html) || /noindex/i.test(robotsHeader);
  const imgs = html.match(/<img\b[^>]*>/gi) ?? [];
  const missingAlt = imgs.filter((t) => !/\balt=["'][^"']+["']/i.test(t)).length;

  const checks: Check[] = [
    { key: "reachable", ok: status > 0 && status < 400, weight: 15, detail: `HTTP ${status}` },
    { key: "https", ok: finalUrl.startsWith("https://"), weight: 10, detail: finalUrl },
    { key: "indexable", ok: !noindex, weight: 15, detail: noindex ? "noindex" : "ok" },
    { key: "title", ok: title.length >= 15 && title.length <= 65, weight: 10, detail: `${title.length} · ${title.slice(0, 90)}` },
    { key: "description", ok: description.length >= 70 && description.length <= 160, weight: 10, detail: `${description.length} · ${description.slice(0, 160)}` },
    { key: "h1", ok: h1 === 1, weight: 5, detail: String(h1) },
    { key: "lang", ok: Boolean(lang), weight: 3, detail: lang ?? "-" },
    { key: "viewport", ok: viewport, weight: 5, detail: viewport ? "ok" : "-" },
    { key: "canonical", ok: canonical, weight: 4, detail: canonical ? "ok" : "-" },
    { key: "open_graph", ok: ogTitle && ogImage, weight: 5, detail: `og:title ${ogTitle ? "✓" : "✗"} · og:image ${ogImage ? "✓" : "✗"}` },
    { key: "structured_data", ok: jsonLd, weight: 3, detail: jsonLd ? "JSON-LD" : "-" },
    { key: "robots_txt", ok: robots.ok, weight: 4, detail: robots.ok ? "ok" : "404" },
    { key: "sitemap", ok: sitemap.ok || /sitemap/i.test(robots.text), weight: 5, detail: sitemap.ok ? "/sitemap.xml" : /sitemap/i.test(robots.text) ? "robots.txt" : "-" },
    { key: "image_alt", ok: missingAlt === 0, weight: 3, detail: `${missingAlt}/${imgs.length}` },
    { key: "speed", ok: ms < 1500, weight: 3, detail: `${ms} ms` },
  ];
  const total = checks.reduce((n, ch) => n + ch.weight, 0);
  const score = Math.round((checks.filter((ch) => ch.ok).reduce((n, ch) => n + ch.weight, 0) / total) * 100);

  return tx(c, async (client) => {
    const row = await client.query<Row>(
      `INSERT INTO portfolio_seo_audits (organization_id, brand_id, url, score, checks) VALUES ($1, $2, $3, $4, $5::jsonb) RETURNING *`,
      [c.organizationId, brandId ?? null, target.toString(), score, JSON.stringify(checks)],
    );
    return mapAudit(row.rows[0]!);
  });
}

/* ------------------------------------------------------------ reminders -- */

const REMINDER_DAYS = [30, 7, 1, 0];

/**
 * Daily: e-mails the owner about services renewing and obligations due in
 * 30, 7, 1 or 0 days (once per threshold), and re-checks every brand website.
 */
export async function runPortfolioDaily(organizationId: string) {
  const owners = await query<{ id: string; email: string; full_name: string }>(
    `SELECT u.id, u.email, u.full_name FROM organization_members m JOIN users u ON u.id = m.user_id
      WHERE m.organization_id = $1 AND m.is_owner AND m.status = 'active'`,
    [organizationId],
  ).catch(() => ({ rows: [] as Array<{ id: string; email: string; full_name: string }> }));
  const owner = owners.rows[0];
  if (!owner) return;
  const c: PortfolioContext = { organizationId, userId: owner.id };

  const due = await tx(c, async (client) => {
    const services = await client.query<Row>(
      `SELECT id, name, provider, renewal_date, cost_amount, currency, auto_renew, last_reminder_key,
              (renewal_date - current_date) AS days
         FROM portfolio_services
        WHERE organization_id = $1 AND status <> 'cancelled' AND renewal_date IS NOT NULL
          AND renewal_date - current_date BETWEEN 0 AND 30`,
      [organizationId],
    );
    const obligations = await client.query<Row>(
      `SELECT id, title, due_date, last_reminder_key, (due_date - current_date) AS days
         FROM portfolio_obligations
        WHERE organization_id = $1 AND status = 'todo' AND due_date IS NOT NULL
          AND due_date - current_date BETWEEN -3 AND 30`,
      [organizationId],
    );
    const lines: string[] = [];
    for (const s of services.rows) {
      const days = Number(s.days);
      const threshold = REMINDER_DAYS.find((d) => days <= d && days > (REMINDER_DAYS[REMINDER_DAYS.indexOf(d) + 1] ?? -1)) ?? 0;
      const key = `${day(s.renewal_date)}:${threshold}`;
      if (s.last_reminder_key === key) continue;
      lines.push(`• ${s.name}${s.provider ? ` (${s.provider})` : ""} — renouvellement ${day(s.renewal_date)} (J-${days})${s.cost_amount ? ` · ${s.cost_amount} ${s.currency}` : ""}${s.auto_renew ? " · auto" : " · À PAYER"}`);
      await client.query(`UPDATE portfolio_services SET last_reminder_key = $2 WHERE id = $1`, [s.id, key]);
    }
    for (const o of obligations.rows) {
      const days = Number(o.days);
      const threshold = days < 0 ? -1 : REMINDER_DAYS.find((d) => days <= d && days > (REMINDER_DAYS[REMINDER_DAYS.indexOf(d) + 1] ?? -1)) ?? 0;
      const key = `${day(o.due_date)}:${threshold}`;
      if (o.last_reminder_key === key) continue;
      lines.push(`• ${o.title} — échéance ${day(o.due_date)} (${days < 0 ? `EN RETARD de ${-days} j` : `J-${days}`})`);
      await client.query(`UPDATE portfolio_obligations SET last_reminder_key = $2 WHERE id = $1`, [o.id, key]);
    }
    return lines;
  });

  if (due.length) {
    const text = `Bonjour ${owner.full_name},\n\nÉchéances à venir dans votre Portefeuille LiteHubs :\n\n${due.join("\n")}\n\nOuvrez LiteHubs › Portefeuille pour les gérer.\n`;
    const html = `<p>Bonjour ${owner.full_name},</p><p>Échéances à venir dans votre Portefeuille LiteHubs :</p><ul>${due
      .map((l) => `<li>${l.replace(/^• /, "").replace(/&/g, "&amp;").replace(/</g, "&lt;")}</li>`).join("")}</ul><p>Ouvrez LiteHubs › Portefeuille pour les gérer.</p>`;
    await sendMail({ to: owner.email, subject: `Portefeuille : ${due.length} échéance(s) à venir`, text, html }).catch((error: unknown) =>
      logger.warn({ err: error, organizationId }, "Portfolio reminder e-mail failed"));
  }
  await checkBrands(c).catch(() => undefined);
}
