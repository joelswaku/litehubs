/**
 * Self-service custom domains for company websites — the same flow as LiteEvent:
 *   1. the owner saves a domain (Website › Settings) and clicks "Connect";
 *   2. LiteHubs registers `domain` and `www.domain` on the web service through
 *      the Railway API and shows the exact DNS records to add;
 *   3. "Check" (or the next visit) verifies DNS, then HTTPS → active.
 *
 * Env on the API service:
 *   RAILWAY_API_TOKEN (account/workspace token) or RAILWAY_PROJECT_TOKEN
 *   RAILWAY_WEB_SERVICE_ID   id of the litehubs-web service
 *   RAILWAY_PROJECT_ID / RAILWAY_ENVIRONMENT_ID  injected by Railway
 *   CUSTOM_DOMAIN_CNAME_TARGET  fallback target when the Railway API isn't set
 */
import dns from "node:dns/promises";
import type { PoolClient } from "pg";
import { logger } from "../../config/logger";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
} from "../../utils/errors";
import { withTenantContext } from "../../utils/tenant-query";
import type { SetupContext } from "./company-setup.service";

type DomainStatus = "none" | "pending_dns" | "issuing_ssl" | "active" | "failed";
export type DnsRecord = { type: string; host: string; name: string; value: string; ok?: boolean };

type Row = {
  id: string;
  custom_domain: string | null;
  domain_status: DomainStatus;
  domain_provider_ids: Record<string, string>;
  domain_dns_records: DnsRecord[];
  domain_error: string | null;
  domain_checked_at: Date | null;
  domain_activated_at: Date | null;
};

const RAILWAY_GQL = "https://backboard.railway.com/graphql/v2";
const OWN_HOSTS = /(^|\.)(litehubs\.com|railway\.app|localhost)$/i;

function railwayAuth(): Record<string, string> | null {
  if (process.env.RAILWAY_API_TOKEN) return { Authorization: `Bearer ${process.env.RAILWAY_API_TOKEN}` };
  if (process.env.RAILWAY_PROJECT_TOKEN) return { "Project-Access-Token": process.env.RAILWAY_PROJECT_TOKEN };
  return null;
}
const railwayConfigured = () =>
  Boolean(railwayAuth() && process.env.RAILWAY_WEB_SERVICE_ID && process.env.RAILWAY_PROJECT_ID && process.env.RAILWAY_ENVIRONMENT_ID);
export const domainConnectionEnabled = () => railwayConfigured() || Boolean(process.env.CUSTOM_DOMAIN_CNAME_TARGET);

async function railway<T>(gql: string, variables: Record<string, unknown>): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15_000);
  try {
    const res = await fetch(RAILWAY_GQL, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(railwayAuth() ?? {}) },
      body: JSON.stringify({ query: gql, variables }),
      signal: ctrl.signal,
    });
    const json = (await res.json().catch(() => ({}))) as { data?: T; errors?: Array<{ message: string }> };
    if (json.errors?.length) throw new Error(json.errors.map((e) => e.message).join("; ").slice(0, 300));
    if (!res.ok) throw new Error(`Railway API ${res.status}`);
    return json.data as T;
  } finally {
    clearTimeout(timer);
  }
}

const STATUS_FULL =
  "status { dnsRecords { hostlabel fqdn recordType requiredValue } certificateStatus verificationDnsHost verificationToken }";
const STATUS_MIN = "status { dnsRecords { hostlabel fqdn recordType requiredValue } certificateStatus }";

type RailwayStatus = {
  dnsRecords?: Array<{ hostlabel?: string; fqdn?: string; recordType?: string; requiredValue?: string }>;
  verificationDnsHost?: string;
  verificationToken?: string;
};

// Some fields are not on every schema version: retry with the minimal selection.
async function railwayWithStatus<T>(build: (status: string) => string, variables: Record<string, unknown>): Promise<T> {
  try {
    return await railway<T>(build(STATUS_FULL), variables);
  } catch (error) {
    if (!/Cannot query field|verification/i.test((error as Error).message)) throw error;
    return railway<T>(build(STATUS_MIN), variables);
  }
}

function recordsFromRailway(domain: string, status?: RailwayStatus | null): DnsRecord[] {
  const records: DnsRecord[] = (status?.dnsRecords ?? [])
    .map((r) => ({
      type: String(r.recordType ?? "CNAME").replace(/^DNS_RECORD_TYPE_/, ""),
      host: r.fqdn ?? domain,
      name: r.hostlabel || "@",
      value: String(r.requiredValue ?? "").replace(/\.$/, ""),
    }))
    .filter((r) => r.value);
  if (status?.verificationDnsHost && status.verificationToken) {
    const fqdn = String(status.verificationDnsHost).replace(/\.$/, "");
    const apex = domain.replace(/^www\./, "");
    records.push({
      type: "TXT",
      host: fqdn,
      name: fqdn.endsWith(`.${apex}`) ? fqdn.slice(0, -(apex.length + 1)) : fqdn,
      value: status.verificationToken,
    });
  }
  return records;
}

async function providerCreate(domain: string): Promise<{ providerId: string | null; records: DnsRecord[] }> {
  if (railwayConfigured()) {
    const data = await railwayWithStatus<{ customDomainCreate?: { id?: string; status?: RailwayStatus } }>(
      (st) => `mutation($input: CustomDomainCreateInput!) { customDomainCreate(input: $input) { id domain ${st} } }`,
      {
        input: {
          domain,
          projectId: process.env.RAILWAY_PROJECT_ID,
          environmentId: process.env.RAILWAY_ENVIRONMENT_ID,
          serviceId: process.env.RAILWAY_WEB_SERVICE_ID,
        },
      },
    );
    const created = data?.customDomainCreate;
    return { providerId: created?.id ?? null, records: recordsFromRailway(domain, created?.status) };
  }
  const target = String(process.env.CUSTOM_DOMAIN_CNAME_TARGET ?? "").replace(/\.$/, "");
  const name = domain.startsWith("www.") ? "www" : "@";
  return { providerId: null, records: [{ type: "CNAME", host: domain, name, value: target }] };
}

async function providerStatus(providerId: string): Promise<RailwayStatus | null> {
  if (!railwayConfigured()) return null;
  try {
    const data = await railwayWithStatus<{ customDomain?: { status?: RailwayStatus } }>(
      (st) => `query($id: String!, $projectId: String!) { customDomain(id: $id, projectId: $projectId) { id domain ${st} } }`,
      { id: providerId, projectId: process.env.RAILWAY_PROJECT_ID },
    );
    return data?.customDomain?.status ?? null;
  } catch (error) {
    logger.warn({ err: (error as Error).message }, "Custom domain status failed");
    return null;
  }
}

async function providerDelete(providerId: string): Promise<void> {
  if (!railwayConfigured()) return;
  try {
    await railway(`mutation($id: String!) { customDomainDelete(id: $id) }`, { id: providerId });
  } catch (error) {
    logger.warn({ err: (error as Error).message }, "Custom domain delete failed");
  }
}

const clean = (v: string) => v.toLowerCase().replace(/\.$/, "").replace(/^"|"$/g, "");

async function recordOk(record: DnsRecord): Promise<boolean> {
  try {
    if (record.type === "TXT") {
      const txt = (await dns.resolveTxt(record.host)).map((parts) => parts.join(""));
      return txt.some((value) => clean(value) === clean(record.value));
    }
    if (record.type === "CNAME") {
      const cname = await dns.resolveCname(record.host).catch(() => [] as string[]);
      if (cname.some((value) => clean(value) === clean(record.value))) return true;
      // Apex / flattened CNAME (Cloudflare, ALIAS): compare the resolved IPs.
      const [a, b] = await Promise.all([
        dns.resolve4(record.host).catch(() => [] as string[]),
        dns.resolve4(record.value).catch(() => [] as string[]),
      ]);
      return a.length > 0 && a.some((ip) => b.includes(ip));
    }
    return false;
  } catch {
    return false;
  }
}

async function httpsLive(domain: string): Promise<boolean> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8_000);
  try {
    const res = await fetch(`https://${domain}/`, { method: "GET", redirect: "manual", signal: ctrl.signal });
    // The answer must come from LiteHubs on Railway, not from the old host (WordPress…).
    const fromRailway = Boolean(res.headers.get("x-railway-request-id") || res.headers.get("x-railway-edge"))
      || /railway/i.test(res.headers.get("server") ?? "");
    return fromRailway && res.status < 500 && !res.headers.get("x-railway-fallback");
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function publicView(row: Row | null) {
  return {
    enabled: domainConnectionEnabled(),
    domain: row?.custom_domain ?? null,
    status: (row?.domain_status ?? "none") as DomainStatus,
    records: row?.domain_dns_records ?? [],
    error: row?.domain_error ?? null,
    checkedAt: row?.domain_checked_at ? new Date(row.domain_checked_at).toISOString() : null,
    activatedAt: row?.domain_activated_at ? new Date(row.domain_activated_at).toISOString() : null,
  };
}

async function loadRow(client: PoolClient, organizationId: string): Promise<Row | null> {
  const result = await client.query<Row>(
    `SELECT id, custom_domain, domain_status, domain_provider_ids, domain_dns_records,
            domain_error, domain_checked_at, domain_activated_at
       FROM organization_website_settings WHERE organization_id = $1 LIMIT 1`,
    [organizationId],
  );
  return result.rows[0] ?? null;
}

function requireOwner(context: SetupContext) {
  if (!context.isOwner) throw new ForbiddenError("Only the owner can connect the website domain");
}

export async function getWebsiteDomain(context: SetupContext) {
  return withTenantContext(context, async (client) => publicView(await loadRow(client, context.organizationId)));
}

/** Registers the saved domain (and its www alias) on the web service and returns the DNS records. */
export async function connectWebsiteDomain(context: SetupContext) {
  requireOwner(context);
  if (!domainConnectionEnabled())
    throw new ServiceUnavailableError("Domain connection isn't configured yet. Please contact LiteHubs.");
  const row = await withTenantContext(context, (client) => loadRow(client, context.organizationId));
  if (!row) throw new NotFoundError("Create the website first");
  const domain = row.custom_domain?.replace(/^www\./, "") ?? "";
  if (!domain) throw new BadRequestError("Save a domain in the website settings first");
  if (OWN_HOSTS.test(domain)) throw new BadRequestError("This domain can't be used. Use a domain you own.");

  // A different domain was connected before: release it on the web service.
  for (const [host, id] of Object.entries(row.domain_provider_ids ?? {})) {
    if (host !== domain && host !== `www.${domain}`) await providerDelete(id);
  }

  const providerIds: Record<string, string> = {};
  const records: DnsRecord[] = [];
  for (const host of [domain, `www.${domain}`]) {
    const existing = row.domain_provider_ids?.[host];
    if (existing) {
      providerIds[host] = existing;
      const status = await providerStatus(existing);
      records.push(...(status ? recordsFromRailway(host, status) : row.domain_dns_records.filter((r) => r.host === host || r.host.endsWith(`.${host}`))));
      continue;
    }
    try {
      const created = await providerCreate(host);
      if (created.providerId) providerIds[host] = created.providerId;
      records.push(...created.records);
    } catch (error) {
      const message = (error as Error).message;
      logger.error({ err: message, host }, "Custom domain create failed");
      if (/already|exists|taken/i.test(message))
        throw new ConflictError(`${host} is already connected on LiteHubs. Contact LiteHubs if it is yours.`);
      throw new ServiceUnavailableError("We couldn't register this domain right now. Please try again in a few minutes.");
    }
  }
  // Same TXT can be returned twice (apex and www share the verification host).
  const unique = records.filter((r, i, all) => all.findIndex((x) => x.type === r.type && x.host === r.host && x.value === r.value) === i);

  return withTenantContext(context, async (client) => {
    await client.query(
      `UPDATE organization_website_settings
          SET domain_status = 'pending_dns', domain_provider_ids = $2::jsonb, domain_dns_records = $3::jsonb,
              domain_error = NULL, domain_checked_at = NULL
        WHERE id = $1`,
      [row.id, JSON.stringify(providerIds), JSON.stringify(unique)],
    );
    return publicView(await loadRow(client, context.organizationId));
  });
}

/** Re-reads Railway's records, checks DNS then HTTPS, and stores the result. */
export async function checkWebsiteDomain(context: SetupContext) {
  const row = await withTenantContext(context, (client) => loadRow(client, context.organizationId));
  if (!row?.custom_domain || row.domain_status === "none") throw new BadRequestError("Connect the domain first");
  const domain = row.custom_domain.replace(/^www\./, "");

  let records = row.domain_dns_records ?? [];
  const fresh: DnsRecord[] = [];
  for (const [host, id] of Object.entries(row.domain_provider_ids ?? {})) {
    const status = await providerStatus(id);
    if (status) fresh.push(...recordsFromRailway(host, status));
  }
  if (fresh.length)
    records = fresh.filter((r, i, all) => all.findIndex((x) => x.type === r.type && x.host === r.host && x.value === r.value) === i);

  // Domains set up by hand before this feature (no records stored): just confirm HTTPS.
  if (!records.length) {
    const live = await httpsLive(domain);
    return withTenantContext(context, async (client) => {
      await client.query(
        `UPDATE organization_website_settings SET domain_status = $2, domain_checked_at = now() WHERE id = $1`,
        [row.id, live ? "active" : "none"],
      );
      return publicView(await loadRow(client, context.organizationId));
    });
  }

  const results = await Promise.all(records.map(recordOk));
  // The apex records decide; www may lag behind without blocking the site.
  const apexOk = records.length > 0 && records.every((r, i) => results[i] || r.host === `www.${domain}`);
  let next: DomainStatus = "pending_dns";
  if (apexOk) next = row.domain_status === "active" || (await httpsLive(domain)) ? "active" : "issuing_ssl";

  return withTenantContext(context, async (client) => {
    await client.query(
      `UPDATE organization_website_settings
          SET domain_status = $2, domain_dns_records = $3::jsonb, domain_error = NULL, domain_checked_at = now(),
              domain_activated_at = CASE WHEN $2 = 'active' THEN COALESCE(domain_activated_at, now()) ELSE domain_activated_at END
        WHERE id = $1`,
      [row.id, next, JSON.stringify(records.map((r, i) => ({ ...r, ok: results[i] })))],
    );
    return publicView(await loadRow(client, context.organizationId));
  });
}
