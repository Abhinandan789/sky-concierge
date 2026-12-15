import { StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Line, Path } from "react-native-svg";

import { formatCompass } from "@sky/core/format";
import type { IssPass } from "@sky/core/types";

import { palette } from "../theme";

const WIDTH = 300;
const HEIGHT = 150;
const CX = WIDTH / 2;
const CY = HEIGHT - 22;
const RADIUS = 118;
/** Pixels per degree of azimuth; keeps the arc inside the card. */
const PX_PER_DEGREE = RADIUS / 45;

/**
 * The path of a pass across the sky, centred on its peak. Horizontal
 * distance is the angle from the peak's compass direction, so the arc always
 * reads left-to-right, wherever in the sky the pass is.
 */
export function PassArc({ pass }: { pass: IssPass }) {
  const peakAzimuth = pass.maxAzimuthDeg;

  const project = (azimuthDeg: number, elevationDeg: number) => {
    const elevation = (Math.max(0, elevationDeg) * Math.PI) / 180;
    const offset = (azimuthDeg - peakAzimuth) * PX_PER_DEGREE * Math.cos(elevation);
    return {
      x: Math.max(CX - RADIUS, Math.min(CX + RADIUS, CX + offset)),
      y: CY - RADIUS * Math.sin(elevation),
    };
  };

  const samples = pass.pathAzEl ?? [
    { az: pass.riseAzimuthDeg ?? peakAzimuth, el: 0 },
    { az: peakAzimuth, el: pass.maxElevationDeg },
    { az: pass.setAzimuthDeg ?? peakAzimuth, el: 0 },
  ];
  const points = samples.map((sample) => project(sample.az, sample.el));
  const path = points
    .map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`)
    .join(" ");
  const peak = project(peakAzimuth, pass.maxElevationDeg);
  const first = points[0];
  const last = points[points.length - 1];

  return (
    <View style={styles.wrap}>
      <Svg width={WIDTH} height={HEIGHT}>
        <Line
          x1={CX - RADIUS - 8}
          y1={CY}
          x2={CX + RADIUS + 8}
          y2={CY}
          stroke="rgba(255,255,255,0.14)"
          strokeWidth={1}
        />
        <Path
          d={path}
          stroke={palette.accent}
          strokeWidth={2.5}
          strokeLinecap="round"
          fill="none"
        />
        {first ? <Circle cx={first.x} cy={first.y} r={3} fill="#94a3b8" /> : null}
        {last ? <Circle cx={last.x} cy={last.y} r={3} fill="#94a3b8" /> : null}
        <Circle cx={peak.x} cy={peak.y} r={4.5} fill={palette.accent} />
      </Svg>
      <Text style={styles.caption}>
        Peak {pass.maxElevationDeg}° {formatCompass(peakAzimuth)} ·{" "}
        {pass.durationMinutes} min
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: "center",
  },
  caption: {
    color: palette.dim,
    fontSize: 11,
    marginTop: -4,
  },
});
