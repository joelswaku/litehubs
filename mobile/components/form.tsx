/** Big, simple form pieces shared by every native screen. */
import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { COLORS } from "@/lib/config";
import { addDays, longDay, today } from "@/lib/format";
import { Card, styles } from "./ui";
import { tr } from "@/lib/i18n";

export function NumberField({ label, value, onChange, unit, big, hint }: { label: string; value: string; onChange: (value: string) => void; unit?: string; big?: boolean; hint?: string }) {
  const number = Number(value.replace(",", ".")) || 0;
  const step = (delta: number) => onChange(String(Math.max(0, number + delta)));
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontSize: 15, fontWeight: "700", color: COLORS.ink }}>{label}</Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {big ? <Pressable onPress={() => step(-1)} style={stepper}><Ionicons name="remove" size={24} color={COLORS.ink} /></Pressable> : null}
        <View style={{ flex: 1, flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: COLORS.line, borderRadius: 14, backgroundColor: "#fff", paddingHorizontal: 14 }}>
          <TextInput value={value} onChangeText={(text) => onChange(text.replace(/[^0-9.,]/g, ""))} keyboardType="decimal-pad" placeholder="0" style={{ flex: 1, minHeight: 54, fontSize: 22, fontWeight: "800", color: COLORS.ink, textAlign: big ? "center" : "left" }} />
          {unit ? <Text style={{ fontSize: 16, color: COLORS.inkSoft, fontWeight: "600" }}>{unit}</Text> : null}
        </View>
        {big ? <Pressable onPress={() => step(1)} style={stepper}><Ionicons name="add" size={24} color={COLORS.ink} /></Pressable> : null}
      </View>
      {hint ? <Text style={styles.soft}>{hint}</Text> : null}
    </View>
  );
}
const stepper = { width: 54, height: 54, borderRadius: 14, borderWidth: 1, borderColor: COLORS.line, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" } as const;

export function TextField({ label, value, onChange, placeholder, multiline }: { label?: string; value: string; onChange: (value: string) => void; placeholder?: string; multiline?: boolean }) {
  return (
    <View style={{ gap: 6 }}>
      {label ? <Text style={{ fontSize: 15, fontWeight: "700", color: COLORS.ink }}>{label}</Text> : null}
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} multiline={multiline}
        style={[styles.input, multiline ? { minHeight: 96, textAlignVertical: "top", paddingTop: 12 } : null]} />
    </View>
  );
}

export function Chips({ options, value, onChange }: { options: Array<[string, string]>; value: string; onChange: (value: string) => void }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {options.map(([key, label]) => (
        <Pressable key={key} onPress={() => onChange(key)} style={{ paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999, borderWidth: 1.5, borderColor: value === key ? COLORS.brand : COLORS.line, backgroundColor: value === key ? COLORS.goodBg : "#fff" }}>
          <Text style={{ fontWeight: value === key ? "800" : "600", color: COLORS.ink }}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** A day picker without a calendar: ‹ day › and two shortcuts. */
export function DateField({ label, value, onChange, max }: { label: string; value: string; onChange: (value: string) => void; max?: string }) {
  const next = addDays(value, 1);
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontSize: 15, fontWeight: "700", color: COLORS.ink }}>{label}</Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Pressable onPress={() => onChange(addDays(value, -1))} style={stepper}><Ionicons name="chevron-back" size={22} color={COLORS.ink} /></Pressable>
        <View style={{ flex: 1, minHeight: 54, borderWidth: 1, borderColor: COLORS.line, borderRadius: 14, backgroundColor: "#fff", alignItems: "center", justifyContent: "center", paddingHorizontal: 8 }}>
          <Text style={{ fontSize: 16, fontWeight: "800", color: COLORS.ink, textAlign: "center" }}>{longDay(value)}</Text>
        </View>
        <Pressable disabled={Boolean(max && next > max)} onPress={() => onChange(next)} style={[stepper, max && next > max ? { opacity: 0.35 } : null]}><Ionicons name="chevron-forward" size={22} color={COLORS.ink} /></Pressable>
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Pressable onPress={() => onChange(today())}><Text style={{ color: COLORS.brand, fontWeight: "700" }}>{tr("Aujourd’hui", "Today")}</Text></Pressable>
        {!max || today(1) <= max ? <Pressable onPress={() => onChange(today(1))}><Text style={{ color: COLORS.brand, fontWeight: "700" }}>· Demain</Text></Pressable> : null}
      </View>
    </View>
  );
}

export function Section({ icon, title, right, children }: { icon: string; title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: COLORS.goodBg, alignItems: "center", justifyContent: "center" }}>
          <Ionicons name={icon as never} size={20} color={COLORS.brand} />
        </View>
        <Text style={{ flex: 1, fontSize: 18, fontWeight: "800", color: COLORS.ink }}>{title}</Text>
        {right}
      </View>
      {children}
    </Card>
  );
}

const TONES = { good: [COLORS.goodBg, COLORS.good], warn: [COLORS.warnBg, COLORS.warn], bad: [COLORS.badBg, COLORS.bad], info: ["#e0e7ff", "#3730a3"], muted: ["#f3f4f6", COLORS.inkSoft] } as const;
export type Tone = keyof typeof TONES;
export function Pill({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <View style={{ alignSelf: "flex-start", backgroundColor: TONES[tone][0], borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
      <Text style={{ color: TONES[tone][1], fontWeight: "800", fontSize: 12 }}>{children}</Text>
    </View>
  );
}

/** One tappable line in a list. */
export function ListRow({ title, subtitle, right, onPress, icon, iconColor = COLORS.brand }: { title: string; subtitle?: string; right?: ReactNode; onPress?: () => void; icon?: string; iconColor?: string }) {
  return (
    <Pressable disabled={!onPress} onPress={onPress} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 16, backgroundColor: pressed ? "#eef2ee" : COLORS.card, borderWidth: 1, borderColor: COLORS.line })}>
      {icon ? <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: COLORS.goodBg, alignItems: "center", justifyContent: "center" }}><Ionicons name={icon as never} size={20} color={iconColor} /></View> : null}
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={{ fontSize: 16, fontWeight: "800", color: COLORS.ink }}>{title}</Text>
        {subtitle ? <Text style={styles.soft}>{subtitle}</Text> : null}
      </View>
      {right}
      {onPress ? <Ionicons name="chevron-forward" size={18} color={COLORS.muted} /> : null}
    </Pressable>
  );
}

export function Empty({ icon, text }: { icon: string; text: string }) {
  return (
    <View style={{ alignItems: "center", padding: 32, gap: 8 }}>
      <Ionicons name={icon as never} size={40} color={COLORS.muted} />
      <Text style={{ color: COLORS.inkSoft, fontSize: 16, textAlign: "center" }}>{text}</Text>
    </View>
  );
}

export function Loading() {
  return <ActivityIndicator style={{ marginTop: 40 }} color={COLORS.brand} size="large" />;
}

/** Big number tile. */
export function Stat({ label, value, tone }: { label: string; value: string; tone?: "good" | "warn" | "bad" }) {
  return (
    <View style={{ flex: 1, minWidth: 130, backgroundColor: COLORS.card, borderRadius: 16, borderWidth: 1, borderColor: COLORS.line, padding: 14, gap: 4 }}>
      <Text style={{ fontSize: 24, fontWeight: "800", color: tone === "bad" ? COLORS.bad : tone === "warn" ? COLORS.warn : COLORS.ink }}>{value}</Text>
      <Text style={styles.soft}>{label}</Text>
    </View>
  );
}
