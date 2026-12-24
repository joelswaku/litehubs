"use client";

/**
 * Téléphones de l'entreprise — Android phones and tablets managed by LiteHubs
 * (Android Enterprise). Activate once with Google, then add a phone with a QR
 * code; lock, restart or wipe it from here.
 */
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Battery, Lock, Plus, RotateCcw, Smartphone, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { ErrorState, SkeletonCard } from "@/components/ui/states";
import { ApiError, get, orgUrl, patch, post } from "@/lib/api";
import { can } from "@/lib/permissions";
import { useSessionUser } from "@/stores/session-store";

type Policy = "kiosk" | "work";
type Device = {
  id: string; label: string | null; employeeId: string | null; employeeName: string | null; policy: Policy; state: string | null;
  manufacturer: string | null; model: string | null; androidVersion: string | null; serialNumber: string | null;
  batteryLevel: number | null; lastStatusAt: string | null; enrolledAt: string | null;
};
type Overview = { configured: boolean; connected: boolean; syncError: string | null; devices: Device[]; employees: Array<{ id: string; name: string; number: string | null }> };

const POLICY_LABEL: Record<Policy, string> = { kiosk: "LiteHubs seulement (kiosque)", work: "Travail (LiteHubs + Chrome, code de verrouillage)" };
const STATE_LABEL: Record<string, string> = { ACTIVE: "Actif", DISABLED: "Bloqué", PROVISIONING: "Installation…", LOST: "Perdu", DELETED: "Retiré" };
const when = (value: string | null) => (value ? new Date(value).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");
const message = (error: unknown) => (error instanceof ApiError ? error.message : error instanceof Error ? error.message : "Erreur");

export function DevicesArea({ orgSlug }: { orgSlug: string }) {
  const user = useSessionUser();
  const manage = can(user, "devices.manage");
  const client = useQueryClient();
  const key = ["devices", orgSlug];
  const data = useQuery({ queryKey: key, queryFn: () => get<Overview>(orgUrl(orgSlug, "devices")) });
  const refresh = () => client.invalidateQueries({ queryKey: key });

  // Back from Google's sign-up page with ?enterpriseToken=…
  const complete = useMutation({
    mutationFn: (enterpriseToken: string) => post(orgUrl(orgSlug, "devices/enterprise/complete"), { enterpriseToken }),
    onSuccess: () => { window.history.replaceState(null, "", window.location.pathname); void refresh(); },
  });
  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get("enterpriseToken");
    if (token && manage && !complete.isPending && !complete.isSuccess) complete.mutate(token);
  }, [manage]); // eslint-disable-line react-hooks/exhaustive-deps

  const signup = useMutation({
    mutationFn: () => post<{ url: string }>(orgUrl(orgSlug, "devices/enterprise/signup")),
    onSuccess: (result) => { window.location.href = result.url; },
  });

  if (data.isPending) return <div className="mx-auto max-w-5xl p-6"><SkeletonCard /></div>;
  if (data.isError) return <div className="mx-auto max-w-5xl p-6"><ErrorState description={message(data.error)} onRetry={() => void data.refetch()} /></div>;
  const view = data.data;

  return (
    <div className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-ink">Téléphones de l’entreprise</h1>
          <p className="text-sm text-ink-secondary">Vos téléphones et tablettes Android de travail : l’app LiteHubs installée et bloquée, verrouillage et effacement à distance.</p>
        </div>
      </header>

      {!view.configured ? (
        <Notice tone="warn" title="Pas encore configuré">
          Le propriétaire de LiteHubs doit d’abord relier Google Cloud (Android Management API) dans les réglages du serveur, puis obtenir l’accord de Google.
        </Notice>
      ) : !view.connected ? (
        <section className="rounded-2xl border border-border bg-surface-1 p-5">
          <h2 className="font-semibold text-ink">Étape 1 : activer la gestion des téléphones</h2>
          <p className="mt-1 text-sm text-ink-secondary">Google vous demandera de vous connecter avec le compte Google de l’entreprise et d’accepter Android Enterprise. Vous reviendrez ensuite ici.</p>
          {complete.isPending ? <p className="mt-3 text-sm text-ink-secondary">Activation en cours…</p> : null}
          {complete.isError ? <p className="mt-3 text-sm text-critical">{message(complete.error)}</p> : null}
          {signup.isError ? <p className="mt-3 text-sm text-critical">{message(signup.error)}</p> : null}
          {manage ? <Button className="mt-4" loading={signup.isPending} onClick={() => signup.mutate()}>Activer avec Google</Button> : <p className="mt-3 text-sm text-ink-muted">Réservé au propriétaire.</p>}
        </section>
      ) : (
        <>
          {view.syncError ? <Notice tone="warn" title="Liste pas à jour">{view.syncError}</Notice> : null}
          {manage ? <AddDevice orgSlug={orgSlug} employees={view.employees} /> : null}
          <section className="space-y-3">
            <h2 className="font-semibold text-ink">{view.devices.length} appareil(s)</h2>
            {!view.devices.length ? <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-ink-secondary">Aucun téléphone pour l’instant. Ajoutez-en un avec le QR code.</p> : null}
            {view.devices.map((device) => <DeviceCard key={device.id} orgSlug={orgSlug} device={device} employees={view.employees} manage={manage} onChange={refresh} />)}
          </section>
        </>
      )}
    </div>
  );
}

function Notice({ tone, title, children }: { tone: "warn" | "good"; title: string; children: React.ReactNode }) {
  return (
    <div className={`rounded-xl border px-4 py-3 text-sm ${tone === "warn" ? "border-warning/40 bg-warning/10" : "border-success/40 bg-success/10"}`}>
      <p className="font-semibold text-ink">{title}</p>
      <p className="mt-0.5 text-ink-secondary">{children}</p>
    </div>
  );
}

function AddDevice({ orgSlug, employees }: { orgSlug: string; employees: Overview["employees"] }) {
  const [open, setOpen] = useState(false);
  const [policy, setPolicy] = useState<Policy>("kiosk");
  const [label, setLabel] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [qr, setQr] = useState<{ image: string; expiresAt: string } | null>(null);
  const create = useMutation({
    mutationFn: () => post<{ qrCode: string; expiresAt: string }>(orgUrl(orgSlug, "devices/enroll"), { policy, label: label || null, employeeId: employeeId || null }),
    onSuccess: async (result) => setQr({ image: await QRCode.toDataURL(result.qrCode, { width: 320, margin: 1 }), expiresAt: result.expiresAt }),
  });
  if (!open) return <Button onClick={() => setOpen(true)}><Plus className="size-4" /> Ajouter un téléphone</Button>;
  return (
    <section className="rounded-2xl border border-border bg-surface-1 p-5">
      <h2 className="font-semibold text-ink">Ajouter un téléphone</h2>
      {!qr ? (
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Nom de l’appareil" htmlFor="device-label"><Input id="device-label" value={label} onChange={(event) => setLabel(event.target.value)} placeholder="ex. Tablette poulailler 2" /></Field>
          <Field label="Utilisé par" htmlFor="device-employee">
            <select id="device-employee" value={employeeId} onChange={(event) => setEmployeeId(event.target.value)} className="h-9 w-full rounded-md border border-border-strong bg-surface-1 px-3 text-sm">
              <option value="">Partagé (plusieurs personnes)</option>
              {employees.map((person) => <option key={person.id} value={person.id}>{person.name}{person.number ? ` · ${person.number}` : ""}</option>)}
            </select>
          </Field>
          <Field label="Règle" htmlFor="device-policy" className="sm:col-span-2">
            <select id="device-policy" value={policy} onChange={(event) => setPolicy(event.target.value as Policy)} className="h-9 w-full rounded-md border border-border-strong bg-surface-1 px-3 text-sm">
              {(Object.keys(POLICY_LABEL) as Policy[]).map((code) => <option key={code} value={code}>{POLICY_LABEL[code]}</option>)}
            </select>
          </Field>
          {create.isError ? <p className="text-sm text-critical sm:col-span-2">{message(create.error)}</p> : null}
          <div className="flex gap-2 sm:col-span-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>Annuler</Button>
            <Button loading={create.isPending} onClick={() => create.mutate()}>Créer le QR code</Button>
          </div>
        </div>
      ) : (
        <div className="mt-4 grid gap-5 sm:grid-cols-[auto_1fr]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr.image} alt="QR code d’inscription" className="size-64 rounded-xl border border-border bg-white p-2" />
          <ol className="list-decimal space-y-2 pl-5 text-sm text-ink">
            <li>Prenez un téléphone <b>réinitialisé</b> (paramètres d’usine) : écran « Bienvenue ».</li>
            <li>Touchez <b>6 fois</b> le même endroit de l’écran d’accueil.</li>
            <li>Connectez-le au Wi-Fi si demandé, puis <b>scannez ce QR code</b>.</li>
            <li>Le téléphone s’installe seul avec LiteHubs (quelques minutes). Il apparaît ensuite dans la liste.</li>
            <li className="text-ink-muted">Ce QR code sert une seule fois et expire le {when(qr.expiresAt)}.</li>
            <li className="list-none pt-2"><Button variant="secondary" onClick={() => { setQr(null); setOpen(false); setLabel(""); setEmployeeId(""); }}>Terminé</Button></li>
          </ol>
        </div>
      )}
    </section>
  );
}

function DeviceCard({ orgSlug, device, employees, manage, onChange }: { orgSlug: string; device: Device; employees: Overview["employees"]; manage: boolean; onChange: () => void }) {
  const [wiping, setWiping] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const update = useMutation({ mutationFn: (body: Record<string, unknown>) => patch(orgUrl(orgSlug, `devices/${device.id}`), body), onSuccess: onChange });
  const command = useMutation({
    mutationFn: (type: "LOCK" | "REBOOT") => post(orgUrl(orgSlug, `devices/${device.id}/command`), { type }),
    onSuccess: (_result, type) => setDone(type === "LOCK" ? "Téléphone verrouillé." : "Redémarrage demandé."),
  });
  const wipe = useMutation({ mutationFn: () => post(orgUrl(orgSlug, `devices/${device.id}/wipe`), { confirm }), onSuccess: onChange });
  const expected = device.label || "EFFACER";
  const error = update.error ?? command.error ?? wipe.error;
  return (
    <article className="rounded-2xl border border-border bg-surface-1 p-4">
      <div className="flex flex-wrap items-start gap-3">
        <span className="flex size-10 items-center justify-center rounded-xl bg-brand/10 text-brand"><Smartphone className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-ink">{device.label || [device.manufacturer, device.model].filter(Boolean).join(" ") || "Appareil"}</p>
          <p className="text-xs text-ink-muted">{[device.manufacturer, device.model, device.androidVersion ? `Android ${device.androidVersion}` : null, device.serialNumber].filter(Boolean).join(" · ")}</p>
          <p className="text-xs text-ink-muted">Dernier contact : {when(device.lastStatusAt)}</p>
        </div>
        <div className="flex items-center gap-2">
          {device.batteryLevel != null ? <span className="flex items-center gap-1 text-xs text-ink-secondary"><Battery className="size-4" />{device.batteryLevel}%</span> : null}
          <Badge>{STATE_LABEL[device.state ?? ""] ?? device.state ?? "—"}</Badge>
        </div>
      </div>
      {manage ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <select aria-label="Utilisé par" value={device.employeeId ?? ""} onChange={(event) => update.mutate({ employeeId: event.target.value || null })} className="h-9 w-full rounded-md border border-border-strong bg-surface-1 px-3 text-sm">
            <option value="">Partagé (plusieurs personnes)</option>
            {employees.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select>
          <select aria-label="Règle" value={device.policy} onChange={(event) => update.mutate({ policy: event.target.value })} className="h-9 w-full rounded-md border border-border-strong bg-surface-1 px-3 text-sm">
            {(Object.keys(POLICY_LABEL) as Policy[]).map((code) => <option key={code} value={code}>{POLICY_LABEL[code]}</option>)}
          </select>
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <Button size="sm" variant="secondary" loading={command.isPending && command.variables === "LOCK"} onClick={() => command.mutate("LOCK")}><Lock className="size-4" /> Verrouiller</Button>
            <Button size="sm" variant="secondary" loading={command.isPending && command.variables === "REBOOT"} onClick={() => command.mutate("REBOOT")}><RotateCcw className="size-4" /> Redémarrer</Button>
            <Button size="sm" variant="destructive" onClick={() => setWiping((value) => !value)}><Trash2 className="size-4" /> Effacer et retirer</Button>
          </div>
          {wiping ? (
            <div className="rounded-xl border border-critical/40 bg-critical/5 p-3 sm:col-span-2">
              <p className="text-sm text-ink"><b>Attention :</b> le téléphone sera remis à zéro (toutes ses données effacées) et retiré de l’entreprise. Impossible d’annuler.</p>
              <p className="mt-1 text-sm text-ink-secondary">Pour confirmer, écrivez <b>{expected}</b> :</p>
              <div className="mt-2 flex gap-2">
                <Input value={confirm} onChange={(event) => setConfirm(event.target.value)} />
                <Button variant="destructive" disabled={confirm.trim() !== expected} loading={wipe.isPending} onClick={() => wipe.mutate()}>Effacer</Button>
              </div>
            </div>
          ) : null}
        </div>
      ) : <p className="mt-2 text-sm text-ink-secondary">Utilisé par : {device.employeeName ?? "partagé"}</p>}
      {done ? <p className="mt-2 text-sm text-success">{done}</p> : null}
      {error ? <p className="mt-2 text-sm text-critical">{message(error)}</p> : null}
    </article>
  );
}
