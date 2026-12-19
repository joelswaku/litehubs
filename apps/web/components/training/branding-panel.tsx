"use client";

/**
 * Training look of the company (shared by all its courses) and the cover of
 * the course being built. The engine is LiteHubs'; the identity is the company's.
 */
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { get, orgUrl, put } from "@/lib/api";
import type { LibraryImage } from "./block-editor";

type Branding = {
  primaryColor: string;
  accentColor: string;
  logoDocumentId: string | null;
  coverDocumentId: string | null;
  revealMode: "continuous" | "sequential" | "hybrid";
};
const t = (fr: boolean, en: string, french: string) => (fr ? french : en);
const selectClass = "h-9 w-full rounded-md border border-border-strong bg-surface-1 px-3 text-sm text-ink";

export function TrainingBrandingPanel({
  orgSlug,
  fr,
  courseId,
  courseCoverId,
  images,
  onSaved,
}: {
  orgSlug: string;
  fr: boolean;
  courseId: string;
  courseCoverId: string | null;
  images: LibraryImage[];
  onSaved: () => void;
}) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["training-branding", orgSlug],
    queryFn: () => get<{ branding: Branding }>(orgUrl(orgSlug, "training-branding")),
  });
  const [form, setForm] = useState<Branding | null>(null);
  const [cover, setCover] = useState(courseCoverId ?? "");
  useEffect(() => { if (query.data) setForm(query.data.branding); }, [query.data]);
  useEffect(() => setCover(courseCoverId ?? ""), [courseCoverId]);
  const save = useMutation({
    mutationFn: async () => {
      if (form) await put(orgUrl(orgSlug, "training-branding"), form);
      await put(orgUrl(orgSlug, `training-courses/${courseId}/cover`), { documentId: cover || null });
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["training-branding", orgSlug] });
      onSaved();
    },
  });
  if (!form) return <p className="text-sm text-ink-muted">{t(fr, "Loading…", "Chargement…")}</p>;
  const imageSelect = (value: string, onChange: (id: string) => void) => (
    <select className={selectClass} value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">{t(fr, "None", "Aucune")}</option>
      {images.map((image) => <option key={image.id} value={image.id}>{image.name}</option>)}
    </select>
  );
  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-xl border border-border">
        <div className="flex h-20 items-end p-3 text-sm font-bold text-white" style={{ background: `linear-gradient(135deg, ${form.primaryColor}, ${form.accentColor})` }}>
          {t(fr, "Preview of your colours", "Aperçu de vos couleurs")}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {([["primaryColor", t(fr, "Main colour", "Couleur principale")], ["accentColor", t(fr, "Second colour", "Couleur secondaire")]] as const).map(([key, name]) => (
          <label key={key} className="block space-y-1.5">
            <span className="text-xs font-semibold text-ink">{name}</span>
            <span className="flex items-center gap-2">
              <input type="color" value={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })} className="h-9 w-12 cursor-pointer rounded border border-border-strong bg-surface-1" />
              <input value={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })} className="h-9 w-28 rounded-md border border-border-strong bg-surface-1 px-2 font-mono text-sm text-ink" />
            </span>
          </label>
        ))}
        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-ink">{t(fr, "Logo in the course player", "Logo dans le lecteur")}</span>
          {imageSelect(form.logoDocumentId ?? "", (id) => setForm({ ...form, logoDocumentId: id || null }))}
        </label>
        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-ink">{t(fr, "Default course cover", "Couverture par défaut des cours")}</span>
          {imageSelect(form.coverDocumentId ?? "", (id) => setForm({ ...form, coverDocumentId: id || null }))}
        </label>
        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-ink">{t(fr, "Cover of THIS course", "Couverture de CE cours")}</span>
          {imageSelect(cover, setCover)}
        </label>
        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-ink">{t(fr, "Default presentation of lessons", "Présentation par défaut des leçons")}</span>
          <select className={selectClass} value={form.revealMode} onChange={(event) => setForm({ ...form, revealMode: event.target.value as Branding["revealMode"] })}>
            <option value="hybrid">{t(fr, "Hybrid (recommended): sections added one below the other with Continue", "Hybride (recommandé) : les sections s’ajoutent l’une sous l’autre avec Continuer")}</option>
            <option value="sequential">{t(fr, "Sequential: one section at a time", "Séquentiel : une section à la fois")}</option>
            <option value="continuous">{t(fr, "Continuous: the whole lesson on one page", "Continu : toute la leçon sur une page")}</option>
          </select>
        </label>
      </div>
      <p className="text-[11px] text-ink-muted">{t(fr, "Colours, logo and pacing apply to every course of the company. Images come from the company library (upload them with a course file).", "Couleurs, logo et rythme s’appliquent à toutes les formations de l’entreprise. Les images viennent de la bibliothèque (téléversez-les comme fichier de cours).")}</p>
      {save.isError ? <p className="text-sm text-critical">{t(fr, "Could not save. Check the colours (#RRGGBB).", "Enregistrement impossible. Vérifiez les couleurs (#RRVVBB).")}</p> : null}
      <Button type="button" loading={save.isPending} onClick={() => save.mutate()}>
        {save.isSuccess ? t(fr, "Saved", "Enregistré") : t(fr, "Save the look", "Enregistrer l’apparence")}
      </Button>
    </div>
  );
}
