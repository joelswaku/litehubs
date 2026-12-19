"use client";

/**
 * Full-page preview of a draft or published lesson, opened by the course
 * builder (inside a desktop or a phone-sized frame).
 * Path: /training-preview/<courseId>/<versionId>/<lessonId>
 */
import { useQuery } from "@tanstack/react-query";
import { get, orgUrl } from "@/lib/api";
import { useLanguage } from "@/providers/language-provider";
import { LessonPreview, type BuilderBlock } from "@/components/training/lesson-preview";

type Branding = { primaryColor: string; accentColor: string; revealMode?: "continuous" | "sequential" | "hybrid" };
type PreviewLesson = { id: string; title: string; presentation_mode?: "continuous" | "sequential" | "hybrid" | null; blocks: BuilderBlock[]; moduleTitle?: string };

export function TrainingPreviewArea({ orgSlug, path }: { orgSlug: string; path: string }) {
  const { locale } = useLanguage();
  const fr = locale === "fr";
  const [courseId, versionId, lessonId] = path.split("/").filter(Boolean).slice(1);
  const builder = useQuery({
    queryKey: ["training-preview", orgSlug, courseId, versionId],
    queryFn: () => get<any>(`${orgUrl(orgSlug, `training-courses/${courseId}/builder`)}?versionId=${versionId}`),
    enabled: Boolean(courseId && versionId),
  });
  const branding = useQuery({
    queryKey: ["training-branding", orgSlug],
    queryFn: () => get<{ branding: Branding }>(orgUrl(orgSlug, "training-branding")),
  });
  const lessons: PreviewLesson[] = (builder.data?.modules ?? []).flatMap(
    (module: { title: string; lessons?: PreviewLesson[] }) =>
      (module.lessons ?? []).map((lesson) => ({ ...lesson, moduleTitle: module.title })),
  );
  const index = lessons.findIndex((lesson) => lesson.id === lessonId);
  const lesson = lessons[index];
  const style = {
    "--tb-primary": branding.data?.branding.primaryColor ?? "#24488f",
    "--tb-brand": branding.data?.branding.primaryColor ?? "#24488f",
    "--tb-accent": branding.data?.branding.accentColor ?? "#6643ae",
  } as React.CSSProperties;
  return (
    <main style={style} className="fixed inset-0 z-[80] overflow-y-auto bg-surface-1 text-ink">
      {builder.isLoading ? (
        <p className="p-8 text-sm text-ink-muted">{fr ? "Chargement de l’aperçu…" : "Loading preview…"}</p>
      ) : lesson ? (
        <LessonPreview
          orgSlug={orgSlug}
          fr={fr}
          title={lesson.title}
          position={fr ? `Leçon ${index + 1} sur ${lessons.length}` : `Lesson ${index + 1} of ${lessons.length}`}
          blocks={lesson.blocks ?? []}
          moduleTitle={lesson.moduleTitle}
          mode={lesson.presentation_mode ?? branding.data?.branding.revealMode ?? "hybrid"}
        />
      ) : (
        <p className="p-8 text-sm text-ink-muted">{fr ? "Leçon introuvable." : "Lesson not found."}</p>
      )}
    </main>
  );
}
