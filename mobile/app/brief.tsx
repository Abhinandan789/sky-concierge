import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { formatCompass, formatTime } from "@sky/core/format";
import {
  SKY_QUALITY_PRESETS,
  skyQualityInfo,
} from "@sky/core/sky-quality";

import { Card, Screen } from "../src/components/Frame";
import { NightTimeline } from "../src/components/NightTimeline";
import { Section } from "../src/components/Section";
import { StaleDataNote } from "../src/components/StaleDataNote";
import { placeLabel } from "../src/location";
import { useSky } from "../src/store";
import { palette } from "../src/theme";
import { computeTonight, type Tonight } from "../src/tonight";

export default function BriefScreen() {
  const { ready, place, bortle, noradIds, setBortle } = useSky();
  const [tonight, setTonight] = useState<Tonight | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const request = useRef(0);

  const run = useCallback(
    async (mode: "initial" | "pull") => {
      const id = ++request.current;
      if (mode === "pull") {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      try {
        const next = await computeTonight(place, { bortle, noradIds });
        if (id !== request.current) {
          return;
        }
        setTonight(next);
      } finally {
        if (id === request.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [place, bortle, noradIds],
  );

  useEffect(() => {
    if (!ready) {
      return;
    }
    void run("initial");
  }, [ready, run]);

  const share = () => {
    if (!tonight) {
      return;
    }
    void Share.share({
      message: `${placeLabel(place)} tonight: ${tonight.verdict.headline} (${tonight.verdict.score}/10). ${tonight.verdict.sentence}`,
    });
  };

  const brief = tonight?.brief;
  const quality = brief?.skyQuality ?? skyQualityInfo(bortle);
  const visiblePlanets = brief?.planets.filter((planet) => planet.visible) ?? [];
  const showers = brief?.showers.slice(0, 3) ?? [];

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void run("pull")}
            tintColor={palette.accent}
            colors={[palette.accent]}
            progressBackgroundColor="#0b0e18"
          />
        }
      >
        <View style={styles.header}>
          <Pressable
            onPress={() => router.back()}
            style={({ pressed }) => [styles.back, pressed && styles.pressed]}
          >
            <Ionicons name="chevron-back" size={20} color={palette.textSoft} />
          </Pressable>
          <View style={styles.headerText}>
            <Text style={styles.title}>Tonight&apos;s Brief</Text>
            <Text style={styles.subtitle}>{placeLabel(place)}</Text>
          </View>
          <Pressable
            onPress={share}
            style={({ pressed }) => [styles.back, pressed && styles.pressed]}
          >
            <Ionicons name="share-outline" size={19} color={palette.accent} />
          </Pressable>
        </View>

        {loading && !tonight ? (
          <Card style={styles.loading}>
            <ActivityIndicator color={palette.accent} />
            <Text style={styles.loadingLabel}>Building the brief…</Text>
          </Card>
        ) : null}

        {tonight && brief ? (
          <>
            <Section title="The night ahead">
              <NightTimeline
                place={place}
                brief={brief}
                timeZone={tonight.timeZone}
              />
              {tonight.tleSavedAt ? (
                <StaleDataNote savedAt={tonight.tleSavedAt} />
              ) : null}
            </Section>

            <Section title="Moon">
              <Card style={styles.card}>
                <View style={styles.moonHead}>
                  <Text style={styles.moonPhase}>{brief.moon.phaseName}</Text>
                  <Text style={styles.moonLit}>
                    {Math.round(brief.moon.illumination * 100)}% lit
                  </Text>
                </View>
                <InfoRow
                  label="Moonrise"
                  value={
                    brief.moon.moonrise
                      ? formatTime(brief.moon.moonrise, tonight.timeZone)
                      : "—"
                  }
                />
                <InfoRow
                  label="Moonset"
                  value={
                    brief.moon.moonset
                      ? formatTime(brief.moon.moonset, tonight.timeZone)
                      : "—"
                  }
                />
                <InfoRow
                  label="Dark hours"
                  value={`${brief.moon.darkHours.toFixed(1)} h moon-free`}
                />
              </Card>
            </Section>

            <Section
              title="Planets"
              note={visiblePlanets.length === 0 ? "none up tonight" : undefined}
            >
              <Card style={styles.card}>
                {visiblePlanets.length === 0 ? (
                  <Text style={styles.empty}>
                    No bright planet is above the horizon tonight.
                  </Text>
                ) : (
                  visiblePlanets.map((planet) => (
                    <View key={planet.name} style={styles.planetRow}>
                      <Text style={styles.planetName}>{planet.name}</Text>
                      <View style={styles.planetMeta}>
                        <Text style={styles.planetValue}>
                          {planet.bestTime
                            ? formatTime(planet.bestTime, tonight.timeZone)
                            : "—"}{" "}
                          · {planet.direction} · {planet.maxAltitudeDeg}°
                        </Text>
                        <Text style={styles.planetNote}>
                          {planet.magnitude !== null
                            ? `Magnitude ${planet.magnitude.toFixed(1)}`
                            : "Magnitude unknown"}
                        </Text>
                      </View>
                    </View>
                  ))
                )}
              </Card>
            </Section>

            <Section title="Meteor showers">
              <Card style={styles.card}>
                {showers.length === 0 ? (
                  <Text style={styles.empty}>No major shower soon.</Text>
                ) : (
                  showers.map((shower) => (
                    <View key={shower.name} style={styles.showerRow}>
                      <Text style={styles.planetName}>{shower.name}</Text>
                      <Text style={styles.planetValue}>
                        {shower.isPeakTonight
                          ? "Peak tonight"
                          : shower.daysUntilPeak < 0
                            ? `Peaked ${Math.abs(shower.daysUntilPeak)} day${Math.abs(shower.daysUntilPeak) === 1 ? "" : "s"} ago`
                            : `In ${shower.daysUntilPeak} day${shower.daysUntilPeak === 1 ? "" : "s"}`}{" "}
                        · {shower.zhr}/hr
                      </Text>
                    </View>
                  ))
                )}
              </Card>
            </Section>

            <Section title="Your sky">
              <Card style={styles.card}>
                <Text style={styles.pickerHint}>
                  {quality.label} — limit magnitude {quality.limitMag}.{" "}
                  {quality.hint}
                </Text>
                <View style={styles.qualityRow}>
                  {SKY_QUALITY_PRESETS.map((preset) => {
                    const active = preset.bortle === bortle;
                    return (
                      <Pressable
                        key={preset.bortle}
                        onPress={() => setBortle(preset.bortle)}
                        style={({ pressed }) => [
                          styles.qualityChip,
                          active && styles.qualityChipActive,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text
                          style={[
                            styles.qualityLabel,
                            active && styles.qualityLabelActive,
                          ]}
                        >
                          {preset.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                {brief.haze ? (
                  <Text style={styles.pickerHint}>Haze: {brief.haze.note}</Text>
                ) : null}
              </Card>
            </Section>

            <Section title="Aurora">
              <Card style={styles.card}>
                {brief.aurora ? (
                  <>
                    <InfoRow
                      label="Peak Kp"
                      value={`${brief.aurora.maxKpTonight} · ${brief.aurora.level.toLowerCase()}`}
                    />
                    <InfoRow
                      label="Where"
                      value={brief.aurora.viewingLatitudeHint}
                    />
                  </>
                ) : (
                  <Text style={styles.empty}>No aurora forecast right now.</Text>
                )}
              </Card>
            </Section>

            {brief.errors.length > 0 ? (
              <Card style={styles.warnCard}>
                <Text style={styles.warnTitle}>
                  Some sections could not load
                </Text>
                {brief.errors.map((error) => (
                  <Text key={error.message} style={styles.warnText}>
                    {error.section}: {error.message}
                  </Text>
                ))}
              </Card>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: 18,
    paddingBottom: 40,
    paddingHorizontal: 20,
    paddingTop: 14,
  },
  header: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
  },
  back: {
    alignItems: "center",
    backgroundColor: palette.card,
    borderColor: palette.border,
    borderRadius: 999,
    borderWidth: 1,
    height: 40,
    justifyContent: "center",
    width: 40,
  },
  headerText: {
    flex: 1,
  },
  title: {
    color: palette.text,
    fontSize: 22,
    fontWeight: "700",
    letterSpacing: -0.3,
  },
  subtitle: {
    color: palette.dim,
    fontSize: 11,
  },
  pressed: {
    opacity: 0.65,
  },
  loading: {
    alignItems: "center",
    gap: 10,
    paddingVertical: 40,
  },
  loadingLabel: {
    color: palette.muted,
    fontSize: 12,
  },
  card: {
    gap: 10,
    padding: 16,
  },
  moonHead: {
    alignItems: "baseline",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  moonPhase: {
    color: palette.text,
    fontSize: 17,
    fontWeight: "600",
  },
  moonLit: {
    color: palette.violet,
    fontSize: 13,
    fontWeight: "600",
  },
  infoRow: {
    alignItems: "baseline",
    flexDirection: "row",
    gap: 12,
    justifyContent: "space-between",
  },
  infoLabel: {
    color: palette.dim,
    fontSize: 12,
  },
  infoValue: {
    color: palette.textSoft,
    flex: 1,
    fontSize: 12,
    fontWeight: "600",
    textAlign: "right",
  },
  empty: {
    color: palette.muted,
    fontSize: 13,
  },
  planetRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
  },
  planetName: {
    color: palette.text,
    fontSize: 14,
    fontWeight: "600",
    width: 64,
  },
  planetMeta: {
    flex: 1,
    gap: 1,
  },
  planetValue: {
    color: palette.textSoft,
    fontSize: 12,
  },
  planetNote: {
    color: palette.dim,
    fontSize: 10,
  },
  showerRow: {
    alignItems: "baseline",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  pickerHint: {
    color: palette.muted,
    fontSize: 12,
    lineHeight: 18,
  },
  qualityRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  qualityChip: {
    borderColor: palette.border,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
  qualityChipActive: {
    backgroundColor: palette.accentSoft,
    borderColor: "rgba(103, 232, 249, 0.4)",
  },
  qualityLabel: {
    color: palette.muted,
    fontSize: 12,
    fontWeight: "600",
  },
  qualityLabelActive: {
    color: palette.accent,
  },
  warnCard: {
    borderColor: "rgba(251, 191, 36, 0.3)",
    gap: 4,
  },
  warnTitle: {
    color: palette.amber,
    fontSize: 13,
    fontWeight: "700",
  },
  warnText: {
    color: palette.dim,
    fontSize: 11,
  },
});
