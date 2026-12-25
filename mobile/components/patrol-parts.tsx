import { Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { COLORS } from "@/lib/config";
import type { Round, ScanOutcome } from "@/lib/patrol";
import { Banner, Card, styles } from "./ui";
import { dateLocale, tr } from "@/lib/i18n";

const time = (iso: string) => new Date(iso).toLocaleTimeString(dateLocale(), { hour: "2-digit", minute: "2-digit" });

export function Outcome({ outcome }: { outcome: ScanOutcome | null }) {
  if (!outcome) return null;
  if (outcome.kind === "error")
    return (
      <Banner tone="bad">
        <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
          <Ionicons name="close-circle" size={26} color={COLORS.bad} />
          <Text style={{ flex: 1, fontSize: 16, fontWeight: "700", color: COLORS.bad }}>{outcome.message}</Text>
        </View>
      </Banner>
    );
  if (outcome.kind === "offline")
    return (
      <Banner tone="info">
        <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
          <Ionicons name="cloud-offline" size={26} color="#3730a3" />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 18, fontWeight: "800", color: COLORS.ink }}>{outcome.checkpoint?.name ?? tr("Point scanné", "Checkpoint scanned")}</Text>
            <Text style={styles.soft}>{tr("Scan du", "Scan at")} {time(outcome.at)}.</Text>
          </View>
        </View>
      </Banner>
    );
  const { result } = outcome;
  const warn = result.scan.outOfRange || result.scan.outOfOrder;
  return (
    <Banner tone={warn ? "warn" : "good"}>
      <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
        <Ionicons name={warn ? "warning" : "checkmark-circle"} size={28} color={warn ? COLORS.warn : COLORS.good} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontSize: 18, fontWeight: "800", color: COLORS.ink }}>{result.checkpoint.name}</Text>
          <Text style={styles.soft}>
            {result.duplicate ? tr("Déjà enregistré il y a un instant.", "Already saved a moment ago.") : `${tr("Enregistré à", "Saved at")} ${time(result.scan.scannedAt)}`}
            {result.scan.verified ? tr(" · étiquette vérifiée", " · tag verified") : ""}
          </Text>
          {result.roundStarted ? <Text style={{ color: COLORS.good, fontWeight: "700" }}>{tr("Ronde commencée.", "Patrol started.")}</Text> : null}
          {result.scan.outOfRange ? <Text style={{ fontWeight: "700", color: COLORS.warn }}>{tr("Votre position est loin de ce point.", "You are far from this checkpoint.")}</Text> : null}
          {result.scan.outOfOrder ? <Text style={{ fontWeight: "700", color: COLORS.warn }}>{tr("Ce point n’était pas le suivant du parcours.", "This was not the next checkpoint on the route.")}</Text> : null}
          {result.round?.status === "completed" ? <Text style={{ fontWeight: "800", color: COLORS.good }}>{tr("Ronde terminée. Bravo !", "Patrol completed. Well done!")}</Text> : null}
        </View>
      </View>
    </Banner>
  );
}

export function RoundCard({ round, offlineDone }: { round: Round; offlineDone: Set<string> }) {
  const isDone = (id: string, scanned: boolean) => scanned || offlineDone.has(id);
  const done = round.checkpoints.filter((point) => isDone(point.id, Boolean(point.scan))).length;
  const next = round.checkpoints.find((point) => !isDone(point.id, Boolean(point.scan)));
  return (
    <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <View>
          <Text style={styles.h2}>{tr("Ronde en cours", "Patrol in progress")}</Text>
          <Text style={{ fontSize: 19, fontWeight: "800", color: COLORS.ink }}>{round.routeName}</Text>
        </View>
        <Text style={{ fontSize: 28, fontWeight: "900", color: COLORS.brand }}>{done}/{round.total}</Text>
      </View>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: COLORS.line, overflow: "hidden" }}>
        <View style={{ height: 8, width: `${round.total ? (done / round.total) * 100 : 0}%`, backgroundColor: COLORS.brand }} />
      </View>
      {round.checkpoints.map((point) => {
        const scanned = isDone(point.id, Boolean(point.scan));
        return (
          <View key={point.id} style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderRadius: 12, backgroundColor: scanned ? COLORS.goodBg : point.id === next?.id ? "#e7f3ea" : "#f3f4f6", borderWidth: point.id === next?.id ? 2 : 0, borderColor: COLORS.brand }}>
            <Ionicons name={scanned ? "checkmark-circle" : "ellipse-outline"} size={22} color={scanned ? COLORS.good : COLORS.muted} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: "700", color: COLORS.ink }}>{point.position}. {point.name}</Text>
              {point.zone ? <Text style={[styles.soft, { fontSize: 12 }]}>{point.zone}</Text> : null}
            </View>
            <Text style={styles.soft}>{point.scan ? time(point.scan.scannedAt) : offlineDone.has(point.id) ? tr("hors ligne", "offline") : point.id === next?.id ? tr("Suivant", "Next") : ""}</Text>
          </View>
        );
      })}
    </Card>
  );
}
