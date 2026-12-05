"use client";

/**
 * "Portefeuille" — the owner's control centre for a holding company:
 * brands and their live status, domains / hosting / paid services with
 * renewal dates and costs, legal obligations (LLC…) with checklists, and SEO
 * audits of every website. Owner only.
 */
import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle, Briefcase, CalendarClock, Check, CheckCircle2, CircleDollarSign, ExternalLink, Gauge, Globe2,
  Landmark, Pencil, Plus, RefreshCw, Search, Trash2, X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { Field, Input, Textarea } from "@/components/ui/input";
import { ErrorState, SkeletonCard } from "@/components/ui/states";
import { del, get, orgUrl, patch, post } from "@/lib/api";
import { useLanguage } from "@/providers/language-provider";

type Brand = {
  id: string; name: string; kind: string; status: string; websiteUrl: string | null; description: string | null;
  color: string | null; notes: string | null; uptimeStatus: "unknown" | "up" | "down"; uptimeHttp: number | null;
  uptimeMs: number | null; uptimeCheckedAt: string | null;
};
type Service = {
  id: string; brandId: string | null; category: string; name: string; provider: string | null; accountHint: string | null;
  url: string | null; costAmount: number | null; currency: string; billingCycle: string; renewalDate: string | null;
  autoRenew: boolean; status: string; notes: string | null;
};
type ChecklistItem = { label: string; done: boolean };
type Obligation = {
  id: string; brandId: string | null; title: string; category: string; jurisdiction: string | null; dueDate: string | null;
  recurrence: string; status: "todo" | "done"; checklist: ChecklistItem[]; linkUrl: string | null; notes: string | null;
};
type Audit = { id: string; brandId: string | null; url: string; score: number; checks: { key: string; ok: boolean; detail: string }[]; createdAt: string };
type Summary = { brands: Brand[]; services: Service[]; obligations: Obligation[]; audits: Audit[]; costs: Record<string, { monthly: number; yearly: number }> };
type Tab = "overview" | "brands" | "services" | "legal" | "seo";
type EditItem = { id?: string; checklist?: ChecklistItem[] } & Record<string, unknown>;

const sel = "h-9 w-full rounded-md border border-border-strong bg-surface-1 px-3 text-sm text-ink";
const daysUntil = (d: string | null) => (d ? Math.round((new Date(`${d}T00:00:00`).getTime() - new Date(new Date().toDateString()).getTime()) / 86_400_000) : null);
const money = (n: number, cur: string) => `${n.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${cur}`;

export function PortfolioArea({ orgSlug }: { orgSlug: string }) {
  const { locale } = useLanguage();
  const fr = locale === "fr";
  const T = (a: string, b: string) => (fr ? a : b);
  const qc = useQueryClient();
  const key = ["portfolio", orgSlug];
  const data = useQuery({ queryKey: key, queryFn: () => get<Summary>(orgUrl(orgSlug, "portfolio")) });
  const refresh = () => qc.invalidateQueries({ queryKey: key });
  const [tab, setTab] = useState<Tab>("overview");
  const [editing, setEditing] = useState<{ kind: "brand" | "service" | "obligation"; item: EditItem | null } | null>(null);

  const call = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => refresh(),
    onError: (e: Error) => toast.error(e.message),
  });
  const checkAll = useMutation({
    mutationFn: () => post<Summary>(orgUrl(orgSlug, "portfolio/brands/check")),
    onSuccess: (s) => qc.setQueryData(key, s),
    onError: (e: Error) => toast.error(e.message),
  });

  if (data.isPending) return <SkeletonCard rows={6} />;
  if (data.isError || !data.data) return <ErrorState description={(data.error as Error)?.message} onRetry={() => data.refetch()} />;
  const s = data.data;
  const brandName = (id: string | null) => s.brands.find((b) => b.id === id)?.name ?? "—";

  const tabs: [Tab, string, ReactNode][] = [
    ["overview", T("Vue d’ensemble", "Overview"), <Gauge key="o" />],
    ["brands", T("Marques", "Brands"), <Briefcase key="b" />],
    ["services", T("Domaines & services", "Domains & services"), <Globe2 key="s" />],
    ["legal", T("Juridique & LLC", "Legal & LLC"), <Landmark key="l" />],
    ["seo", "SEO", <Search key="q" />],
  ];

  async function removeItem(path: string, title: string) {
    if (!(await confirmDialog({ title, tone: "danger", confirmLabel: T("Supprimer", "Delete") }))) return;
    call.mutate(() => del(orgUrl(orgSlug, path)));
  }

  return (
    <main className="mx-auto max-w-[1400px] space-y-5 p-4 sm:p-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">{T("Portefeuille", "Portfolio")}</h1>
          <p className="mt-1 text-sm text-ink-secondary">
            {T("Toutes vos marques, domaines, services, obligations légales et le SEO de vos sites, au même endroit.", "All your brands, domains, services, legal obligations and website SEO in one place.")}
          </p>
        </div>
      </header>

      <nav className="flex gap-1 overflow-x-auto rounded-xl border border-border bg-surface-1 p-1">
        {tabs.map(([k, label, icon]) => (
          <button key={k} type="button" onClick={() => setTab(k)}
            className={`flex h-9 shrink-0 items-center gap-2 rounded-lg px-3 text-sm font-medium [&_svg]:size-4 ${tab === k ? "bg-brand text-brand-ink" : "text-ink-secondary hover:bg-surface-2"}`}>
            {icon}{label}
          </button>
        ))}
      </nav>

      {tab === "overview" && <Overview s={s} T={T} brandName={brandName} onTab={setTab} />}

      {tab === "brands" && (
        <Section title={T("Marques et produits", "Brands and products")} T={T}
          actions={<>
            <Button size="sm" variant="secondary" loading={checkAll.isPending} onClick={() => checkAll.mutate()}><RefreshCw />{T("Vérifier les sites", "Check websites")}</Button>
            <Button size="sm" onClick={() => setEditing({ kind: "brand", item: null })}><Plus />{T("Ajouter", "Add")}</Button>
          </>}>
          {s.brands.length === 0 ? <Empty text={T("Ajoutez LiteHubs, LiteEvent, GoBrendy, Congo Omega…", "Add your brands…")} /> : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {s.brands.map((b) => (
                <article key={b.id} className="rounded-xl border border-border bg-surface-1 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 font-semibold text-ink">
                        <span className="size-2.5 rounded-full" style={{ background: b.color ?? "var(--brand)" }} />{b.name}
                      </p>
                      <p className="mt-0.5 text-xs text-ink-muted">{b.kind} · {b.status}</p>
                    </div>
                    <Uptime b={b} T={T} />
                  </div>
                  {b.description && <p className="mt-2 line-clamp-3 text-sm text-ink-secondary">{b.description}</p>}
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                    {b.websiteUrl && <a href={b.websiteUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-brand hover:underline">{b.websiteUrl.replace(/^https?:\/\//, "")}<ExternalLink className="size-3" /></a>}
                    <span className="text-ink-muted">· {s.services.filter((x) => x.brandId === b.id).length} {T("services", "services")}</span>
                  </div>
                  <Row onEdit={() => setEditing({ kind: "brand", item: b  as unknown as EditItem })} onDelete={() => removeItem(`portfolio/brands/${b.id}`, T(`Supprimer ${b.name} ?`, `Delete ${b.name}?`))} T={T} />
                </article>
              ))}
            </div>
          )}
        </Section>
      )}

      {tab === "services" && (
        <Section title={T("Domaines, hébergement et abonnements", "Domains, hosting and subscriptions")} T={T}
          actions={<Button size="sm" onClick={() => setEditing({ kind: "service", item: null })}><Plus />{T("Ajouter", "Add")}</Button>}>
          {s.services.length === 0 ? <Empty text={T("Ajoutez vos domaines, Railway, Hostinger, Cloudflare, Stripe, ElevenLabs…", "Add your domains and services…")} /> : (
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full min-w-[820px] text-sm">
                <thead className="bg-surface-2 text-left text-xs text-ink-secondary">
                  <tr>{[T("Service", "Service"), T("Marque", "Brand"), T("Coût", "Cost"), T("Renouvellement", "Renewal"), T("Compte", "Account"), ""].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {s.services.map((x) => {
                    const d = daysUntil(x.renewalDate);
                    return (
                      <tr key={x.id} className="border-t border-border">
                        <td className="px-3 py-2">
                          <p className="font-medium text-ink">{x.name}</p>
                          <p className="text-xs text-ink-muted">{x.category}{x.provider ? ` · ${x.provider}` : ""}{x.status !== "active" ? ` · ${x.status}` : ""}</p>
                        </td>
                        <td className="px-3 py-2 text-ink-secondary">{brandName(x.brandId)}</td>
                        <td className="px-3 py-2 text-ink-secondary">{x.costAmount != null ? `${money(x.costAmount, x.currency)} / ${x.billingCycle}` : x.billingCycle}</td>
                        <td className="px-3 py-2">
                          {x.renewalDate ? (
                            <span className={d != null && d <= 7 ? "font-semibold text-critical" : d != null && d <= 30 ? "font-semibold text-amber-600" : "text-ink-secondary"}>
                              {x.renewalDate} {d != null && <span className="text-xs">({d >= 0 ? `J-${d}` : T(`${-d} j de retard`, `${-d}d late`)})</span>}
                            </span>
                          ) : <span className="text-ink-muted">—</span>}
                          <p className="text-xs text-ink-muted">{x.autoRenew ? T("auto", "auto") : T("à payer", "manual")}</p>
                        </td>
                        <td className="max-w-[200px] truncate px-3 py-2 text-xs text-ink-secondary">{x.accountHint ?? "—"}</td>
                        <td className="px-3 py-2">
                          <div className="flex justify-end gap-1">
                            {x.renewalDate && (x.billingCycle === "monthly" || x.billingCycle === "yearly") && (
                              <Button size="sm" variant="ghost" title={T("Marquer comme renouvelé", "Mark renewed")} onClick={() => call.mutate(() => post(orgUrl(orgSlug, `portfolio/services/${x.id}/renew`)))}><Check /></Button>
                            )}
                            {x.url && <a href={x.url} target="_blank" rel="noreferrer" className="grid size-8 place-items-center rounded-md text-ink-secondary hover:bg-surface-2"><ExternalLink className="size-4" /></a>}
                            <Button size="sm" variant="ghost" onClick={() => setEditing({ kind: "service", item: x  as unknown as EditItem })}><Pencil /></Button>
                            <Button size="sm" variant="ghost" onClick={() => removeItem(`portfolio/services/${x.id}`, T(`Supprimer ${x.name} ?`, `Delete ${x.name}?`))}><Trash2 /></Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-xs text-ink-muted">{T("Rappels automatiques par e-mail 30, 7 et 1 jour(s) avant chaque renouvellement. Ne notez jamais de mot de passe ici.", "Automatic e-mail reminders 30, 7 and 1 day(s) before each renewal. Never store passwords here.")}</p>
        </Section>
      )}

      {tab === "legal" && (
        <Section title={T("Obligations légales (LLC, impôts, licences…)", "Legal obligations (LLC, taxes, licences…)")} T={T}
          actions={<Button size="sm" onClick={() => setEditing({ kind: "obligation", item: null })}><Plus />{T("Ajouter", "Add")}</Button>}>
          {s.obligations.length === 0 ? <Empty text={T("Ex. : rapport annuel de la LLC au Colorado, agent enregistré, déclaration d’impôts…", "E.g. LLC annual report, registered agent, tax filing…")} /> : (
            <div className="grid gap-3 lg:grid-cols-2">
              {s.obligations.map((o) => {
                const d = daysUntil(o.dueDate);
                const done = o.checklist.filter((c) => c.done).length;
                return (
                  <article key={o.id} className={`rounded-xl border p-4 ${o.status === "done" ? "border-border bg-surface-2 opacity-70" : d != null && d < 0 ? "border-critical/50 bg-critical/5" : "border-border bg-surface-1"}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-ink">{o.title}</p>
                        <p className="text-xs text-ink-muted">{o.category}{o.jurisdiction ? ` · ${o.jurisdiction}` : ""}{o.recurrence !== "none" ? ` · ${o.recurrence}` : ""}{o.brandId ? ` · ${brandName(o.brandId)}` : ""}</p>
                      </div>
                      <span className={`shrink-0 text-sm font-semibold ${o.status === "done" ? "text-emerald-700" : d != null && d <= 7 ? "text-critical" : "text-ink-secondary"}`}>
                        {o.status === "done" ? T("Fait", "Done") : o.dueDate ? `${o.dueDate}${d != null ? ` · ${d >= 0 ? `J-${d}` : T(`retard ${-d} j`, `${-d}d late`)}` : ""}` : "—"}
                      </span>
                    </div>
                    {o.checklist.length > 0 && (
                      <ul className="mt-3 space-y-1.5">
                        {o.checklist.map((c, i) => (
                          <li key={i}>
                            <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-secondary">
                              <input type="checkbox" checked={c.done}
                                onChange={() => call.mutate(() => patch(orgUrl(orgSlug, `portfolio/obligations/${o.id}`), { checklist: o.checklist.map((x, j) => (j === i ? { ...x, done: !x.done } : x)) }))} />
                              <span className={c.done ? "line-through" : ""}>{c.label}</span>
                            </label>
                          </li>
                        ))}
                        <li className="text-xs text-ink-muted">{done}/{o.checklist.length}</li>
                      </ul>
                    )}
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {o.status === "todo" && (
                        <Button size="sm" variant="secondary" onClick={() => call.mutate(() => post(orgUrl(orgSlug, `portfolio/obligations/${o.id}/complete`)))}>
                          <CheckCircle2 />{o.recurrence !== "none" ? T("Fait — prochaine échéance", "Done — next due date") : T("Marquer fait", "Mark done")}
                        </Button>
                      )}
                      {o.linkUrl && <a href={o.linkUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-brand hover:underline">{T("Lien officiel", "Official link")}<ExternalLink className="size-3" /></a>}
                    </div>
                    <Row onEdit={() => setEditing({ kind: "obligation", item: o  as unknown as EditItem })} onDelete={() => removeItem(`portfolio/obligations/${o.id}`, T(`Supprimer « ${o.title} » ?`, `Delete “${o.title}”?`))} T={T} />
                  </article>
                );
              })}
            </div>
          )}
        </Section>
      )}

      {tab === "seo" && <SeoTab s={s} orgSlug={orgSlug} T={T} onDone={refresh} brandName={brandName} />}

      {editing && (
        <Editor kind={editing.kind} item={editing.item} brands={s.brands} T={T} orgSlug={orgSlug}
          onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refresh(); toast.success(T("Enregistré", "Saved")); }} />
      )}
    </main>
  );
}

/* ----------------------------------------------------------- overview -- */

function Overview({ s, T, brandName, onTab }: { s: Summary; T: (a: string, b: string) => string; brandName: (id: string | null) => string; onTab: (t: Tab) => void }) {
  const upcoming = useMemo(() => {
    const items: { date: string; label: string; sub: string; tab: Tab }[] = [];
    for (const x of s.services) if (x.renewalDate && x.status !== "cancelled") items.push({ date: x.renewalDate, label: x.name, sub: `${T("Renouvellement", "Renewal")}${x.costAmount != null ? ` · ${money(x.costAmount, x.currency)}` : ""}`, tab: "services" });
    for (const o of s.obligations) if (o.dueDate && o.status === "todo") items.push({ date: o.dueDate, label: o.title, sub: T("Obligation légale", "Legal obligation"), tab: "legal" });
    return items.filter((i) => (daysUntil(i.date) ?? 999) <= 60).sort((a, b) => a.date.localeCompare(b.date));
  }, [s, T]);
  const down = s.brands.filter((b) => b.uptimeStatus === "down");
  const avgSeo = s.audits.length ? Math.round(s.audits.reduce((n, a) => n + a.score, 0) / s.audits.length) : null;

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric icon={<Briefcase />} label={T("Marques", "Brands")} value={String(s.brands.length)} sub={down.length ? T(`${down.length} site(s) hors ligne`, `${down.length} site(s) down`) : T("Tous les sites en ligne", "All sites up")} bad={down.length > 0} />
        <Metric icon={<CircleDollarSign />} label={T("Coûts mensuels", "Monthly costs")}
          value={Object.entries(s.costs).map(([c, v]) => money(v.monthly, c)).join(" · ") || "—"}
          sub={Object.entries(s.costs).map(([c, v]) => `${money(v.yearly, c)} / ${T("an", "yr")}`).join(" · ") || T("Ajoutez les coûts de vos services", "Add service costs")} />
        <Metric icon={<CalendarClock />} label={T("Échéances (60 j)", "Due (60 days)")} value={String(upcoming.length)} sub={upcoming[0] ? `${upcoming[0].label} · ${upcoming[0].date}` : T("Rien à venir", "Nothing coming")} bad={upcoming.some((u) => (daysUntil(u.date) ?? 99) <= 7)} />
        <Metric icon={<Search />} label={T("Score SEO moyen", "Average SEO score")} value={avgSeo != null ? `${avgSeo}/100` : "—"} sub={T(`${s.audits.length} site(s) analysé(s)`, `${s.audits.length} site(s) audited`)} bad={avgSeo != null && avgSeo < 60} />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-border bg-surface-1 p-4">
          <p className="mb-3 font-semibold text-ink">{T("Prochaines échéances", "Upcoming deadlines")}</p>
          {upcoming.length === 0 ? <p className="text-sm text-ink-muted">{T("Aucune échéance dans les 60 prochains jours.", "Nothing due in the next 60 days.")}</p> : (
            <ul className="divide-y divide-border">
              {upcoming.slice(0, 12).map((u, i) => {
                const d = daysUntil(u.date) ?? 0;
                return (
                  <li key={i} className="flex cursor-pointer items-center justify-between gap-3 py-2 text-sm" onClick={() => onTab(u.tab)}>
                    <span className="min-w-0"><span className="block truncate font-medium text-ink">{u.label}</span><span className="text-xs text-ink-muted">{u.sub}</span></span>
                    <span className={`shrink-0 text-xs font-semibold ${d < 0 || d <= 7 ? "text-critical" : d <= 30 ? "text-amber-600" : "text-ink-secondary"}`}>{u.date} · {d >= 0 ? `J-${d}` : T(`retard ${-d} j`, `${-d}d late`)}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <div className="rounded-xl border border-border bg-surface-1 p-4">
          <p className="mb-3 font-semibold text-ink">{T("Sites et SEO", "Websites and SEO")}</p>
          {s.brands.length === 0 ? <p className="text-sm text-ink-muted">{T("Ajoutez vos marques pour suivre leurs sites.", "Add brands to follow their websites.")}</p> : (
            <ul className="divide-y divide-border">
              {s.brands.map((b) => {
                const audit = s.audits.find((a) => a.brandId === b.id || (b.websiteUrl && a.url.startsWith(b.websiteUrl.replace(/\/$/, ""))));
                return (
                  <li key={b.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span className="font-medium text-ink">{b.name} <span className="text-xs font-normal text-ink-muted">{brandName(null) && b.websiteUrl?.replace(/^https?:\/\//, "")}</span></span>
                    <span className="flex items-center gap-3"><Uptime b={b} T={T} />{audit && <span className={`text-xs font-semibold ${audit.score >= 80 ? "text-emerald-700" : audit.score >= 60 ? "text-amber-600" : "text-critical"}`}>SEO {audit.score}</span>}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- SEO -- */

const SEO_LABEL: Record<string, [string, string, string]> = {
  reachable: ["Site accessible", "Reachable", "Le site doit répondre sans erreur."],
  https: ["HTTPS", "HTTPS", "Le site doit être servi en https://."],
  indexable: ["Indexable par Google", "Indexable", "Retirer la balise noindex."],
  title: ["Titre (15–65 caractères)", "Title (15–65 chars)", "Écrire un titre clair avec le mot-clé principal."],
  description: ["Description (70–160 caractères)", "Description (70–160 chars)", "Ajouter une meta description qui donne envie de cliquer."],
  h1: ["Un seul titre H1", "Exactly one H1", "Garder un seul titre principal H1 par page."],
  lang: ["Langue déclarée", "Language declared", "Ajouter lang=\"fr\" ou \"en\" sur la balise html."],
  viewport: ["Adapté au mobile", "Mobile viewport", "Ajouter la balise meta viewport."],
  canonical: ["URL canonique", "Canonical URL", "Ajouter un lien canonical."],
  open_graph: ["Aperçu réseaux sociaux", "Social preview", "Ajouter og:title et og:image."],
  structured_data: ["Données structurées", "Structured data", "Ajouter un bloc JSON-LD (Organization, Product…)."],
  robots_txt: ["robots.txt", "robots.txt", "Publier un fichier /robots.txt."],
  sitemap: ["Sitemap", "Sitemap", "Publier /sitemap.xml et le déclarer dans robots.txt."],
  image_alt: ["Images avec texte alternatif", "Image alt text", "Décrire chaque image avec un attribut alt."],
  speed: ["Réponse rapide (< 1,5 s)", "Fast response (< 1.5 s)", "Alléger la page ou activer le cache."],
};

function SeoTab({ s, orgSlug, T, onDone, brandName }: { s: Summary; orgSlug: string; T: (a: string, b: string) => string; onDone: () => void; brandName: (id: string | null) => string }) {
  const [url, setUrl] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const run = useMutation({
    mutationFn: (body: { url: string; brandId?: string | null }) => post<Audit>(orgUrl(orgSlug, "portfolio/seo"), body),
    onSuccess: (a) => { onDone(); setOpen(a.url); toast.success(`SEO ${a.score}/100`); },
    onError: (e: Error) => toast.error(e.message),
  });
  const sites = s.brands.filter((b) => b.websiteUrl);
  return (
    <Section title={T("SEO de tous les sites", "SEO of every website")} T={T}>
      <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (url.trim()) run.mutate({ url: url.trim() }); }}>
        <Input className="max-w-md" placeholder="https://lakenah.com" value={url} onChange={(e) => setUrl(e.target.value)} />
        <Button type="submit" loading={run.isPending && run.variables?.url === url.trim()}><Search />{T("Analyser", "Audit")}</Button>
        {sites.length > 0 && (
          <Button type="button" variant="secondary" loading={run.isPending}
            onClick={async () => { for (const b of sites) await run.mutateAsync({ url: b.websiteUrl!, brandId: b.id }).catch(() => undefined); }}>
            <RefreshCw />{T("Analyser tous mes sites", "Audit all my sites")}
          </Button>
        )}
      </form>
      {s.audits.length === 0 ? <Empty text={T("Lancez une analyse pour voir la note SEO et les corrections à faire.", "Run an audit to see the SEO score and fixes.")} /> : (
        <div className="space-y-3">
          {s.audits.map((a) => (
            <article key={a.id} className="rounded-xl border border-border bg-surface-1 p-4">
              <button type="button" className="flex w-full items-center justify-between gap-3 text-left" onClick={() => setOpen(open === a.url ? null : a.url)}>
                <span className="min-w-0">
                  <span className="block truncate font-semibold text-ink">{a.url}</span>
                  <span className="text-xs text-ink-muted">{a.brandId ? `${brandName(a.brandId)} · ` : ""}{new Date(a.createdAt).toLocaleString()} · {a.checks.filter((c) => !c.ok).length} {T("à corriger", "to fix")}</span>
                </span>
                <span className={`shrink-0 text-2xl font-bold ${a.score >= 80 ? "text-emerald-700" : a.score >= 60 ? "text-amber-600" : "text-critical"}`}>{a.score}</span>
              </button>
              {open === a.url && (
                <ul className="mt-3 divide-y divide-border">
                  {a.checks.map((c) => (
                    <li key={c.key} className="flex items-start gap-3 py-2 text-sm">
                      {c.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />}
                      <span className="min-w-0 flex-1">
                        <span className="font-medium text-ink">{T(SEO_LABEL[c.key]?.[0] ?? c.key, SEO_LABEL[c.key]?.[1] ?? c.key)}</span>
                        <span className="block truncate text-xs text-ink-muted">{c.detail}</span>
                        {!c.ok && SEO_LABEL[c.key] && <span className="block text-xs text-amber-700">→ {SEO_LABEL[c.key]![2]}</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          ))}
        </div>
      )}
    </Section>
  );
}

/* ------------------------------------------------------------- editor -- */

function Editor({ kind, item, brands, T, orgSlug, onClose, onSaved }: {
  kind: "brand" | "service" | "obligation"; item: EditItem | null; brands: Brand[];
  T: (a: string, b: string) => string; orgSlug: string; onClose: () => void; onSaved: () => void;
}) {
  const [f, setF] = useState<Record<string, unknown>>(() => ({ ...(item ?? {}) }));
  const [checklist, setChecklist] = useState<string>(() => (item?.checklist ?? []).map((c) => c.label).join("\n"));
  const set = (k: string, v: unknown) => setF((cur) => ({ ...cur, [k]: v }));
  const str = (k: string) => (f[k] as string | null | undefined) ?? "";
  const path = kind === "brand" ? "brands" : kind === "service" ? "services" : "obligations";
  const save = useMutation({
    mutationFn: () => {
      const pick = (keys: string[]) => Object.fromEntries(keys.map((k) => [k, f[k] === "" ? null : f[k]]).filter(([, v]) => v !== undefined));
      let body: Record<string, unknown>;
      if (kind === "brand") body = pick(["name", "kind", "status", "websiteUrl", "description", "color", "notes"]);
      else if (kind === "service") body = { ...pick(["brandId", "category", "name", "provider", "accountHint", "url", "currency", "billingCycle", "renewalDate", "autoRenew", "status", "notes"]), costAmount: f.costAmount === "" || f.costAmount == null ? null : Number(f.costAmount) };
      else {
        const old = item?.checklist ?? [];
        body = { ...pick(["brandId", "title", "category", "jurisdiction", "dueDate", "recurrence", "linkUrl", "notes"]),
          checklist: checklist.split("\n").map((l) => l.trim()).filter(Boolean).map((label) => ({ label, done: old.find((o) => o.label === label)?.done ?? false })) };
      }
      return item?.id ? patch(orgUrl(orgSlug, `portfolio/${path}/${item.id}`), body) : post(orgUrl(orgSlug, `portfolio/${path}`), body);
    },
    onSuccess: onSaved,
    onError: (e: Error) => toast.error(e.message),
  });
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate(); };
  const title = kind === "brand" ? T("Marque", "Brand") : kind === "service" ? T("Domaine ou service", "Domain or service") : T("Obligation légale", "Legal obligation");
  const brandSelect = (
    <Field label={T("Marque concernée", "Brand")}>
      <select className={sel} value={str("brandId")} onChange={(e) => set("brandId", e.target.value || null)}>
        <option value="">{T("Lakenah (général)", "General")}</option>
        {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
      </select>
    </Field>
  );

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onClick={onClose}>
      <form onSubmit={submit} onClick={(e) => e.stopPropagation()} className="max-h-[90dvh] w-full max-w-xl space-y-3 overflow-y-auto rounded-2xl bg-surface-1 p-5 shadow-xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-ink">{item?.id ? T("Modifier", "Edit") : T("Ajouter", "Add")} · {title}</h2>
          <button type="button" onClick={onClose} className="grid size-8 place-items-center rounded-md hover:bg-surface-2"><X className="size-4" /></button>
        </div>

        {kind === "brand" && (<>
          <Field label={T("Nom", "Name")} required><Input required value={str("name")} onChange={(e) => set("name", e.target.value)} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={T("Type", "Type")}><select className={sel} value={str("kind") || "software"} onChange={(e) => set("kind", e.target.value)}>
              {[["software", T("Logiciel", "Software")], ["business", T("Entreprise", "Business")], ["website", T("Site web", "Website")], ["other", T("Autre", "Other")]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
            <Field label={T("Statut", "Status")}><select className={sel} value={str("status") || "active"} onChange={(e) => set("status", e.target.value)}>
              {[["active", T("Actif", "Active")], ["beta", "Bêta"], ["planned", T("Prévu", "Planned")], ["paused", T("En pause", "Paused")], ["closed", T("Fermé", "Closed")]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
          </div>
          <Field label={T("Site web", "Website")}><Input placeholder="https://" value={str("websiteUrl")} onChange={(e) => set("websiteUrl", e.target.value)} /></Field>
          <Field label={T("Description", "Description")}><Textarea value={str("description")} onChange={(e) => set("description", e.target.value)} /></Field>
          <Field label={T("Couleur", "Color")}><Input type="color" className="h-9 w-20 p-1" value={str("color") || "#1e3a8a"} onChange={(e) => set("color", e.target.value)} /></Field>
          <Field label={T("Notes", "Notes")}><Textarea value={str("notes")} onChange={(e) => set("notes", e.target.value)} /></Field>
        </>)}

        {kind === "service" && (<>
          <Field label={T("Nom", "Name")} required hint={T("Ex. : lakenah.com, Railway LiteHubs, ElevenLabs Creator", "E.g. lakenah.com, Railway, ElevenLabs")}><Input required value={str("name")} onChange={(e) => set("name", e.target.value)} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={T("Catégorie", "Category")}><select className={sel} value={str("category") || "saas"} onChange={(e) => set("category", e.target.value)}>
              {[["domain", T("Domaine", "Domain")], ["hosting", T("Hébergement", "Hosting")], ["email", "E-mail"], ["saas", T("Logiciel / SaaS", "Software / SaaS")], ["ai", "IA"], ["payment", T("Paiement", "Payment")], ["app_store", "App Store / Play"], ["legal", T("Juridique", "Legal")], ["other", T("Autre", "Other")]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
            <Field label={T("Fournisseur", "Provider")}><Input placeholder="Hostinger, Railway…" value={str("provider")} onChange={(e) => set("provider", e.target.value)} /></Field>
          </div>
          {brandSelect}
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={T("Coût", "Cost")}><Input type="number" step="0.01" min="0" value={(f.costAmount as number | string | null | undefined) ?? ""} onChange={(e) => set("costAmount", e.target.value)} /></Field>
            <Field label={T("Devise", "Currency")}><Input maxLength={3} value={str("currency") || "USD"} onChange={(e) => set("currency", e.target.value.toUpperCase())} /></Field>
            <Field label={T("Facturation", "Billing")}><select className={sel} value={str("billingCycle") || "monthly"} onChange={(e) => set("billingCycle", e.target.value)}>
              {[["monthly", T("Mensuel", "Monthly")], ["yearly", T("Annuel", "Yearly")], ["usage", T("À l’usage", "Usage")], ["one_time", T("Une fois", "One time")], ["free", T("Gratuit", "Free")]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={T("Date de renouvellement", "Renewal date")}><Input type="date" value={str("renewalDate")} onChange={(e) => set("renewalDate", e.target.value)} /></Field>
            <Field label={T("Statut", "Status")}><select className={sel} value={str("status") || "active"} onChange={(e) => set("status", e.target.value)}>
              {[["active", T("Actif", "Active")], ["trial", T("Essai", "Trial")], ["cancelled", T("Résilié", "Cancelled")]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
          </div>
          <label className="flex items-center gap-2 text-sm text-ink-secondary"><input type="checkbox" checked={f.autoRenew !== false} onChange={(e) => set("autoRenew", e.target.checked)} />{T("Renouvellement automatique", "Auto-renew")}</label>
          <Field label={T("Compte utilisé (jamais de mot de passe)", "Account used (never a password)")}><Input placeholder="admin@lakenah.com · Google" value={str("accountHint")} onChange={(e) => set("accountHint", e.target.value)} /></Field>
          <Field label={T("Lien vers le tableau de bord", "Dashboard link")}><Input placeholder="https://" value={str("url")} onChange={(e) => set("url", e.target.value)} /></Field>
          <Field label={T("Notes", "Notes")}><Textarea value={str("notes")} onChange={(e) => set("notes", e.target.value)} /></Field>
        </>)}

        {kind === "obligation" && (<>
          <Field label={T("Titre", "Title")} required hint={T("Ex. : Rapport annuel Lakenah LLC (Colorado)", "E.g. LLC annual report")}><Input required value={str("title")} onChange={(e) => set("title", e.target.value)} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={T("Catégorie", "Category")}><select className={sel} value={str("category") || "llc"} onChange={(e) => set("category", e.target.value)}>
              {[["llc", "LLC"], ["tax", T("Impôts", "Taxes")], ["license", T("Licence", "License")], ["insurance", T("Assurance", "Insurance")], ["bank", T("Banque", "Bank")], ["contract", T("Contrat", "Contract")], ["other", T("Autre", "Other")]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
            <Field label={T("Juridiction", "Jurisdiction")}><Input placeholder="Colorado, IRS, RDC…" value={str("jurisdiction")} onChange={(e) => set("jurisdiction", e.target.value)} /></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={T("Échéance", "Due date")}><Input type="date" value={str("dueDate")} onChange={(e) => set("dueDate", e.target.value)} /></Field>
            <Field label={T("Répétition", "Repeats")}><select className={sel} value={str("recurrence") || "none"} onChange={(e) => set("recurrence", e.target.value)}>
              {[["none", T("Une fois", "Once")], ["monthly", T("Chaque mois", "Monthly")], ["quarterly", T("Chaque trimestre", "Quarterly")], ["yearly", T("Chaque année", "Yearly")]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
          </div>
          {brandSelect}
          <Field label={T("Checklist (une étape par ligne)", "Checklist (one step per line)")}><Textarea rows={5} value={checklist} onChange={(e) => setChecklist(e.target.value)} /></Field>
          <Field label={T("Lien officiel", "Official link")}><Input placeholder="https://" value={str("linkUrl")} onChange={(e) => set("linkUrl", e.target.value)} /></Field>
          <Field label={T("Notes", "Notes")}><Textarea value={str("notes")} onChange={(e) => set("notes", e.target.value)} /></Field>
        </>)}

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={onClose}>{T("Annuler", "Cancel")}</Button>
          <Button type="submit" loading={save.isPending}>{T("Enregistrer", "Save")}</Button>
        </div>
      </form>
    </div>
  );
}

/* ------------------------------------------------------------- pieces -- */

function Section({ title, actions, children, T: _T }: { title: string; actions?: ReactNode; children: ReactNode; T: (a: string, b: string) => string }) {
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-ink">{title}</h2>
        {actions && <div className="flex gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  );
}
function Empty({ text }: { text: string }) {
  return <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-ink-secondary">{text}</p>;
}
function Metric({ icon, label, value, sub, bad }: { icon: ReactNode; label: string; value: string; sub: string; bad?: boolean }) {
  return (
    <div className="rounded-xl border border-border bg-surface-1 p-4">
      <p className="flex items-center gap-2 text-xs font-medium text-ink-secondary [&_svg]:size-4">{icon}{label}</p>
      <p className="mt-2 truncate text-xl font-semibold text-ink">{value}</p>
      <p className={`mt-1 truncate text-xs ${bad ? "text-critical" : "text-ink-muted"}`}>{sub}</p>
    </div>
  );
}
function Uptime({ b, T }: { b: Brand; T: (a: string, b: string) => string }) {
  if (!b.websiteUrl) return null;
  const tone = b.uptimeStatus === "up" ? "bg-emerald-100 text-emerald-800" : b.uptimeStatus === "down" ? "bg-red-100 text-red-800" : "bg-surface-2 text-ink-secondary";
  const label = b.uptimeStatus === "up" ? T("En ligne", "Up") : b.uptimeStatus === "down" ? T("Hors ligne", "Down") : T("Non vérifié", "Unchecked");
  return <span title={b.uptimeCheckedAt ? new Date(b.uptimeCheckedAt).toLocaleString() : ""} className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${tone}`}>{label}{b.uptimeMs ? ` · ${b.uptimeMs} ms` : ""}</span>;
}
function Row({ onEdit, onDelete, T }: { onEdit: () => void; onDelete: () => void; T: (a: string, b: string) => string }) {
  return (
    <div className="mt-3 flex justify-end gap-1 border-t border-border pt-2">
      <Button size="sm" variant="ghost" onClick={onEdit}><Pencil />{T("Modifier", "Edit")}</Button>
      <Button size="sm" variant="ghost" onClick={onDelete}><Trash2 /></Button>
    </div>
  );
}
