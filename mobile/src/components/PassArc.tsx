import { StyleSheet, Text, View } from "react-native";
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient,
  Path,
  Stop,
  Text as SvgText,
} from "react-native-svg";

import { formatCompass } from "@sky/core/format";
import type { IssPass } from "@sky/core/types";

import { palette } from "../theme";

const WIDTH = 320;
const HEIGHT = 168;
const PAD_X = 16;
const TOP_Y = 16;
const HORIZON_Y = 132;

const LIME = "#a3e635";
const CYAN = "#22d3ee";

interface Point {
  az: number;
  el: number;
}

/**
 * The compass angles along a pass, made continuous. A pass can cross north,
 * where 359° jumps to 1°; without this the chart would read that jump as a
 * huge swing the wrong way round.
 */
function unwrapAngles(points: Point[]): Point[] {
  const out: Point[] = [];
  let previous: number | null = null;
  for (const point of points) {
    let az = point.az;
    if (previous !== null) {
      while (az - previous > 180) {
        az -= 360;
      }
      while (az - previous < -180) {
        az += 360;
      }
    }
    out.push({ az, el: point.el });
    previous = az;
  }
  return out;
}

/** A few compass ticks for the window, never a crowded axis. */
function tickStepDegrees(windowSpanDeg: number): number {
  for (const step of [15, 30, 45, 90]) {
    if (windowSpanDeg / step <= 5) {
      return step;
    }
  }
  return 90;
}

function compassLabel(azimuthDeg: number): string {
  const normalized = ((azimuthDeg % 360) + 360) % 360;
  if (Math.abs(normalized % 90) < 0.5) {
    return (["N", "E", "S", "W"] as const)[Math.round(normalized / 90) % 4];
  }
  return `${Math.round(normalized)}°`;
}

/**
 * The path of one pass across the sky. Azimuth runs along the bottom and
 * height above the horizon runs up the page, so the line already says "it
 * rises over there, climbs this high, then sets over there". The window
 * follows the pass, so a short pass does not become a flat dot.
 */
export function PassArc({ pass }: { pass: IssPass }) {
  const raw = pass.pathAzEl;
  const samples = raw && raw.length > 1 ? raw : null;
  if (!samples) {
    return null;
  }

  const points = unwrapAngles(samples);
  const azimuths = points.map((point) => point.az);
  const minAz = Math.min(...azimuths);
  const maxAz = Math.max(...azimuths);
  const center = (minAz + maxAz) / 2;
  const windowSpan = Math.max(60, (maxAz - minAz) * 1.35);
  const start = center - windowSpan / 2;
  const end = center + windowSpan / 2;

  const xFor = (azimuthDeg: number) =>
    PAD_X + ((azimuthDeg - start) / (end - start)) * (WIDTH - PAD_X * 2);
  const yFor = (elevationDeg: number) =>
    HORIZON_Y -
    (Math.max(0, Math.min(90, elevationDeg)) / 90) * (HORIZON_Y - TOP_Y);

  const path = points
    .map((point, index) => `${index === 0 ? "M" : "L"} ${xFor(point.az)} ${yFor(point.el)}`)
    .join(" ");

  const peak = points.reduce((best, point) =>
    point.el > best.el ? point : best,
  );
  const first = points[0];
  const last = points[points.length - 1];

  const step = tickStepDegrees(windowSpan);
  const ticks: number[] = [];
  for (
    let tick = Math.ceil(start / step) * step;
    tick <= end;
    tick += step
  ) {
    ticks.push(tick);
  }

  const peakX = xFor(peak.az);
  const peakY = yFor(peak.el);
  const firstX = xFor(first.az);
  const riseAnchor = firstX < peakX ? "end" : "start";
  const lastX = xFor(last.az);
  const setAnchor = lastX < peakX ? "end" : "start";

  return (
    <View style={styles.wrap}>
      <View style={styles.chart}>
      <Svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`Sky path: rises ${formatCompass(pass.riseAzimuthDeg ?? first.az)}, peaks at ${pass.maxElevationDeg}° in the ${formatCompass(pass.maxAzimuthDeg)}, sets ${formatCompass(pass.setAzimuthDeg ?? last.az)}.`}
      >
        <Defs>
          <LinearGradient id="pass-arc" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor={LIME} />
            <Stop offset="100%" stopColor={CYAN} />
          </LinearGradient>
        </Defs>

        {[30, 60].map((altitude) => (
          <Line
            key={altitude}
            x1={PAD_X}
            x2={WIDTH - PAD_X}
            y1={yFor(altitude)}
            y2={yFor(altitude)}
            stroke="rgba(148,163,184,0.18)"
            strokeDasharray="3 4"
            strokeWidth={1}
          />
        ))}
        {[30, 60].map((altitude) => (
          <SvgText
            key={`label-${altitude}`}
            x={PAD_X + 2}
            y={yFor(altitude) - 3}
            fill="rgba(148,163,184,0.55)"
            fontSize={7}
          >
            {`${altitude}°`}
          </SvgText>
        ))}

        <Line
          x1={PAD_X}
          x2={WIDTH - PAD_X}
          y1={HORIZON_Y}
          y2={HORIZON_Y}
          stroke="rgba(148,163,184,0.45)"
          strokeWidth={1}
        />
        {ticks.map((tick) => (
          <SvgText
            key={`tick-${tick}`}
            x={xFor(tick)}
            y={HORIZON_Y + 13}
            textAnchor="middle"
            fill="rgba(148,163,184,0.75)"
            fontSize={8}
          >
            {compassLabel(tick)}
          </SvgText>
        ))}

        <Path
          d={path}
          fill="none"
          stroke="url(#pass-arc)"
          strokeWidth={2.4}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        <Circle cx={firstX} cy={yFor(first.el)} r={3.2} fill={CYAN} />
        <Circle cx={lastX} cy={yFor(last.el)} r={3.2} fill={CYAN} />
        <Circle cx={peakX} cy={peakY} r={3.8} fill={LIME} />

        <SvgText
          x={peakX}
          y={Math.max(TOP_Y - 4, peakY - 6)}
          textAnchor={peakX < 62 ? "start" : peakX > WIDTH - 62 ? "end" : "middle"}
          fill="#d9f99d"
          fontSize={8.5}
          fontWeight="600"
        >
          {`max ${pass.maxElevationDeg}°`}
        </SvgText>
        <SvgText
          x={firstX}
          y={HORIZON_Y - 8}
          textAnchor={riseAnchor}
          fill="#67e8f9"
          fontSize={8}
        >
          rise
        </SvgText>
        <SvgText
          x={lastX}
          y={HORIZON_Y - 8}
          textAnchor={setAnchor}
          fill="#67e8f9"
          fontSize={8}
        >
          set
        </SvgText>
      </Svg>
      </View>
      <Text style={styles.caption}>
        Height across the sky · comes up {formatCompass(pass.riseAzimuthDeg ?? first.az)},
        goes down {formatCompass(pass.setAzimuthDeg ?? last.az)} ·{" "}
        {pass.durationMinutes} min
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignSelf: "stretch",
    gap: 4,
  },
  chart: {
    aspectRatio: WIDTH / HEIGHT,
    width: "100%",
  },
  caption: {
    color: palette.dim,
    fontSize: 10,
    lineHeight: 14,
    textAlign: "center",
  },
});
