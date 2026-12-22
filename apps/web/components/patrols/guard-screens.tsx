"use client";

/** Phone screens of the guard: "Ma ronde" and the page a tag link or QR code opens. */
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Circle, Flag, MapPin, Nfc, Play, QrCode, ShieldCheck, Square, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { ErrorState, SkeletonCard } from "@/components/ui/states";
import { ApiError, get, orgUrl, post } from "@/lib/api";
import { useLanguage } from "@/providers/language-provider";
import {
  buzz,
  clock,
  currentPosition,
  linkCodeFrom,
  nfcError,
  nfcSupported,
  readTag,
  timeAgo,
  type Round,
  type Route,
  type ScanResult,
} from "./patrol-kit";

const t = (fr: boolean, en: string, french: string) => (fr ? french : en);
const apiMessage = (error: unknown, fr: boolean) => {
  if (error instanceof ApiError) {
    const reason = (error.details as { reason?: string } | undefined)?.reason;
    if (reason === "unknown_tag") return t(fr, "Unknown tag: it is not a checkpoint of this company.", "Étiquette inconnue : ce n’est pas un point de contrôle de l’entreprise.");
    if (reason === "inactive_checkpoint") return t(fr, "This checkpoint is no longer in use.", "Ce point de contrôle n’est plus utilisé.");
    return error.message;
  }
  return error instanceof Error ? error.message : String(error);
};

type MyPatrol = { routes: Route[]; round: Round | null; recentRounds: Round[] };

function ScanFeedback({ result, error, fr }: { result: ScanResult | null; error: string | null; fr: boolean }) {
  if (error)
    return (
      <div className="flex items-start gap-3 rounded-2xl border-2 border-critical/40 bg-critical/10 p-4 text-critical">
        <XCircle className="mt-0.5 size-6 shrink-0" />
        <p className="text-base font-semibold">{error}</p>
      </div>
    );
  if (!result) return null;
  const warn = result.scan.outOfRange || result.scan.outOfOrder;
  return (
    <div className={`rounded-2xl border-2 p-4 ${warn ? "border-warning/50 bg-warning/15" : "border-good/40 bg-good/10"}`}>
      <div className="flex items-start gap-3">
        {warn ? <AlertTriangle className="mt-0.5 size-7 shrink-0 text-warning" /> : <CheckCircle2 className="mt-0.5 size-7 shrink-0 text-good" />}
        <div className="min-w-0">
          <p className="text-lg font-bold text-ink">{result.checkpoint.name}</p>
          <p className="text-sm text-ink-secondary">
            {result.duplicate ? t(fr, "Already recorded a moment ago.", "Déjà enregistré il y a un instant.") : `${t(fr, "Recorded at", "Enregistré à")} ${clock(result.scan.scannedAt, fr)}`}
            {result.scan.verified ? ` · ${t(fr, "verified tag", "étiquette vérifiée")}` : ""}
          </p>
          {result.roundStarted ? <p className="mt-1 text-sm font-semibold text-good-ink">{t(fr, "Round started.", "Ronde commencée.")}</p> : null}
          {result.scan.outOfRange ? <p className="mt-1 text-sm font-semibold">{t(fr, "Your position is far from this point.", "Votre position est loin de ce point.")}</p> : null}
          {result.scan.outOfOrder ? <p className="mt-1 text-sm font-semibold">{t(fr, "This point was not the next one on the route.", "Ce point n’était pas le suivant du parcours.")}</p> : null}
          {result.round?.status === "completed" ? <p className="mt-1 text-sm font-bold text-good-ink">{t(fr, "Round complete. Well done!", "Ronde terminée. Bravo !")}</p> : null}
        </div>
      </div>
    </div>
  );
}

function RoundCard({ round, fr }: { round: Round; fr: boolean }) {
  const next = round.checkpoints.find((point) => !point.scan);
  return (
    <div className="rounded-2xl border border-border bg-surface-1 p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">{t(fr, "Current round", "Ronde en cours")}</p>
          <p className="text-lg font-bold text-ink">{round.routeName}</p>
        </div>
        <p className="text-2xl font-black text-brand">{round.done}/{round.total}</p>
      </div>
      <div className="mb-3 h-2 overflow-hidden rounded-full bg-surface-3">
        <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${round.total ? (round.done / round.total) * 100 : 0}%` }} />
      </div>
      <ol className="space-y-1.5">
        {round.checkpoints.map((point) => (
          <li key={point.id} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 ${point.scan ? "bg-good/10" : point.id === next?.id ? "bg-brand/10 ring-2 ring-brand/40" : "bg-surface-2/60"}`}>
            {point.scan ? <CheckCircle2 className="size-5 shrink-0 text-good" /> : <Circle className="size-5 shrink-0 text-ink-muted" />}
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold text-ink">{point.position}. {point.name}</p>
              {point.zone ? <p className="truncate text-xs text-ink-muted">{point.zone}</p> : null}
            </div>
            <span className="shrink-0 text-sm text-ink-secondary">
              {point.scan ? clock(point.scan.scannedAt, fr) : point.id === next?.id ? t(fr, "Next", "Suivant") : ""}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function MyPatrolArea({ orgSlug }: { orgSlug: string }) {
  const { locale } = useLanguage();
  const fr = locale === "fr";
  const client = useQueryClient();
  const key = ["patrol-me", orgSlug];
  const data = useQuery({ queryKey: key, queryFn: () => get<MyPatrol>(orgUrl(orgSlug, "patrols/me")), refetchInterval: 30000 });
  const [listening, setListening] = useState(false);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const supported = nfcSupported();
  const refresh = () => client.invalidateQueries({ queryKey: key });

  const start = useMutation({
    mutationFn: (routeId: string) => post(orgUrl(orgSlug, "patrols/rounds"), { routeId }),
    onSuccess: refresh,
    onError: (cause) => setError(apiMessage(cause, fr)),
  });
  const finish = useMutation({
    mutationFn: (roundId: string) => post(orgUrl(orgSlug, `patrols/rounds/${roundId}/finish`), {}),
    onSuccess: () => { setResult(null); void refresh(); },
    onError: (cause) => setError(apiMessage(cause, fr)),
  });

  const stop = () => {
    abort.current?.abort();
    abort.current = null;
    setListening(false);
  };
  useEffect(() => () => abort.current?.abort(), []);

  /** Keeps reading tags until stopped: each tag is recorded at once. */
  const listen = async () => {
    setError(null);
    setListening(true);
    const controller = new AbortController();
    abort.current = controller;
    while (!controller.signal.aborted) {
      try {
        const tag = await readTag(controller.signal);
        const position = await currentPosition(5000);
        const scan = await post<ScanResult>(orgUrl(orgSlug, "patrols/scan"), {
          method: "nfc",
          tagUid: tag.serialNumber || undefined,
          linkCode: linkCodeFrom(tag.url) ?? undefined,
          roundId: data.data?.round?.id,
          ...(position ?? {}),
        });
        buzz(scan.scan.outOfRange || scan.scan.outOfOrder ? [80, 60, 80] : 120);
        setError(null);
        setResult(scan);
        await refresh();
      } catch (cause) {
        if (controller.signal.aborted) break;
        buzz([200, 100, 200]);
        const message = cause instanceof ApiError ? apiMessage(cause, fr) : nfcError(cause, fr);
        if (message) setError(message);
        // Permission or hardware problems stop the loop; a bad tag does not.
        if (!(cause instanceof ApiError)) { stop(); break; }
        await new Promise((resolve) => window.setTimeout(resolve, 1200));
      }
    }
  };

  if (data.isPending) return <SkeletonCard rows={5} />;
  if (data.isError) return <ErrorState description={apiMessage(data.error, fr)} onRetry={() => void data.refetch()} />;
  const { routes, round, recentRounds } = data.data;

  return (
    <div className="mx-auto max-w-xl space-y-4 pb-24">
      <div className="flex items-center gap-3">
        <ShieldCheck className="size-8 text-brand" />
        <div>
          <h1 className="text-2xl font-bold text-ink">{t(fr, "My round", "Ma ronde")}</h1>
          <p className="text-sm text-ink-secondary">{t(fr, "Scan every checkpoint on your route.", "Scannez chaque point de contrôle de votre parcours.")}</p>
        </div>
      </div>

      {/* Scan */}
      <div className="rounded-2xl border border-border bg-surface-1 p-4">
        {supported ? (
          listening ? (
            <div className="space-y-3 text-center">
              <div className="mx-auto flex size-28 items-center justify-center rounded-full bg-brand/10">
                <Nfc className="size-14 animate-pulse text-brand" />
              </div>
              <p className="text-lg font-bold text-ink">{t(fr, "Hold the phone against the tag", "Approchez le téléphone de l’étiquette")}</p>
              <p className="text-sm text-ink-secondary">{t(fr, "Scanning stays on: walk to the next point.", "Le scan reste actif : allez au point suivant.")}</p>
              <Button type="button" variant="secondary" onClick={stop}><Square className="size-4" />{t(fr, "Stop scanning", "Arrêter le scan")}</Button>
            </div>
          ) : (
            <Button type="button" size="lg" className="h-16 w-full text-lg" onClick={() => void listen()}>
              <Nfc className="size-6" />{t(fr, "Scan tags", "Scanner les étiquettes")}
            </Button>
          )
        ) : (
          <div className="space-y-2 text-sm text-ink-secondary">
            <p className="flex items-center gap-2 font-semibold text-ink"><Nfc className="size-5 text-brand" />{t(fr, "How to scan on this phone", "Comment scanner avec ce téléphone")}</p>
            <p>{t(fr, "• Tap the tag with the back of the phone: the checkpoint link opens and is recorded.", "• Touchez l’étiquette avec le dos du téléphone : le lien du point s’ouvre et il est enregistré.")}</p>
            <p className="flex items-start gap-1"><QrCode className="mt-0.5 size-4 shrink-0" />{t(fr, "• Or scan the QR code next to it with the camera.", "• Ou scannez le QR code à côté avec l’appareil photo.")}</p>
            <p className="text-xs">{t(fr, "Verified NFC scanning works in Chrome on Android.", "Le scan NFC vérifié fonctionne avec Chrome sur Android.")}</p>
          </div>
        )}
      </div>

      <ScanFeedback result={result} error={error} fr={fr} />

      {round ? (
        <>
          <RoundCard round={round} fr={fr} />
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" className="h-12" onClick={() => setReporting(true)}><Flag className="size-4" />{t(fr, "Report a problem", "Signaler un problème")}</Button>
            <Button
              type="button"
              variant="secondary"
              className="h-12"
              loading={finish.isPending}
              onClick={() => {
                const missing = round.total - round.done;
                if (missing > 0 && !window.confirm(t(fr, `${missing} point(s) not scanned. End the round anyway?`, `${missing} point(s) non scanné(s). Terminer la ronde quand même ?`))) return;
                stop();
                finish.mutate(round.id);
              }}
            >
              {t(fr, "End round", "Terminer la ronde")}
            </Button>
          </div>
        </>
      ) : (
        <div className="space-y-2">
          <p className="text-sm font-bold uppercase tracking-wider text-ink-muted">{t(fr, "Start a round", "Commencer une ronde")}</p>
          {routes.length ? routes.map((route) => (
            <div key={route.id} className="flex items-center gap-3 rounded-2xl border border-border bg-surface-1 p-3">
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-ink">{route.name}</p>
                <p className="text-xs text-ink-muted">
                  {route.checkpoints.length} {t(fr, "points", "points")} · {route.startTime}–{route.endTime} · {t(fr, `every ${route.intervalMinutes} min`, `toutes les ${route.intervalMinutes} min`)}
                </p>
              </div>
              {route.onDuty ? <Badge variant="good">{t(fr, "On duty", "En service")}</Badge> : null}
              <Button type="button" size="sm" loading={start.isPending && start.variables === route.id} onClick={() => start.mutate(route.id)}><Play className="size-4" />{t(fr, "Start", "Commencer")}</Button>
            </div>
          )) : (
            <p className="rounded-2xl border border-dashed border-border p-4 text-sm text-ink-secondary">{t(fr, "No route yet. Your supervisor creates them in Security patrols.", "Aucun parcours pour l’instant. Votre responsable les crée dans Rondes de sécurité.")}</p>
          )}
          <p className="text-xs text-ink-muted">{t(fr, "You can also simply scan the first point: the round starts by itself.", "Vous pouvez aussi scanner directement le premier point : la ronde commence toute seule.")}</p>
          <Button type="button" variant="outline" className="w-full" onClick={() => setReporting(true)}><Flag className="size-4" />{t(fr, "Report a problem", "Signaler un problème")}</Button>
        </div>
      )}

      {recentRounds.length ? (
        <div className="space-y-1.5">
          <p className="text-sm font-bold uppercase tracking-wider text-ink-muted">{t(fr, "My last rounds", "Mes dernières rondes")}</p>
          {recentRounds.map((item) => (
            <div key={item.id} className="flex items-center justify-between rounded-xl bg-surface-2/60 px-3 py-2 text-sm">
              <span className="text-ink">{item.routeName} · {timeAgo(item.startedAt, fr)}</span>
              <Badge variant={item.status === "completed" ? "good" : "warning"}>{item.done}/{item.total}</Badge>
            </div>
          ))}
        </div>
      ) : null}

      {reporting ? (
        <ReportDialog
          orgSlug={orgSlug}
          fr={fr}
          checkpoints={round?.checkpoints ?? []}
          defaultCheckpointId={result?.checkpoint.id ?? null}
          onClose={() => setReporting(false)}
        />
      ) : null}
    </div>
  );
}

function ReportDialog({
  orgSlug, fr, checkpoints, defaultCheckpointId, onClose,
}: {
  orgSlug: string; fr: boolean; checkpoints: Array<{ id: string; name: string }>; defaultCheckpointId: string | null; onClose: () => void;
}) {
  const [checkpointId, setCheckpointId] = useState(defaultCheckpointId ?? "");
  const [severity, setSeverity] = useState<"info" | "warning" | "urgent">("warning");
  const [description, setDescription] = useState("");
  const [sent, setSent] = useState(false);
  const send = useMutation({
    mutationFn: async () => {
      const position = await currentPosition(5000);
      return post(orgUrl(orgSlug, "patrols/reports"), { checkpointId: checkpointId || null, severity, description, ...(position ?? {}) });
    },
    onSuccess: () => { setSent(true); buzz(120); },
  });
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-ink/60 p-0 sm:items-center sm:p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="w-full max-w-lg space-y-3 rounded-t-3xl bg-surface-1 p-5 sm:rounded-3xl">
        <p className="text-lg font-bold text-ink">{t(fr, "Report a problem", "Signaler un problème")}</p>
        {sent ? (
          <>
            <p className="flex items-center gap-2 text-good-ink"><CheckCircle2 className="size-5" />{severity === "info" ? t(fr, "Saved.", "Enregistré.") : t(fr, "Sent: your supervisor is notified.", "Envoyé : votre responsable est prévenu.")}</p>
            <Button type="button" className="w-full" onClick={onClose}>{t(fr, "Close", "Fermer")}</Button>
          </>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2">
              {(["info", "warning", "urgent"] as const).map((level) => (
                <button key={level} type="button" onClick={() => setSeverity(level)}
                  className={`rounded-xl border-2 px-2 py-3 text-sm font-bold ${severity === level ? (level === "urgent" ? "border-critical bg-critical/10 text-critical" : level === "warning" ? "border-warning bg-warning/15 text-ink" : "border-brand bg-brand/10 text-brand") : "border-border text-ink-secondary"}`}>
                  {level === "info" ? t(fr, "Note", "Note") : level === "warning" ? t(fr, "Problem", "Problème") : t(fr, "Urgent", "Urgent")}
                </button>
              ))}
            </div>
            {checkpoints.length ? (
              <select className="h-11 w-full rounded-xl border border-border-strong bg-surface-1 px-3 text-ink" value={checkpointId} onChange={(event) => setCheckpointId(event.target.value)}>
                <option value="">{t(fr, "Where? (optional)", "Où ? (facultatif)")}</option>
                {checkpoints.map((point) => <option key={point.id} value={point.id}>{point.name}</option>)}
              </select>
            ) : null}
            <Textarea rows={4} value={description} onChange={(event) => setDescription(event.target.value)} placeholder={t(fr, "What did you see? e.g. gate open, light broken…", "Qu’avez-vous vu ? ex. portail ouvert, lampe cassée…")} />
            {send.isError ? <p className="text-sm text-critical">{apiMessage(send.error, fr)}</p> : null}
            <div className="grid grid-cols-2 gap-2">
              <Button type="button" variant="secondary" onClick={onClose}>{t(fr, "Cancel", "Annuler")}</Button>
              <Button type="button" disabled={!description.trim()} loading={send.isPending} onClick={() => send.mutate()}>{t(fr, "Send", "Envoyer")}</Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** Opened by a tag link or a QR code: records the scan right away. */
export function PatrolScanArea({ orgSlug, code }: { orgSlug: string; code: string }) {
  const { locale } = useLanguage();
  const fr = locale === "fr";
  const [state, setState] = useState<"locating" | "sending" | "done" | "error">("locating");
  const [result, setResult] = useState<ScanResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const sentFor = useRef<string | null>(null);
  useEffect(() => {
    if (sentFor.current === code) return;
    sentFor.current = code;
    const via = new URLSearchParams(window.location.search).get("via") === "qr" ? "qr" : "link";
    void (async () => {
      const position = await currentPosition(8000);
      setState("sending");
      try {
        const scan = await post<ScanResult>(orgUrl(orgSlug, "patrols/scan"), { method: via, linkCode: code, ...(position ?? {}) });
        setResult(scan);
        setState("done");
        buzz(scan.scan.outOfRange ? [80, 60, 80] : 120);
      } catch (cause) {
        setError(apiMessage(cause, fr));
        setState("error");
        buzz([200, 100, 200]);
      }
    })();
  }, [code, orgSlug, fr]);
  return (
    <div className="mx-auto max-w-xl space-y-4 py-4">
      {state === "locating" || state === "sending" ? (
        <div className="flex flex-col items-center gap-3 py-16 text-center">
          <MapPin className="size-12 animate-pulse text-brand" />
          <p className="text-lg font-semibold text-ink">{state === "locating" ? t(fr, "Getting your position…", "Localisation…") : t(fr, "Recording…", "Enregistrement…")}</p>
        </div>
      ) : (
        <ScanFeedback result={result} error={error} fr={fr} />
      )}
      {result?.round ? <RoundCard round={result.round} fr={fr} /> : null}
      <Link href={`/${orgSlug}/my-patrol`} className="flex h-12 items-center justify-center rounded-xl bg-brand font-semibold text-brand-ink">
        {t(fr, "Open my round", "Ouvrir ma ronde")}
      </Link>
    </div>
  );
}
