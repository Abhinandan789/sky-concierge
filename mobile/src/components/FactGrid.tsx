import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps } from "react";
import { StyleSheet, Text, View } from "react-native";

import { skyQualityInfo } from "@sky/core/sky-quality";
import type { CloudLevel } from "@sky/core/types";

import { palette } from "../theme";
import type { Tonight } from "../tonight";
import { Card } from "./Frame";

type IconName = ComponentProps<typeof Ionicons>["name"];

const CLOUD_LABEL: Record<CloudLevel, string> = {
  CLEAR: "Clear",
  PARTLY_CLOUDY: "Partly cloudy",
  CLOUDY: "Cloudy",
  UNKNOWN: "Unknown",
};

/** Four tiles a thumb can scan in a second, plus the next shower. */
export function FactGrid({ tonight }: { tonight: Tonight }) {
  const { brief } = tonight;
  const quality = brief.skyQuality ?? skyQualityInfo(6);
  const shower = brief.showers.find((item) => item.daysUntilPeak >= 0);

  const clouds =
    brief.clouds.average === null
      ? brief.clouds.shortForecast
        ? "Too short to judge"
        : CLOUD_LABEL[brief.clouds.level]
      : `${Math.round(brief.clouds.average)}% cover`;

  return (
    <View style={styles.wrap}>
      <Text style={styles.sectionTitle}>Tonight at a glance</Text>
      <View style={styles.grid}>
        <Tile
          icon="cloud-outline"
          tint={palette.accent}
          label="CLOUDS"
          value={CLOUD_LABEL[brief.clouds.level]}
          note={clouds}
        />
        <Tile
          icon="moon-outline"
          tint={palette.violet}
          label="MOON"
          value={`${Math.round(brief.moon.illumination * 100)}% lit`}
          note={brief.moon.phaseName}
        />
        <Tile
          icon="flash-outline"
          tint={palette.emerald}
          label="AURORA"
          value={brief.aurora ? `Kp ${brief.aurora.maxKpTonight}` : "No data"}
          note={
            brief.aurora
              ? brief.aurora.level.toLowerCase()
              : "Forecast unavailable"
          }
        />
        <Tile
          icon="telescope-outline"
          tint={palette.amber}
          label="YOUR SKY"
          value={quality.label}
          note={`Limit mag ${quality.limitMag}`}
        />
      </View>

      {shower ? (
        <Card style={styles.shower}>
          <View style={[styles.icon, { backgroundColor: "rgba(251, 191, 36, 0.14)" }]}>
            <Ionicons name="star-outline" size={16} color={palette.amber} />
          </View>
          <View style={styles.showerBody}>
            <Text style={styles.tileLabel}>METEOR SHOWER</Text>
            <Text style={styles.showerValue}>
              {shower.isPeakTonight
                ? `${shower.name} peaks tonight`
                : `${shower.name} in ${shower.daysUntilPeak} day${shower.daysUntilPeak === 1 ? "" : "s"}`}
            </Text>
            <Text style={styles.tileNote}>
              About {shower.zhr} per hour at peak
            </Text>
          </View>
        </Card>
      ) : null}
    </View>
  );
}

function Tile({
  icon,
  tint,
  label,
  value,
  note,
}: {
  icon: IconName;
  tint: string;
  label: string;
  value: string;
  note: string;
}) {
  return (
    <Card style={styles.tile}>
      <View style={[styles.icon, { backgroundColor: `${tint}22` }]}>
        <Ionicons name={icon} size={16} color={tint} />
      </View>
      <Text style={styles.tileLabel}>{label}</Text>
      <Text style={styles.tileValue}>{value}</Text>
      <Text style={styles.tileNote}>{note}</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 10,
  },
  sectionTitle: {
    color: palette.muted,
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.4,
    marginLeft: 2,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  tile: {
    flexBasis: "47%",
    flexGrow: 1,
    gap: 4,
    padding: 14,
  },
  icon: {
    alignItems: "center",
    borderRadius: 12,
    height: 32,
    justifyContent: "center",
    marginBottom: 4,
    width: 32,
  },
  tileLabel: {
    color: palette.dim,
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 1.3,
  },
  tileValue: {
    color: palette.text,
    fontSize: 16,
    fontWeight: "600",
  },
  tileNote: {
    color: palette.dim,
    fontSize: 11,
  },
  shower: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    padding: 14,
  },
  showerBody: {
    flex: 1,
    gap: 1,
  },
  showerValue: {
    color: palette.text,
    fontSize: 14,
    fontWeight: "600",
  },
});
