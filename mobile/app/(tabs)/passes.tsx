import Ionicons from "@expo/vector-icons/Ionicons";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { computeSatellitePasses } from "@sky/core/brief";
import { formatCompass, formatTime } from "@sky/core/format";
import { isPassVisible } from "@sky/core/iss-passes";
import {
  KNOWN_SATELLITES,
  MAX_TRACKED_SATELLITES,
} from "@sky/core/satellites";
import type { IssPass, SkyBriefError } from "@sky/core/types";

import { Card, Screen } from "../../src/components/Frame";
import { PassArc } from "../../src/components/PassArc";
import { StaleDataNote } from "../../src/components/StaleDataNote";
import { placeLabel } from "../../src/location";
import { useSky } from "../../src/store";
import { palette } from "../../src/theme";
import {
  resetStaleTle,
  skyFetcher,
  staleTle,
} from "../../src/tle-store";

export default function PassesScreen() {
  const { ready, place, noradIds, setNoradIds } = useSky();
  const [passes, setPasses] = useState<IssPass[]>([]);
  const [errors, setErrors] = useState<SkyBriefError[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savedTleAt, setSavedTleAt] = useState<number | null>(null);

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
        resetStaleTle();
        const result = await computeSatellitePasses(
          { lat: place.lat, lon: place.lon },
          { noradIds, fetcher: skyFetcher },
        );
        if (id !== request.current) {
          return;
        }
        setPasses(result.passes);
        setErrors(result.errors);
        setSavedTleAt(staleTle()?.savedAt ?? null);
      } catch (problem) {
        if (id !== request.current) {
          return;
        }
        setErrors([
          {
            section: "iss",
            message:
              problem instanceof Error
                ? problem.message
                : "Could not load passes.",
          },
        ]);
      } finally {
        if (id === request.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [place, noradIds],
  );

  useEffect(() => {
    if (!ready) {
      return;
    }
    void run("initial");
  }, [ready, run]);

  const toggle = (id: string) => {
    if (noradIds.includes(id)) {
      if (noradIds.length === 1) {
        return; // keep at least one satellite
      }
      setNoradIds(noradIds.filter((item) => item !== id));
      return;
    }
    if (noradIds.length >= MAX_TRACKED_SATELLITES) {
      return;
    }
    setNoradIds([...noradIds, id]);
  };

  const nextVisible = passes.find(
    (pass) => isPassVisible(pass) && pass.start.getTime() > Date.now(),
  );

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
        <View>
          <Text style={styles.title}>Passes</Text>
          <Text style={styles.subtitle}>
            {placeLabel(place)} · {noradIds.length} of{" "}
            {MAX_TRACKED_SATELLITES} tracked
          </Text>
        </View>

        <View>
          <Text style={styles.label}>TRACK</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chips}
          >
            {KNOWN_SATELLITES.map((satellite) => {
              const active = noradIds.includes(satellite.noradId);
              return (
                <Pressable
                  key={satellite.noradId}
                  onPress={() => toggle(satellite.noradId)}
                  style={({ pressed }) => [
                    styles.chip,
                    active && styles.chipActive,
                    pressed && styles.pressed,
                  ]}
                >
                  {active ? (
                    <Ionicons
                      name="checkmark"
                      size={12}
                      color={palette.accent}
                    />
                  ) : null}
                  <Text
                    style={[styles.chipLabel, active && styles.chipLabelActive]}
                  >
                    {satellite.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {loading ? (
          <Card style={styles.loading}>
            <ActivityIndicator color={palette.accent} />
            <Text style={styles.loadingLabel}>Predicting passes…</Text>
          </Card>
        ) : nextVisible ? (
          <Card style={styles.arcCard}>
            <Text style={styles.label}>NEXT GOOD PASS</Text>
            <Text style={styles.arcTitle}>
              {nextVisible.satelliteName ?? "Satellite"} ·{" "}
              {formatTime(nextVisible.start)} · {nextVisible.maxElevationDeg}°{" "}
              {formatCompass(nextVisible.maxAzimuthDeg)}
            </Text>
            <PassArc pass={nextVisible} />
          </Card>
        ) : null}

        {errors.length > 0 ? (
          <Card style={styles.errorCard}>
            <Text style={styles.errorTitle}>Some satellites are missing</Text>
            {errors.map((error) => (
              <Text key={error.message} style={styles.errorText}>
                {error.message}
              </Text>
            ))}
          </Card>
        ) : null}

        {savedTleAt ? <StaleDataNote savedAt={savedTleAt} /> : null}

        <View style={styles.list}>
          <Text style={styles.label}>UPCOMING</Text>
          {passes.length === 0 && !loading ? (
            <Card>
              <Text style={styles.empty}>
                No pass found for the tracked satellites in the next day.
              </Text>
            </Card>
          ) : null}
          {passes.slice(0, 10).map((pass) => (
            <PassRow key={`${pass.noradId}-${pass.start.toISOString()}`} pass={pass} />
          ))}
        </View>
      </ScrollView>
    </Screen>
  );
}

function PassRow({ pass }: { pass: IssPass }) {
  const visible = isPassVisible(pass);
  const state = visible
    ? { label: "VISIBLE", color: palette.emerald }
    : pass.shadowed
      ? { label: "IN SHADOW", color: palette.dim }
      : (pass.sunAltitudeDeg ?? 0) > -6
        ? { label: "DAYLIGHT", color: palette.amber }
        : { label: "LOW", color: palette.dim };

  return (
    <Card style={styles.passRow}>
      <View style={styles.passTime}>
        <Text style={styles.passTimeText} numberOfLines={1}>
          {formatTime(pass.start)}
        </Text>
        <Text style={styles.passDuration}>{pass.durationMinutes} min</Text>
      </View>
      <View style={styles.passBody}>
        <Text style={styles.passName} numberOfLines={1}>
          {pass.satelliteName ?? "Satellite"}
        </Text>
        <Text style={styles.passMeta}>
          Peak {pass.maxElevationDeg}° {formatCompass(pass.maxAzimuthDeg)}
          {pass.riseAzimuthDeg !== undefined
            ? ` · rises ${formatCompass(pass.riseAzimuthDeg)}`
            : ""}
        </Text>
      </View>
      <Text style={[styles.badge, { color: state.color }]}>{state.label}</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: 18,
    paddingBottom: 120,
    paddingHorizontal: 20,
    paddingTop: 14,
  },
  title: {
    color: palette.text,
    fontSize: 30,
    fontWeight: "700",
    letterSpacing: -0.6,
  },
  subtitle: {
    color: palette.dim,
    fontSize: 12,
    marginTop: 2,
  },
  label: {
    color: palette.dim,
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 1.5,
    marginBottom: 8,
  },
  chips: {
    gap: 8,
    paddingRight: 8,
  },
  chip: {
    alignItems: "center",
    backgroundColor: palette.card,
    borderColor: palette.border,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: "row",
    gap: 5,
    paddingHorizontal: 13,
    paddingVertical: 8,
  },
  chipActive: {
    backgroundColor: palette.accentSoft,
    borderColor: "rgba(103, 232, 249, 0.4)",
  },
  chipLabel: {
    color: palette.muted,
    fontSize: 12,
    fontWeight: "600",
  },
  chipLabelActive: {
    color: palette.accent,
  },
  pressed: {
    opacity: 0.65,
  },
  loading: {
    alignItems: "center",
    gap: 10,
    paddingVertical: 34,
  },
  loadingLabel: {
    color: palette.muted,
    fontSize: 12,
  },
  arcCard: {
    alignItems: "center",
    gap: 4,
    padding: 14,
  },
  arcTitle: {
    color: palette.text,
    fontSize: 16,
    fontWeight: "600",
    marginBottom: 4,
  },
  errorCard: {
    gap: 4,
  },
  errorTitle: {
    color: palette.amber,
    fontSize: 13,
    fontWeight: "700",
  },
  errorText: {
    color: palette.dim,
    fontSize: 11,
  },
  list: {
    gap: 8,
  },
  empty: {
    color: palette.muted,
    fontSize: 13,
  },
  passRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    padding: 14,
  },
  passTime: {
    width: 82,
  },
  passTimeText: {
    color: palette.text,
    fontSize: 15,
    fontWeight: "700",
  },
  passDuration: {
    color: palette.dim,
    fontSize: 10,
  },
  passBody: {
    flex: 1,
    gap: 2,
  },
  passName: {
    color: palette.textSoft,
    fontSize: 13,
    fontWeight: "600",
  },
  passMeta: {
    color: palette.dim,
    fontSize: 11,
  },
  badge: {
    fontSize: 8,
    fontWeight: "700",
    letterSpacing: 0.8,
  },
});
