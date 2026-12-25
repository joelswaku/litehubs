/**
 * Formation — native course player: course page (modules, lessons, progress),
 * then each lesson section by section with "Continuer", like the website.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Image, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { OfflineError, useAuth } from "@/lib/auth";
import { cached, useOutbox } from "@/lib/outbox";
import { API_URL, COLORS } from "@/lib/config";
import { useLayout } from "@/lib/layout";
import { KeyboardSafe } from "@/lib/keyboard";
import { buzz, newId } from "@/lib/device";
import { errorText, shortDay } from "@/lib/format";
import { Banner, Button, styles } from "@/components/ui";
import { Loading, Pill } from "@/components/form";
import { openDocument } from "@/lib/offline-files";
import { trainingMediaKey } from "@/lib/prefetch";
import { blockDone, LessonBlock, type Block, type Ctx, type QuizResult } from "@/components/training/blocks";
import { useT } from "@/lib/i18n";

type Lesson = {
  id: string; title: string; summary?: string | null; estimatedDurationMinutes?: number | null; required: boolean; sequential: boolean;
  progress: { status: string; completedAt?: string | null; lastBlockId?: string | null };
  blocks: Block[];
};
type Course = {
  branding?: { primaryColor: string; accentColor: string; hasLogo: boolean; hasCover: boolean };
  assignment: { id: string; status: string; dueOn?: string | null; progressPercent: number; course: { name: string; summary?: string | null; category: string } };
  modules: Array<{ id: string; title: string; introduction?: string | null; lessons: Lesson[] }>;
};
type Section = { key: string; header: Block | null; settings: Record<string, unknown>; blocks: Block[] };
const str = (value: unknown) => (typeof value === "string" ? value : "");

function splitSections(blocks: Block[]): Section[] {
  const sections: Section[] = [];
  let current: Section = { key: "start", header: null, settings: {}, blocks: [] };
  for (const block of blocks) {
    if (block.type === "section" || block.type === "continue") {
      if (block.type === "continue" && str(block.content.label)) current.settings = { ...current.settings, buttonLabel: str(block.content.label) };
      if (current.header || current.blocks.length) sections.push(current);
      current = { key: block.id, header: block, settings: block.type === "section" ? block.content : {}, blocks: [] };
    } else current.blocks.push(block);
  }
  if (current.header || current.blocks.length || !sections.length) sections.push(current);
  return sections;
}
const reached = (block?: Block | null) => Boolean(block && (block.progress.openedAt || block.progress.completedAt || block.progress.acknowledgedAt));

export default function TrainingPlayer() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api, org, orgSlug, authHeaders } = useAuth();
  const { add, online } = useOutbox();
  const freshHeaders = async () => { await api("GET", "auth/me").catch(() => null); return authHeaders(); };
  const router = useRouter();
  const layout = useLayout();
  const insets = useSafeAreaInsets();
  const { t } = useT();
  const [course, setCourse] = useState<Course | null>(null);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lessonId, setLessonId] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(0);
  const scroll = useRef<ScrollView>(null);
  const reloadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const opened = useRef<Set<string>>(new Set());
  const base = `my-trainings/${id}`;

  const load = useCallback(async () => {
    try {
      const result = await cached(`training.${orgSlug}.${id}`, () => api<Course>("GET", org(`${base}/course`)));
      setCourse(result.data);
      setOffline(result.offline);
      setError(null);
      return result.data;
    } catch (cause) {
      setError(cause instanceof OfflineError ? t("Pas de réseau : cette formation n’a pas encore été ouverte sur ce téléphone.", "No network: this course has not been opened on this phone yet.") : errorText(cause));
      return null;
    }
  }, [api, org, orgSlug, id, base]);
  useEffect(() => {
    void load().then((data) => {
      if (data && ["assigned", "overdue"].includes(data.assignment.status)) api("POST", org(`${base}/start`)).then(() => load()).catch(() => null);
    });
  }, [load]); // eslint-disable-line react-hooks/exhaustive-deps
  const reloadSoon = () => {
    if (reloadTimer.current) clearTimeout(reloadTimer.current);
    reloadTimer.current = setTimeout(() => void load(), 700);
  };

  const outline = useMemo(() => (course?.modules ?? []).flatMap((module) => module.lessons.map((lesson) => ({ module, lesson }))), [course]);
  const readOnly = ["completed", "awaiting_review", "waived"].includes(course?.assignment.status ?? "");
  const courseQuizPassed = ["completed", "awaiting_review"].includes(course?.assignment.status ?? "");
  const lessonIndex = outline.findIndex((row) => row.lesson.id === lessonId);
  const lesson = lessonIndex >= 0 ? outline[lessonIndex]!.lesson : null;
  const sections = useMemo(() => splitSections(lesson?.blocks ?? []), [lesson]);
  const isLocked = (index: number) => outline[index]?.lesson.sequential === true && outline.slice(0, index).some(({ lesson: row }) => row.required && row.progress.status !== "completed");

  const progress = useCallback(async (block: Block, body: Record<string, unknown>) => {
    if (readOnly) return null;
    const path = org(`${base}/blocks/${block.id}/progress`);
    const sendKey0 = newId();
    try {
      const result = await api<{ interaction?: never }>("PATCH", path, body, { idempotencyKey: sendKey0 });
      reloadSoon();
      return result;
    } catch (cause) {
      if (cause instanceof OfflineError && body.action !== "interaction") { setError(t("Pas de réseau : votre avancement n’a pas été enregistré. Réessayez avec du réseau.", "No network: your progress was not saved. Try again with network.")); return null; }
      if (!(cause instanceof OfflineError)) setError(errorText(cause));
      return null;
    }
  }, [api, org, base, readOnly, add]); // eslint-disable-line react-hooks/exhaustive-deps

  const ctx: Ctx = {
    primary: course?.branding?.primaryColor ?? COLORS.brand,
    accent: course?.branding?.accentColor ?? COLORS.accent,
    readOnly,
    courseQuizPassed,
    headers: authHeaders(),
    media: (block, documentId) => {
      if (!documentId && !block.documentId) return null;
      // The copy downloaded on the phone first: works without network.
      return `${API_URL}/${org(`${base}/blocks/${block.id}/content`)}${documentId ? `?documentId=${encodeURIComponent(documentId)}` : ""}`;
    },
    progress,
    quiz: async (block, answers) => {
      const sendKey1 = newId();
      try {
        const result = await api<QuizResult>("POST", org(`${base}/blocks/${block.id}/quiz-attempts`), { answers }, { idempotencyKey: sendKey1 });
        if (result?.passed) void buzz.ok(); else void buzz.error();
        reloadSoon();
        return result;
      } catch (cause) {
        if (cause instanceof OfflineError) { setError(t("Pas de réseau : rien n’a été enregistré. Réessayez quand le réseau revient.", "No network: nothing was saved. Try again when the network is back.")); return null; } else setError(errorText(cause));
        return null;
      }
    },
    openFile: async (block) => {
      try {
        await openDocument(`${API_URL}/${org(`${base}/blocks/${block.id}/content`)}`, trainingMediaKey(orgSlug ?? "", String(id), block.id, null), online ? await freshHeaders() : {}, online);
        void progress(block, { action: "open" });
      } catch (cause) { setError(errorText(cause)); }
    },
  };

  /** Each section shown is recorded as seen (position, reading lessons completed at the end). */
  useEffect(() => {
    if (!lesson || readOnly) return;
    sections.slice(0, revealed + 1).forEach((section) => {
      for (const block of [section.header, ...section.blocks]) {
        if (!block || block.type === "continue" || reached(block) || opened.current.has(block.id)) continue;
        opened.current.add(block.id);
        void progress(block, { action: "open" });
      }
    });
  }, [lesson?.id, revealed, sections]); // eslint-disable-line react-hooks/exhaustive-deps

  const openLesson = (index: number) => {
    const row = outline[index];
    if (!row || isLocked(index)) return;
    const parts = splitSections(row.lesson.blocks);
    let server = 0;
    parts.forEach((section, sectionIndex) => { if (reached(section.header) || section.blocks.some(reached)) server = sectionIndex; });
    setRevealed(["completed", "awaiting_review", "waived"].includes(course?.assignment.status ?? "") ? parts.length - 1 : server);
    setLessonId(row.lesson.id);
    setTimeout(() => scroll.current?.scrollTo({ y: 0, animated: false }), 50);
  };
  const advance = () => {
    const next = sections[revealed + 1];
    if (!next) return;
    setRevealed(revealed + 1);
    const marker = next.header ?? next.blocks[0];
    if (marker && !readOnly) {
      opened.current.add(marker.id);
      void progress(marker, { action: marker.type === "continue" ? "confirm" : "open" });
    }
  };
  const certificate = async () => {
    try {
      await openDocument(`${API_URL}/${org(`${base}/professional-certificate.pdf`)}`, `${orgSlug}.training.${id}.certificate.pdf`, online ? await freshHeaders() : {}, online);
    } catch (cause) { setError(errorText(cause)); }
  };

  const color = ctx.primary;
  const banners = (
    <>
      {offline ? <Banner tone="warn"><Text style={{ color: COLORS.ink }}>{t("Hors connexion : votre avancement sera envoyé au retour du réseau.", "Offline: your progress will be sent when the network is back.")}</Text></Banner> : null}
      {error ? <Banner tone="bad"><Text style={{ color: COLORS.bad }}>{error}</Text></Banner> : null}
    </>
  );

  if (!course) {
    return (
      <>
        <Stack.Screen options={{ title: t("Formation", "Training") }} />
        <View style={[{ padding: 16, gap: 12 }, layout.content]}>{banners}{!error ? <Loading /> : null}</View>
      </>
    );
  }
  if (!outline.length) {
    return (
      <>
        <Stack.Screen options={{ title: course.assignment.course.name }} />
        <View style={[{ padding: 16, gap: 12 }, layout.content]}>
          <Text style={styles.body}>{t("Cette formation utilise l’ancien format.", "This course uses the old format.")}</Text>
          <Button title={t("Ouvrir la formation", "Open the course")} onPress={() => router.replace({ pathname: "/web", params: { path: `my-trainings/${id}`, title: course.assignment.course.name } })} />
        </View>
      </>
    );
  }

  /* ---------------------------------------------------------- lesson view */
  if (lesson) {
    const current = sections[Math.min(revealed, sections.length - 1)]!;
    const gate = str(current.settings.gate) !== "none";
    const sectionDone = readOnly || !gate || current.blocks.every((block) => blockDone(block, courseQuizPassed));
    const lastSection = revealed >= sections.length - 1;
    const lessonDone = readOnly || lesson.blocks.every((block) => blockDone(block, courseQuizPassed));
    const nextIndex = lessonIndex + 1 < outline.length ? lessonIndex + 1 : -1;
    return (
      <>
        <Stack.Screen options={{ title: lesson.title, headerLeft: () => <Pressable onPress={() => { setLessonId(null); void load(); }} style={{ paddingRight: 12 }}><Ionicons name="list" size={24} color={COLORS.brand} /></Pressable> }} />
        <View style={{ height: 4, backgroundColor: COLORS.line }}><View style={{ height: 4, width: `${((revealed + 1) / sections.length) * 100}%`, backgroundColor: color }} /></View>
        <KeyboardSafe>
          <ScrollView ref={scroll} contentContainerStyle={[{ padding: 16, gap: 22, paddingBottom: insets.bottom + 40 }, layout.content]} keyboardShouldPersistTaps="handled">
            {banners}
            <View>
              <Text style={styles.h2}>Leçon {lessonIndex + 1}/{outline.length}{lesson.estimatedDurationMinutes ? ` · ${lesson.estimatedDurationMinutes} min` : ""}</Text>
              <Text style={{ fontSize: 24, fontWeight: "800", color: COLORS.ink, marginTop: 4 }}>{lesson.title}</Text>
            </View>
            {sections.slice(0, revealed + 1).map((section) => (
              <View key={section.key} style={{ gap: 22 }}>
                {section.header?.type === "section" && (str(section.settings.title) || str(section.settings.subtitle)) ? (
                  <View style={{ borderRadius: 20, padding: 22, backgroundColor: ["brand", "dark", "accent"].includes(str(section.settings.background)) ? (str(section.settings.background) === "dark" ? "#111827" : str(section.settings.background) === "accent" ? ctx.accent : color) : "#eef2ee" }}>
                    {(() => {
                      const dark = ["brand", "dark", "accent"].includes(str(section.settings.background));
                      return (
                        <>
                          {str(section.settings.title) ? <Text style={{ fontSize: 23, fontWeight: "800", color: dark ? "#fff" : COLORS.ink }}>{str(section.settings.title)}</Text> : null}
                          {str(section.settings.subtitle) ? <Text style={{ marginTop: 6, fontSize: 16, color: dark ? "rgba(255,255,255,.88)" : COLORS.inkSoft }}>{str(section.settings.subtitle)}</Text> : null}
                        </>
                      );
                    })()}
                  </View>
                ) : null}
                {section.header?.type === "section" && str(section.settings.imageDocumentId) ? (
                  <Image source={{ uri: ctx.media(section.header, str(section.settings.imageDocumentId)) ?? "", headers: ctx.headers }} style={{ width: "100%", aspectRatio: 16 / 9, borderRadius: 16 }} />
                ) : null}
                {section.blocks.map((block) => <LessonBlock key={block.id} block={block} ctx={ctx} />)}
              </View>
            ))}
            {!lastSection ? (
              <View style={{ gap: 6 }}>
                {!sectionDone ? <Text style={[styles.soft, { textAlign: "center" }]}>{t("Terminez les activités ci-dessus pour continuer.", "Finish the activities above to continue.")}</Text> : null}
                <Button big title={str(current.settings.buttonLabel) || t("Continuer", "Continue")} disabled={!sectionDone} onPress={advance} style={{ backgroundColor: color, borderColor: color }} />
              </View>
            ) : (
              <View style={{ gap: 8 }}>
                {!lessonDone ? <Text style={[styles.soft, { textAlign: "center" }]}>{t("Terminez les activités de la leçon pour passer à la suite.", "Finish the lesson’s activities to move on.")}</Text> : <Text style={{ textAlign: "center", fontWeight: "800", color: COLORS.good }}>{t("Leçon terminée ✓", "Lesson completed ✓")}</Text>}
                {nextIndex >= 0 ? <Button big title={t("Leçon suivante", "Next lesson")} disabled={!lessonDone && outline[nextIndex]!.lesson.sequential} onPress={() => { void load(); openLesson(nextIndex); }} style={{ backgroundColor: color, borderColor: color }} />
                  : <Button big title={t("Retour au sommaire", "Back to contents")} onPress={() => { setLessonId(null); void load(); }} style={{ backgroundColor: color, borderColor: color }} />}
              </View>
            )}
          </ScrollView>
        </KeyboardSafe>
      </>
    );
  }

  /* ---------------------------------------------------------- course page */
  const percent = Math.max(0, Math.min(100, Math.round(Number(course.assignment.progressPercent ?? 0))));
  const firstOpen = outline.findIndex((row, index) => row.lesson.progress.status !== "completed" && !isLocked(index));
  return (
    <>
      <Stack.Screen options={{ title: course.assignment.course.name, headerLeft: undefined }} />
      <ScrollView contentContainerStyle={[{ padding: 16, gap: 14, paddingBottom: insets.bottom + 40 }, layout.content]} refreshControl={<RefreshControl refreshing={false} onRefresh={() => void load()} />}>
        {banners}
        <View style={{ borderRadius: 22, overflow: "hidden", backgroundColor: color }}>
          {course.branding?.hasCover ? <Image source={{ uri: `${API_URL}/${org(`${base}/media/cover`)}`, headers: ctx.headers }} style={{ position: "absolute", width: "100%", height: "100%" }} resizeMode="cover" /> : null}
          {course.branding?.hasCover ? <View style={{ position: "absolute", width: "100%", height: "100%", backgroundColor: "rgba(0,0,0,.45)" }} /> : null}
          <View style={{ padding: 22, gap: 8 }}>
            <Text style={{ color: "rgba(255,255,255,.85)", fontWeight: "800", letterSpacing: 2, fontSize: 12, textTransform: "uppercase" }}>{course.assignment.course.category}</Text>
            <Text style={{ color: "#fff", fontSize: 26, fontWeight: "800" }}>{course.assignment.course.name}</Text>
            {course.assignment.course.summary ? <Text style={{ color: "rgba(255,255,255,.9)", fontSize: 15 }}>{course.assignment.course.summary}</Text> : null}
            <View style={{ height: 8, borderRadius: 4, backgroundColor: "rgba(255,255,255,.3)", marginTop: 8, overflow: "hidden" }}><View style={{ height: 8, width: `${percent}%`, backgroundColor: "#fff" }} /></View>
            <Text style={{ color: "#fff", fontWeight: "700" }}>{percent} %{course.assignment.dueOn ? ` · ${t("avant le", "due")} ${shortDay(course.assignment.dueOn)}` : ""}</Text>
          </View>
        </View>
        {course.assignment.status === "completed" ? (
          <Banner tone="good"><Text style={{ color: COLORS.ink, fontWeight: "700" }}>{t("Formation terminée. Bravo !", "Course completed. Well done!")}</Text><Pressable onPress={() => void certificate()}><Text style={{ marginTop: 6, color: COLORS.brand, fontWeight: "800" }}>{t("Voir mon certificat (PDF)", "View my certificate (PDF)")}</Text></Pressable></Banner>
        ) : course.assignment.status === "awaiting_review" ? (
          <Banner tone="info"><Text style={{ color: COLORS.ink }}>{t("Formation envoyée : en attente de validation par votre responsable.", "Course submitted: waiting for your manager’s approval.")}</Text></Banner>
        ) : firstOpen >= 0 ? (
          <Button big title={percent ? t("Continuer la formation", "Continue the course") : t("Commencer la formation", "Start the course")} onPress={() => openLesson(firstOpen)} style={{ backgroundColor: color, borderColor: color }} />
        ) : null}
        {course.modules.map((module) => (
          <View key={module.id} style={{ gap: 8 }}>
            <Text style={styles.h2}>{module.title}</Text>
            {module.lessons.map((row) => {
              const index = outline.findIndex((item) => item.lesson.id === row.id);
              const locked = isLocked(index);
              const done = row.progress.status === "completed";
              return (
                <Pressable key={row.id} disabled={locked} onPress={() => openLesson(index)} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: COLORS.line, backgroundColor: pressed ? "#eef2ee" : "#fff", opacity: locked ? 0.55 : 1 })}>
                  <Ionicons name={done ? "checkmark-circle" : locked ? "lock-closed" : row.progress.status === "in_progress" ? "play-circle" : "ellipse-outline"} size={26} color={done ? COLORS.good : locked ? COLORS.muted : color} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 16, fontWeight: "800", color: COLORS.ink }}>{row.title}</Text>
                    <Text style={styles.soft}>{[row.estimatedDurationMinutes ? `${row.estimatedDurationMinutes} min` : null, row.required ? t("obligatoire", "required") : t("facultatif", "optional"), locked ? t("terminez d’abord les leçons précédentes", "finish the previous lessons first") : null].filter(Boolean).join(" · ")}</Text>
                  </View>
                  {done ? <Pill tone="good">{t("Fait", "Done")}</Pill> : null}
                </Pressable>
              );
            })}
          </View>
        ))}
      </ScrollView>
    </>
  );
}
