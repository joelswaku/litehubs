import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Modal, Platform, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { CameraView, useCameraPermissions } from "expo-camera";
import { ApiError, OfflineError, useAuth } from "@/lib/auth";
import { cached, useOutbox } from "@/lib/outbox";
import { COLORS, SITE_URL } from "@/lib/config";
import { buzz, cancelNfc, currentPosition, linkCodeFrom, newId, nfcAvailable, nfcCancelled, nfcEnabled, openNfcSettings, programTag, readTag, viaQr } from "@/lib/device";
import { clearOfflineScans, offlineScans, recordScan, type MyPatrol, type Round, type ScanOutcome } from "@/lib/patrol";
import { Outcome, RoundCard } from "@/components/patrol-parts";
import { Banner, Button, Card, styles } from "@/components/ui";
import { useLayout } from "@/lib/layout";
import { useBottomSpace } from "@/lib/keyboard";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tr, useT } from "@/lib/i18n";

export default function PatrolScreen() {
  const { api, org, user, can, orgSlug } = useAuth();
  const { online, add, pending, flush } = useOutbox();
  const [data, setData] = useState<MyPatrol | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<ScanOutcome | null>(null);
  const [offlineDone, setOfflineDone] = useState<Set<string>>(new Set());
  const [hasNfc, setHasNfc] = useState<boolean | null>(null);
  const [scanning, setScanning] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [programOpen, setProgramOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const loop = useRef(false);
  useT(); // re-render when the language changes
  const layout = useLayout();
  const organizationId = user?.activeOrganization?.id ?? "";
  const scansPending = pending.filter((item) => item.kind === "scan").length;

  const load = useCallback(async () => {
    try {
      const result = await cached(`patrol.${orgSlug}`, () => api<MyPatrol>("GET", org("patrols/me")));
      setData(result.data);
      setSavedAt(result.offline ? result.savedAt : null);
      setError(null);
    } catch (cause) {
      setError(cause instanceof OfflineError ? tr("Pas de réseau et aucune ronde enregistrée sur ce téléphone. Ouvrez cet écran une fois avec le réseau.", "No network and no patrol saved on this phone. Open this screen once with the network.") : cause instanceof Error ? cause.message : String(cause));
    }
    if (user) {
      // Points scanned offline are shown until the server has them.
      if (!scansPending) { await clearOfflineScans(user.id); setOfflineDone(new Set()); }
      else setOfflineDone(new Set((await offlineScans(user.id)).map((item) => item.checkpointId)));
    }
  }, [api, org, orgSlug, user, scansPending]);

  useFocusEffect(useCallback(() => { void load(); return () => { loop.current = false; void cancelNfc(); setScanning(false); }; }, [load]));
  useEffect(() => { void nfcAvailable().then(setHasNfc); }, []);
  useEffect(() => { if (online && scansPending === 0) void load(); }, [online, scansPending, load]);

  const handle = async (method: "nfc" | "qr" | "link", tagUid: string | null, url: string | null) => {
    const outcomeNow = await recordScan({
      api, orgPath: org, organizationId, userId: user!.id, method, tagUid, linkCode: linkCodeFrom(url),
      roundId: data?.round?.id ?? null, fingerprints: data?.fingerprints ?? [], queue: add,
    });
    setOutcome(outcomeNow);
    if (outcomeNow.kind === "error") void buzz.error();
    else if (outcomeNow.kind === "online" && (outcomeNow.result.scan.outOfRange || outcomeNow.result.scan.outOfOrder)) void buzz.warn();
    else void buzz.ok();
    if (outcomeNow.kind === "online") void load();
    if (outcomeNow.kind === "offline" && outcomeNow.checkpoint) setOfflineDone((current) => new Set(current).add(outcomeNow.checkpoint!.checkpointId));
  };

  const scanNfc = async () => {
    if (!(await nfcEnabled())) {
      Alert.alert(tr("NFC désactivé", "NFC is off"), tr("Activez le NFC dans les réglages du téléphone.", "Turn on NFC in the phone settings."), [{ text: tr("Annuler", "Cancel"), style: "cancel" }, { text: tr("Réglages", "Settings"), onPress: () => void openNfcSettings() }]);
      return;
    }
    setScanning(true);
    // Android keeps listening between points; iPhone asks for each one.
    loop.current = Platform.OS === "android";
    do {
      try {
        const tag = await readTag(tr("Approchez le haut du téléphone de l’étiquette", "Hold the top of the phone near the tag"));
        await handle("nfc", tag.serialNumber, tag.url);
      } catch (cause) {
        if (!nfcCancelled(cause)) setOutcome({ kind: "error", message: tr("Lecture de l’étiquette impossible. Réessayez en tenant le téléphone immobile.", "Could not read the tag. Try again holding the phone still.") });
        loop.current = false;
      }
      if (loop.current) await new Promise((resolve) => setTimeout(resolve, 900));
    } while (loop.current);
    setScanning(false);
  };
  const stop = () => { loop.current = false; void cancelNfc(); setScanning(false); };

  const startRound = async (routeId: string) => {
    setBusy(true);
    try { await api("POST", org("patrols/rounds"), { routeId }); await load(); }
    catch (cause) { Alert.alert(tr("Impossible", "Not possible"), cause instanceof OfflineError ? tr("Pas de réseau : scannez directement le premier point, la ronde commencera toute seule.", "No network: scan the first checkpoint directly, the patrol will start by itself.") : cause instanceof Error ? cause.message : String(cause)); }
    finally { setBusy(false); }
  };
  const finishRound = (round: Round) => {
    const missing = round.total - round.done;
    const finish = async () => {
      setBusy(true);
      try { stop(); await flush(); await api("POST", org(`patrols/rounds/${round.id}/finish`), {}); setOutcome(null); await load(); }
      catch (cause) { Alert.alert(tr("Impossible", "Not possible"), cause instanceof OfflineError ? tr("Pas de réseau : la ronde sera fermée quand vous serez connecté.", "No network: the patrol will be closed when you are connected.") : cause instanceof Error ? cause.message : String(cause)); }
      finally { setBusy(false); }
    };
    if (missing > 0) Alert.alert(tr("Terminer la ronde ?", "Finish the patrol?"), tr(`${missing} point(s) non scanné(s).`, `${missing} checkpoint(s) not scanned.`), [{ text: tr("Annuler", "Cancel"), style: "cancel" }, { text: tr("Terminer", "Finish"), style: "destructive", onPress: () => void finish() }]);
    else void finish();
  };

  // A round started offline: show the route of the scanned points.
  const round = useMemo<Round | null>(() => {
    if (data?.round) return data.round;
    if (!offlineDone.size || !data) return null;
    const route = data.routes.find((item) => item.checkpoints.some((point) => offlineDone.has(point.id)));
    if (!route) return null;
    return { id: "", routeId: route.id, routeName: route.name, status: "in_progress", startedAt: "", total: route.checkpoints.length, done: 0, checkpoints: route.checkpoints.map((point) => ({ ...point, zone: point.zone ?? null, scan: null })) };
  }, [data, offlineDone]);

  return (
    <ScrollView contentContainerStyle={[{ padding: 16, gap: 14, paddingBottom: 48 }, layout.content]} refreshControl={<RefreshControl refreshing={false} onRefresh={() => { void flush(); void load(); }} />}>
      {!online || savedAt ? (
        <Banner tone="warn">
          <Text style={{ fontWeight: "700", color: COLORS.warn }}>{tr("Pas de réseau", "No network")}</Text>
          <Text style={{ color: COLORS.ink }}>{tr("Les scans ne peuvent pas être enregistrés sans réseau. Attendez le retour du réseau.", "Scans cannot be saved without network. Wait for the network to come back.")}</Text>
        </Banner>
      ) : scansPending ? <Banner tone="info"><Text style={{ color: COLORS.ink }}>{tr(`${scansPending} scan(s) en cours d’envoi…`, `${scansPending} scan(s) being sent…`)}</Text></Banner> : null}
      {error ? <Banner tone="bad"><Text style={{ color: COLORS.bad }}>{error}</Text></Banner> : null}

      <Card style={{ gap: 12 }}>
        {hasNfc === false ? (
          <Text style={styles.soft}>{tr("Ce téléphone n’a pas de NFC : utilisez le QR code.", "This phone has no NFC: use the QR code.")}</Text>
        ) : scanning && Platform.OS === "android" ? (
          <View style={{ alignItems: "center", gap: 10 }}>
            <Ionicons name="radio-outline" size={56} color={COLORS.brand} />
            <Text style={{ fontSize: 18, fontWeight: "800", color: COLORS.ink, textAlign: "center" }}>{tr("Approchez le téléphone de l’étiquette", "Hold the phone near the tag")}</Text>
            <Text style={styles.soft}>{tr("Le scan reste actif : allez au point suivant.", "Scanning stays on: go to the next checkpoint.")}</Text>
            <Button title={tr("Arrêter le scan", "Stop scanning")} variant="secondary" onPress={stop} />
          </View>
        ) : (
          <Button title={tr("Scanner une étiquette", "Scan a tag")} big onPress={() => void scanNfc()} disabled={!hasNfc || !user} icon={<Ionicons name="radio-outline" size={24} color="#fff" />} />
        )}
        <Button title={tr("Scanner un QR code", "Scan a QR code")} variant="secondary" onPress={() => setQrOpen(true)} icon={<Ionicons name="qr-code-outline" size={20} color={COLORS.ink} />} />
      </Card>

      <Outcome outcome={outcome} />

      {round ? (
        <>
          <RoundCard round={round} offlineDone={offlineDone} />
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Button style={{ flex: 1 }} title={tr("Signaler", "Report")} variant="secondary" onPress={() => setReportOpen(true)} icon={<Ionicons name="flag-outline" size={18} color={COLORS.ink} />} />
            {round.id ? <Button style={{ flex: 1 }} title={tr("Terminer", "Finish")} variant="secondary" loading={busy} onPress={() => finishRound(round)} /> : null}
          </View>
        </>
      ) : (
        <View style={{ gap: 10 }}>
          <Text style={styles.h2}>{tr("Commencer une ronde", "Start a patrol")}</Text>
          {data?.routes.length ? data.routes.map((route) => (
            <Card key={route.id} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 16, fontWeight: "800", color: COLORS.ink }}>{route.name}</Text>
                <Text style={styles.soft}>{route.checkpoints.length} {tr("points", "checkpoints")} · {route.startTime}–{route.endTime}{route.onDuty ? ` · ${tr("en service", "on duty")}` : ""}</Text>
              </View>
              <Button title={tr("Commencer", "Start")} onPress={() => void startRound(route.id)} loading={busy} />
            </Card>
          )) : data ? <Text style={styles.soft}>{tr("Aucun parcours. Votre responsable les crée sur litehubs.com.", "No routes. Your manager creates them on litehubs.com.")}</Text> : null}
          <Text style={[styles.soft, { fontSize: 13 }]}>{tr("Vous pouvez aussi scanner directement le premier point : la ronde commence toute seule.", "You can also scan the first checkpoint directly: the patrol starts by itself.")}</Text>
          <Button title={tr("Signaler un problème", "Report a problem")} variant="secondary" onPress={() => setReportOpen(true)} icon={<Ionicons name="flag-outline" size={18} color={COLORS.ink} />} />
        </View>
      )}

      {can("patrols.manage") ? (
        <Button title={tr("Programmer une étiquette (responsable)", "Program a tag (manager)")} variant="ghost" onPress={() => setProgramOpen(true)} icon={<Ionicons name="construct-outline" size={18} color={COLORS.inkSoft} />} />
      ) : null}

      <QrScanner open={qrOpen} onClose={() => setQrOpen(false)} onCode={(url) => { setQrOpen(false); void handle(viaQr(url) ? "qr" : "link", null, url); }} />
      <ReportSheet open={reportOpen} onClose={() => setReportOpen(false)} checkpoints={round?.checkpoints ?? []} defaultId={outcome?.kind === "online" ? outcome.result.checkpoint.id : outcome?.kind === "offline" ? outcome.checkpoint?.checkpointId ?? null : null} />
      <ProgramSheet open={programOpen} onClose={() => setProgramOpen(false)} />
    </ScrollView>
  );
}

function QrScanner({ open, onClose, onCode }: { open: boolean; onClose: () => void; onCode: (url: string) => void }) {
  const [permission, request] = useCameraPermissions();
  const done = useRef(false);
  const insets = useSafeAreaInsets();
  useEffect(() => { if (open) { done.current = false; if (!permission?.granted) void request(); } }, [open, permission?.granted, request]);
  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: "#000" }}>
        {permission?.granted ? (
          <CameraView style={{ flex: 1 }} barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
            onBarcodeScanned={({ data }) => { if (done.current || !linkCodeFrom(data)) return; done.current = true; onCode(data); }} />
        ) : (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}><Text style={{ color: "#fff", textAlign: "center" }}>{tr("Autorisez l’appareil photo pour scanner le QR code.", "Allow the camera to scan the QR code.")}</Text></View>
        )}
        <View style={{ position: "absolute", bottom: insets.bottom + 24, left: 24, right: 24, alignItems: "center" }}><View style={{ width: "100%", maxWidth: 420 }}><Button title={tr("Fermer", "Close")} variant="secondary" onPress={onClose} /></View></View>
      </View>
    </Modal>
  );
}

function ReportSheet({ open, onClose, checkpoints, defaultId }: { open: boolean; onClose: () => void; checkpoints: Array<{ id: string; name: string }>; defaultId: string | null }) {
  const { api, org } = useAuth();
  const { add } = useOutbox();
  const [severity, setSeverity] = useState<"info" | "warning" | "urgent">("warning");
  const [checkpointId, setCheckpointId] = useState<string | null>(defaultId);
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const layout = useLayout();
  const bottom = useBottomSpace(20);
  useEffect(() => { if (open) { setCheckpointId(defaultId); setSent(null); setDescription(""); } }, [open, defaultId]);
  const send = async () => {
    setBusy(true);
    const position = await currentPosition(5000);
    const body = { severity, description: description.trim(), checkpointId, ...(position ?? {}) };
    const sendKey = newId();
    try {
      await api("POST", org("patrols/reports"), body, { idempotencyKey: sendKey });
      setSent(severity === "info" ? tr("Enregistré.", "Saved.") : tr("Envoyé : votre responsable est prévenu.", "Sent: your manager has been notified."));
    } catch (cause) {
      if (cause instanceof OfflineError) { Alert.alert(tr("Pas de réseau", "No network"), tr("Rien n’a été envoyé. Réessayez quand le réseau revient.", "Nothing was sent. Try again when the network is back.")); return; } else Alert.alert(tr("Erreur", "Error"), cause instanceof ApiError ? cause.message : String(cause));
    } finally {
      setBusy(false);
      void buzz.ok();
    }
  };
  return (
    <Modal visible={open} animationType="slide" transparent onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,.45)", justifyContent: layout.tablet ? "center" : "flex-end" }}>
        <View style={[{ backgroundColor: "#fff", borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: layout.tablet ? 20 : bottom, gap: 12 }, layout.sheet, layout.tablet && bottom > 40 ? { marginBottom: bottom } : null]}>
          <Text style={{ fontSize: 20, fontWeight: "800", color: COLORS.ink }}>{tr("Signaler un problème", "Report a problem")}</Text>
          {sent ? (
            <>
              <Banner tone="good"><Text style={{ color: COLORS.ink }}>{sent}</Text></Banner>
              <Button title={tr("Fermer", "Close")} onPress={onClose} />
            </>
          ) : (
            <>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {(["info", "warning", "urgent"] as const).map((level) => (
                  <Pressable key={level} onPress={() => setSeverity(level)} style={{ flex: 1, padding: 12, borderRadius: 12, borderWidth: 2, alignItems: "center",
                    borderColor: severity === level ? (level === "urgent" ? COLORS.bad : level === "warning" ? COLORS.warn : COLORS.brand) : COLORS.line,
                    backgroundColor: severity === level ? (level === "urgent" ? COLORS.badBg : level === "warning" ? COLORS.warnBg : COLORS.goodBg) : "#fff" }}>
                    <Text style={{ fontWeight: "800", color: COLORS.ink }}>{level === "info" ? tr("Note", "Note") : level === "warning" ? tr("Problème", "Problem") : tr("Urgent", "Urgent")}</Text>
                  </Pressable>
                ))}
              </View>
              {checkpoints.length ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  {checkpoints.map((point) => (
                    <Pressable key={point.id} onPress={() => setCheckpointId(checkpointId === point.id ? null : point.id)} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1.5, borderColor: checkpointId === point.id ? COLORS.brand : COLORS.line }}>
                      <Text style={{ color: COLORS.ink, fontWeight: checkpointId === point.id ? "800" : "500" }}>{point.name}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              ) : null}
              <TextInput style={[styles.input, { minHeight: 110, textAlignVertical: "top", paddingTop: 12 }]} multiline placeholder={tr("Qu’avez-vous vu ? ex. portail ouvert, lampe cassée…", "What did you see? e.g. gate open, broken lamp…")} value={description} onChangeText={setDescription} />
              <View style={{ flexDirection: "row", gap: 10 }}>
                <Button style={{ flex: 1 }} title={tr("Annuler", "Cancel")} variant="secondary" onPress={onClose} />
                <Button style={{ flex: 1 }} title={tr("Envoyer", "Send")} onPress={() => void send()} loading={busy} disabled={!description.trim()} />
              </View>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

/** Supervisor: link a new tag to a checkpoint and write its link, in one touch (iPhone and Android). */
function ProgramSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { api, org, orgSlug } = useAuth();
  const [points, setPoints] = useState<Array<{ id: string; name: string; hasTag: boolean; linkCode?: string }>>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const layout = useLayout();
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (!open) return;
    setMessage(null);
    api<{ checkpoints: Array<{ id: string; name: string; hasTag: boolean; linkCode?: string; isActive: boolean }> }>("GET", org("patrols/checkpoints"))
      .then((result) => setPoints(result.checkpoints.filter((point) => point.isActive)))
      .catch((cause) => setMessage(cause instanceof OfflineError ? tr("Le réseau est nécessaire pour programmer une étiquette.", "A network connection is needed to program a tag.") : String(cause)));
  }, [open, api, org]);
  const program = async (point: { id: string; name: string; linkCode?: string }) => {
    if (!point.linkCode) return;
    setBusy(point.id);
    setMessage(null);
    try {
      const serial = await programTag(`${SITE_URL}/${orgSlug}/patrol-scan/${point.linkCode}`, tr(`Approchez l’étiquette pour « ${point.name} »`, `Hold the tag near the phone for “${point.name}”`));
      if (!serial) throw new Error(tr("Numéro de l’étiquette illisible : utilisez des NTAG213/215.", "Tag number unreadable: use NTAG213/215 tags."));
      await api("PATCH", org(`patrols/checkpoints/${point.id}`), { tagUid: serial });
      void buzz.ok();
      setMessage(tr(`✓ « ${point.name} » : étiquette associée et programmée.`, `✓ “${point.name}”: tag linked and programmed.`));
      setPoints((list) => list.map((item) => (item.id === point.id ? { ...item, hasTag: true } : item)));
    } catch (cause) {
      if (!nfcCancelled(cause)) { void buzz.error(); setMessage(cause instanceof Error ? cause.message : String(cause)); }
    } finally {
      setBusy(null);
    }
  };
  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose}>
      <ScrollView contentContainerStyle={[{ padding: 20, paddingTop: insets.top + 20, paddingBottom: insets.bottom + 20, gap: 12 }, layout.content]}>
        <Text style={styles.h1}>{tr("Programmer une étiquette", "Program a tag")}</Text>
        <Text style={styles.soft}>{tr("Choisissez le point, puis approchez l’étiquette neuve : le téléphone lit son numéro (scans vérifiés) et y écrit le lien du point.", "Choose the checkpoint, then hold the new tag near the phone: the phone reads its number (verified scans) and writes the checkpoint link on it.")}</Text>
        {message ? <Banner tone={message.startsWith("✓") ? "good" : "warn"}><Text style={{ color: COLORS.ink }}>{message}</Text></Banner> : null}
        {points.map((point) => (
          <Card key={point.id} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: "800", color: COLORS.ink }}>{point.name}</Text>
              <Text style={styles.soft}>{point.hasTag ? tr("Étiquette associée", "Tag linked") : tr("Pas d’étiquette", "No tag")}</Text>
            </View>
            <Button title={point.hasTag ? tr("Remplacer", "Replace") : tr("Programmer", "Program")} variant={point.hasTag ? "secondary" : "primary"} loading={busy === point.id} onPress={() => void program(point)} />
          </Card>
        ))}
        <Button title={tr("Fermer", "Close")} variant="secondary" onPress={onClose} />
      </ScrollView>
    </Modal>
  );
}
