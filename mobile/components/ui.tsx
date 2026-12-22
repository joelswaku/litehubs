import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { COLORS } from "@/lib/config";

export function Button({
  title, onPress, variant = "primary", disabled, loading, icon, style, big,
}: {
  title: string; onPress: () => void; variant?: "primary" | "secondary" | "danger" | "ghost"; disabled?: boolean; loading?: boolean; icon?: ReactNode; style?: StyleProp<ViewStyle>; big?: boolean;
}) {
  const palette = {
    primary: { bg: COLORS.brand, fg: "#fff", border: COLORS.brand },
    secondary: { bg: COLORS.card, fg: COLORS.ink, border: COLORS.line },
    danger: { bg: COLORS.bad, fg: "#fff", border: COLORS.bad },
    ghost: { bg: "transparent", fg: COLORS.inkSoft, border: "transparent" },
  }[variant];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        big && styles.big,
        { backgroundColor: palette.bg, borderColor: palette.border, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={palette.fg} /> : icon}
      <Text style={[styles.buttonText, big && styles.bigText, { color: palette.fg }]}>{title}</Text>
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Banner({ tone, children }: { tone: "good" | "warn" | "bad" | "info"; children: ReactNode }) {
  const colors = {
    good: [COLORS.goodBg, COLORS.good],
    warn: [COLORS.warnBg, COLORS.warn],
    bad: [COLORS.badBg, COLORS.bad],
    info: ["#eef2ff", "#3730a3"],
  }[tone];
  return <View style={[styles.banner, { backgroundColor: colors[0], borderColor: colors[1] }]}>{children}</View>;
}

export const styles = StyleSheet.create({
  button: { minHeight: 48, borderRadius: 14, borderWidth: 1, paddingHorizontal: 18, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  big: { minHeight: 64, borderRadius: 18 },
  buttonText: { fontSize: 16, fontWeight: "700" },
  bigText: { fontSize: 19 },
  card: { backgroundColor: COLORS.card, borderRadius: 18, borderWidth: 1, borderColor: COLORS.line, padding: 16 },
  banner: { borderRadius: 14, borderWidth: 1.5, padding: 14 },
  h1: { fontSize: 28, fontWeight: "800", color: COLORS.ink },
  h2: { fontSize: 13, fontWeight: "800", color: COLORS.muted, letterSpacing: 1.2, textTransform: "uppercase" },
  body: { fontSize: 16, color: COLORS.ink },
  soft: { fontSize: 14, color: COLORS.inkSoft },
  input: { minHeight: 52, borderRadius: 14, borderWidth: 1, borderColor: COLORS.line, backgroundColor: "#fff", paddingHorizontal: 14, fontSize: 17, color: COLORS.ink },
});
