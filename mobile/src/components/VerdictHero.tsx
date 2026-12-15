import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, Text, View } from "react-native";

import type { SkyVerdict } from "@sky/core/verdict";

import { palette, toneColor, toneWash } from "../theme";
import { ScoreRing } from "./ScoreRing";

/**
 * The answer to "is tonight worth it?" — the first thing a person sees.
 * The colour wash and the ring both follow the verdict tone.
 */
export function VerdictHero({ verdict }: { verdict: SkyVerdict }) {
  const accent = toneColor[verdict.tone];
  return (
    <LinearGradient
      colors={[toneWash[verdict.tone], "rgba(8, 10, 20, 0.92)"]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.hero}
    >
      <View style={styles.topRow}>
        <View style={styles.headlineWrap}>
          <Text style={[styles.kicker, { color: accent }]}>
            TONIGHT&apos;S VERDICT
          </Text>
          <Text style={styles.headline}>{verdict.headline}</Text>
        </View>
        <ScoreRing score={verdict.score} tone={verdict.tone} />
      </View>
      <Text style={styles.sentence}>{verdict.sentence}</Text>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  hero: {
    borderColor: palette.border,
    borderRadius: 28,
    borderWidth: 1,
    gap: 14,
    padding: 20,
  },
  topRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
  },
  headlineWrap: {
    flex: 1,
    gap: 6,
  },
  kicker: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 1.8,
  },
  headline: {
    color: palette.text,
    fontSize: 24,
    fontWeight: "700",
    letterSpacing: -0.4,
    lineHeight: 29,
  },
  sentence: {
    color: palette.textSoft,
    fontSize: 13,
    lineHeight: 20,
    opacity: 0.9,
  },
});
