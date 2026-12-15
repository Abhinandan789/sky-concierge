import { StyleSheet, Text, View } from "react-native";
import Svg, { Circle } from "react-native-svg";

import { palette, toneColor } from "../theme";

const SIZE = 88;
const STROKE = 7;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** The verdict score as a ring — readable at a glance, no chart needed. */
export function ScoreRing({
  score,
  tone,
}: {
  score: number;
  tone: "emerald" | "amber" | "rose";
}) {
  const color = toneColor[tone];
  const filled = Math.max(0, Math.min(10, score)) / 10;
  return (
    <View style={styles.wrap}>
      <Svg width={SIZE} height={SIZE}>
        <Circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          stroke="rgba(255, 255, 255, 0.09)"
          strokeWidth={STROKE}
          fill="none"
        />
        <Circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          stroke={color}
          strokeWidth={STROKE}
          strokeLinecap="round"
          strokeDasharray={`${CIRCUMFERENCE} ${CIRCUMFERENCE}`}
          strokeDashoffset={CIRCUMFERENCE * (1 - filled)}
          fill="none"
          transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
        />
      </Svg>
      <View style={styles.center}>
        <Text style={[styles.score, { color }]}>{score}</Text>
        <Text style={styles.outOf}>of 10</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: "center",
    height: SIZE,
    justifyContent: "center",
    width: SIZE,
  },
  center: {
    alignItems: "center",
    justifyContent: "center",
    position: "absolute",
  },
  score: {
    fontSize: 30,
    fontWeight: "700",
    letterSpacing: -1,
    lineHeight: 34,
  },
  outOf: {
    color: palette.dim,
    fontSize: 9,
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
});
