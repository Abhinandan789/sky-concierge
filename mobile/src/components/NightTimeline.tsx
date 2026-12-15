import { StyleSheet, Text, View } from "react-native";

import { formatTime } from "@sky/core/format";
import { isPassVisible } from "@sky/core/iss-passes";
import { getTonightBounds } from "@sky/core/moon";
import type { SkyBrief } from "@sky/core/types";

import type { Place } from "../location";
import { palette } from "../theme";
import { Card } from "./Frame";

/** Percent position of a moment inside tonight's dark window. */
function position(when: Date, start: number, end: number): number {
  if (end <= start) {
    return 0;
  }
  return Math.max(
    0,
    Math.min(100, ((when.getTime() - start) / (end - start)) * 100),
  );
}

/** Width of one forecast hour as a percentage of the night. */
function hourWidthPercent(start: number, end: number): number {
  return end > start ? (100 * 3_600_000) / (end - start) : 0;
}

/**
 * The whole night on one bar: dark window, cloud cover, moon-up periods,
 * visible passes and the current time. No axes, no labels to decode.
 */
export function NightTimeline({
  place,
  brief,
  timeZone,
}: {
  place: Place;
  brief: SkyBrief;
  timeZone: string;
}) {
  const bounds = getTonightBounds(place, new Date());
  if (!bounds) {
    return (
      <Card>
        <Text style={styles.bound}>
          No true night at this latitude right now — the sky does not get dark.
        </Text>
      </Card>
    );
  }
  const start = bounds.start.getTime();
  const end = bounds.end.getTime();
  const moon = brief.moon;
  const hours = brief.clouds.hours;
  const passes = brief.issPasses.filter(
    (pass) =>
      isPassVisible(pass) &&
      pass.start.getTime() >= start &&
      pass.start.getTime() <= end,
  );

  return (
    <Card style={styles.card}>
      <View style={styles.labels}>
        <Text style={styles.bound}>{formatTime(bounds.start, timeZone)}</Text>
        <Text style={styles.middle}>DUSK → DAWN</Text>
        <Text style={styles.bound}>{formatTime(bounds.end, timeZone)}</Text>
      </View>

      <View style={styles.track}>
        {hours.map((hour) => (
          <View
            key={hour.time.toISOString()}
            style={[
              styles.cloudBar,
              {
                // Bars sit at their real hour, so a short forecast never
                // stretches across a night it does not cover.
                left: `${position(hour.time, start, end)}%`,
                width: `${hourWidthPercent(start, end)}%`,
                opacity: Math.max(0.05, hour.cloudCover / 130),
              },
            ]}
          />
        ))}

        {!moon.moonDownAllNight ? (
          moon.bestViewingWindow ? (
            <>
              <View
                style={[
                  styles.moonShade,
                  {
                    left: 0,
                    width: `${position(moon.bestViewingWindow.start, start, end)}%`,
                  },
                ]}
              />
              <View
                style={[
                  styles.moonShade,
                  {
                    left: `${position(moon.bestViewingWindow.end, start, end)}%`,
                    right: 0,
                  },
                ]}
              />
            </>
          ) : (
            <View style={[styles.moonShade, { left: 0, right: 0 }]} />
          )
        ) : null}

        {passes.map((pass) => (
          <View
            key={`${pass.noradId ?? "sat"}-${pass.start.toISOString()}`}
            style={[
              styles.passTick,
              { left: `${position(pass.start, start, end)}%` },
            ]}
          />
        ))}

        {Date.now() >= start && Date.now() <= end ? (
          <View
            style={[
              styles.now,
              { left: `${position(new Date(), start, end)}%` },
            ]}
          />
        ) : null}
      </View>

      <View style={styles.legend}>
        <Legend color="#94a3b8" label="Cloud" />
        <Legend color="#a5b4fc" label="Moon up" />
        <Legend color={palette.accent} label="Pass" />
        <Legend color="#f8fafc" label="Now" />
      </View>
    </Card>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
      <Text style={styles.legendLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 10,
    padding: 14,
  },
  labels: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  bound: {
    color: palette.textSoft,
    fontSize: 12,
    fontWeight: "600",
  },
  middle: {
    color: palette.dim,
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 1.4,
  },
  track: {
    backgroundColor: "rgba(255, 255, 255, 0.035)",
    borderRadius: 12,
    height: 44,
    overflow: "hidden",
  },
  cloudBar: {
    backgroundColor: "#94a3b8",
    bottom: 0,
    position: "absolute",
    top: 0,
  },
  moonShade: {
    backgroundColor: "rgba(165, 180, 252, 0.16)",
    bottom: 0,
    position: "absolute",
    top: 0,
  },
  passTick: {
    backgroundColor: palette.accent,
    bottom: 0,
    opacity: 0.9,
    position: "absolute",
    top: 0,
    width: 2,
  },
  now: {
    backgroundColor: "#f8fafc",
    bottom: 0,
    position: "absolute",
    top: 0,
    width: 2,
  },
  legend: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  legendItem: {
    alignItems: "center",
    flexDirection: "row",
    gap: 5,
  },
  legendDot: {
    borderRadius: 3,
    height: 6,
    width: 6,
  },
  legendLabel: {
    color: palette.dim,
    fontSize: 10,
  },
});
