import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  PanResponder,
} from "react-native";

import { formatCompass } from "@sky/core/format";
import {
  currentSatelliteTelemetry,
  isWatchableAt,
  observerLookAngles,
} from "@sky/core/satellite-map";
import { satelliteLabel } from "@sky/core/satellites";
import { fetchTleSet } from "@sky/core/tle";

import { Card, Screen } from "../../src/components/Frame";
import {
  MOON_COLOR,
  RADAR_COLORS,
  SkyRadar,
  WATCHABLE_COLOR,
  type RadarTle,
} from "../../src/components/SkyRadar";
import { SkyGlobe, type GlobeTelemetry } from "../../src/components/SkyGlobe";
import { StaleDataNote } from "../../src/components/StaleDataNote";
import { placeLabel } from "../../src/location";
import { useSky } from "../../src/store";
import { palette } from "../../src/theme";
import { resetStaleTle, skyFetcher, staleTle } from "../../src/tle-store";

/** Screen padding plus card padding, so the radar never overflows its card. */
const RADAR_INSET = 64;
/** Fresh TLEs every 5 minutes while the tab is open. */
const REFRESH_MS = 5 * 60_000;

export default function TrackerScreen() {
  const { ready, place, noradIds } = useSky();
  const { width } = useWindowDimensions();
  const size = Math.min(width - RADAR_INSET, 360);

  const [tles, setTles] = useState<RadarTle[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedTleAt, setSavedTleAt] = useState<number | null>(null);

  // The clock runs only while this tab is in front, so the radar stops
  // animating in the background.
  const [focused, setFocused] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // Same choice as the website: the flat radar by default, the 3D globe on
  // request. The globe only mounts when it is picked, so nobody pays for it
  // unless they use it.
  const [view, setView] = useState<"radar" | "globe">("radar");
  const [globeNote, setGlobeNote] = useState<string | null>(null);
  const [simOffsetMs, setSimOffsetMs] = useState(0);
  const [telemetry, setTelemetry] = useState<GlobeTelemetry | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [scrubWidth, setScrubWidth] = useState(260);
  const scrubWidthRef = useRef(260);
  const scrubPan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (event) => {
        const x = event.nativeEvent.locationX;
        const ratio = Math.max(0, Math.min(1, x / scrubWidthRef.current));
        setSimOffsetMs(Math.round(ratio * 9 * 3600000 - 3 * 3600000));
      },
      onPanResponderMove: (event) => {
        const x = event.nativeEvent.locationX;
        const ratio = Math.max(0, Math.min(1, x / scrubWidthRef.current));
        setSimOffsetMs(Math.round(ratio * 9 * 3600000 - 3 * 3600000));
      },
    }),
  ).current;

  // Only the newest request may write state — an old place must not win.
  const request = useRef(0);

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      setNow(Date.now());
      return () => setFocused(false);
    }, []),
  );

  useEffect(() => {
    if (!focused) {
      return;
    }
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [focused]);

  const load = useCallback(
    async (mode: "initial" | "pull" | "quiet") => {
      const id = ++request.current;
      if (mode === "pull") {
        setRefreshing(true);
      } else if (mode === "initial") {
        setLoading(true);
      }
      resetStaleTle();
      const answers = await Promise.allSettled(
        noradIds.map((noradId) => fetchTleSet(noradId, skyFetcher)),
      );
      if (id !== request.current) {
        return;
      }
      const loaded: RadarTle[] = [];
      const problems: string[] = [];
      answers.forEach((answer, index) => {
        const noradId = noradIds[index] ?? "";
        if (answer.status === "fulfilled") {
          loaded.push({
            noradId,
            name: answer.value.name.trim() || satelliteLabel(noradId),
            line1: answer.value.line1,
            line2: answer.value.line2,
          });
        } else {
          const reason = answer.reason;
          problems.push(
            `${satelliteLabel(noradId)}: ${
              reason instanceof Error ? reason.message : "could not load"
            }`,
          );
        }
      });
      setTles(loaded);
      setError(problems.length > 0 ? problems.join(" · ") : null);
      setSavedTleAt(staleTle()?.savedAt ?? null);
      setLoading(false);
      setRefreshing(false);
    },
    [noradIds],
  );

  useEffect(() => {
    if (ready) {
      void load("initial");
    }
  }, [ready, load]);

  // Keep the positions fresh while the tab is in front.
  useEffect(() => {
    if (!focused) {
      return;
    }
    const timer = setInterval(() => void load("quiet"), REFRESH_MS);
    return () => clearInterval(timer);
  }, [focused, load]);

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void load("pull")}
            tintColor={palette.accent}
            colors={[palette.accent]}
            progressBackgroundColor="#0b0e18"
          />
        }
      >
        <View>
          <Text style={styles.title}>Tracker</Text>
          <Text style={styles.subtitle}>
            {placeLabel(place)} · {focused ? "live" : "paused"}
          </Text>
        </View>

        <View style={styles.switchRow}>
          {(
            [
              { id: "radar", label: "Radar" },
              { id: "globe", label: "3D globe" },
            ] as const
          ).map((option) => {
            const active = view === option.id;
            return (
              <Pressable
                key={option.id}
                onPress={() => {
                  setGlobeNote(null);
                  setView(option.id);
                }}
                style={({ pressed }) => [
                  styles.switchChip,
                  active && styles.switchChipActive,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons
                  name={option.id === "radar" ? "navigate-outline" : "globe-outline"}
                  size={13}
                  color={active ? palette.accent : palette.muted}
                />
                <Text
                  style={[styles.switchLabel, active && styles.switchLabelActive]}
                >
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Card style={styles.radarCard}>
          <Text style={styles.label}>
            {view === "radar" ? "LIVE RADAR" : "3D GLOBE"}
          </Text>
          <View style={{ width: size, height: size }}>
            {view === "radar" ? (
              <SkyRadar place={place} tles={tles} now={now} size={size} />
            ) : (
              <SkyGlobe
                place={place}
                tles={tles}
                size={size}
                focused={focused}
                simOffsetMs={simOffsetMs}
                onFailed={(message) => {
                  setView("radar");
                  setGlobeNote(`The 3D globe could not start: ${message}`);
                }}
                onTelemetry={setTelemetry}
                onSelected={setSelectedId}
              />
            )}
            {loading && tles.length === 0 ? (
              <View style={styles.overlay}>
                <ActivityIndicator color={palette.accent} />
                <Text style={styles.overlayText}>Plotting satellites…</Text>
              </View>
            ) : null}
          </View>
          <View style={styles.legend}>
            <LegendItem color={palette.muted} label="Past 30 min" />
            <LegendItem color={palette.accent} label="Next 90 min" />
            {view === "radar" ? (
              <>
                <LegendItem color={WATCHABLE_COLOR} label="Visible" />
                <LegendItem color={MOON_COLOR} label="Moon" hollow />
              </>
            ) : null}
          </View>
          {view === "globe" ? (
            <Text style={styles.globeHint}>Drag to turn the globe. Tap a dot to follow it.</Text>
          ) : null}
        </Card>

        {view === "globe" ? (
          <Card style={styles.telemetryCard}>
            {telemetry ? (
              <>
                <View style={styles.telemetryHead}>
                  <View
                    style={[
                      styles.swatch,
                      {
                        backgroundColor:
                          RADAR_COLORS[
                            tles.findIndex((tle) => tle.noradId === telemetry.noradId) %
                              RADAR_COLORS.length
                          ] || palette.accent,
                      },
                    ]}
                  />
                  <Text style={styles.telemetryName} numberOfLines={1}>
                    {telemetry.name}
                  </Text>
                  <Pressable
                    onPress={() => {
                      setSelectedId(null);
                      setTelemetry(null);
                    }}
                    style={({ pressed }) => [styles.telemetryClose, pressed && styles.pressed]}
                  >
                    <Ionicons name="close" size={14} color={palette.muted} />
                  </Pressable>
                </View>
                <View style={styles.stats}>
                  <Stat label="Look" value={`${Math.round(telemetry.lat * 10) / 10}°, ${Math.round(telemetry.lon * 10) / 10}°`} />
                  <Stat label="Height" value={`${Math.round(telemetry.altitudeKm)} km`} />
                  <Stat label="Speed" value={`${telemetry.speedKmS.toFixed(2)} km/s`} />
                </View>
              </>
            ) : (
              <Text style={styles.empty}>
                Tap a satellite dot to follow it and see its height and speed.
              </Text>
            )}

            <View style={styles.scrubRow}>
              <Text style={styles.scrubLabel}>
                {simOffsetMs === 0
                  ? "Live"
                  : simOffsetMs > 0
                    ? `+${Math.round(simOffsetMs / 60000)} min`
                    : `${Math.round(simOffsetMs / 60000)} min`}
              </Text>
              <View
                style={styles.scrubTrack}
                onLayout={(event) => {
                  const width = event.nativeEvent.layout.width;
                  setScrubWidth(width);
                  scrubWidthRef.current = width;
                }}
                {...scrubPan.panHandlers}
              >
                <View
                  style={[
                    styles.scrubFill,
                    {
                      width: `${((simOffsetMs + 3 * 3600000) / (9 * 3600000)) * 100}%`,
                    },
                  ]}
                />
              </View>
              <Pressable
                onPress={() => setSimOffsetMs(0)}
                style={({ pressed }) => [styles.scrubReset, pressed && styles.pressed]}
              >
                <Text style={styles.scrubResetLabel}>Live</Text>
              </Pressable>
            </View>
          </Card>
        ) : null}

        {globeNote ? (
          <Card style={styles.errorCard}>
            <Text style={styles.errorTitle}>Globe not available</Text>
            <Text style={styles.errorText}>{globeNote}</Text>
          </Card>
        ) : null}

        {savedTleAt ? <StaleDataNote savedAt={savedTleAt} /> : null}

        {error ? (
          <Card style={styles.errorCard}>
            <Text style={styles.errorTitle}>Some satellites are missing</Text>
            <Text style={styles.errorText}>{error}</Text>
            <Pressable
              onPress={() => void load("pull")}
              style={({ pressed }) => [styles.retry, pressed && styles.pressed]}
            >
              <Ionicons name="refresh" size={13} color={palette.accent} />
              <Text style={styles.retryLabel}>Try again</Text>
            </Pressable>
          </Card>
        ) : null}

        <View style={styles.list}>
          <Text style={styles.label}>WHERE THEY ARE NOW</Text>
          {tles.map((tle, index) => (
            <SatelliteRow
              key={tle.noradId}
              tle={tle}
              color={RADAR_COLORS[index % RADAR_COLORS.length]}
              place={place}
              now={now}
            />
          ))}
        </View>

        <Text style={styles.footNote}>
          Positions update every second while this tab is open. The dashed ring
          is the horizon for a 400 km orbit. TLEs from CelesTrak, refreshed
          every 5 minutes.
        </Text>
      </ScrollView>
    </Screen>
  );
}

function SatelliteRow({
  tle,
  color,
  place,
  now,
}: {
  tle: RadarTle;
  color: string;
  place: { lat: number; lon: number };
  now: number;
}) {
  const date = new Date(now);
  const look = observerLookAngles(tle.line1, tle.line2, place, date);
  const telemetry = currentSatelliteTelemetry(tle.line1, tle.line2, date);
  const visible = isWatchableAt(tle.line1, tle.line2, place, date);

  const status = visible
    ? { text: "Visible now", color: palette.emerald }
    : look && look.elevationDeg > 0
      ? { text: "Above horizon", color: palette.amber }
      : { text: "Below horizon", color: palette.dim };

  return (
    <Card style={styles.row}>
      <View style={styles.rowHead}>
        <View style={[styles.swatch, { backgroundColor: color }]} />
        <Text style={styles.rowName} numberOfLines={1}>
          {tle.name}
        </Text>
        <Text style={[styles.status, { color: status.color }]}>
          {status.text}
        </Text>
      </View>
      <View style={styles.stats}>
        <Stat
          label="Look"
          value={
            look
              ? `${Math.round(look.azimuthDeg)}° ${formatCompass(look.azimuthDeg)}`
              : "—"
          }
        />
        <Stat
          label="Height"
          value={
            look ? `${Math.max(0, Math.round(look.elevationDeg))}° up` : "—"
          }
        />
        <Stat
          label="Range"
          value={look ? `${Math.round(look.rangeKm).toLocaleString()} km` : "—"}
        />
        <Stat
          label="Speed"
          value={telemetry ? `${telemetry.speedKmS.toFixed(2)} km/s` : "—"}
        />
      </View>
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

function LegendItem({
  color,
  label,
  hollow,
}: {
  color: string;
  label: string;
  hollow?: boolean;
}) {
  return (
    <View style={styles.legendItem}>
      <View
        style={[
          styles.legendMark,
          { backgroundColor: hollow ? "transparent" : color },
          hollow && { borderColor: color, borderWidth: 1.5 },
        ]}
      />
      <Text style={styles.legendLabel}>{label}</Text>
    </View>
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
  radarCard: {
    alignItems: "center",
    gap: 4,
    padding: 12,
  },
  telemetryCard: {
    gap: 10,
    padding: 14,
  },
  telemetryHead: {
    alignItems: "center",
    flexDirection: "row",
    gap: 8,
  },
  telemetryName: {
    color: palette.text,
    flex: 1,
    fontSize: 14,
    fontWeight: "600",
  },
  telemetryClose: {
    alignItems: "center",
    height: 24,
    justifyContent: "center",
    width: 24,
  },
  scrubRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
  },
  scrubLabel: {
    color: palette.accent,
    fontSize: 11,
    fontWeight: "600",
    width: 62,
  },
  scrubTrack: {
    backgroundColor: palette.border,
    borderRadius: 4,
    flex: 1,
    height: 8,
    overflow: "hidden",
    position: "relative",
  },
  scrubFill: {
    backgroundColor: palette.accent,
    borderRadius: 4,
    height: "100%",
  },
  scrubTouch: {
    bottom: 0,
    left: 0,
    position: "absolute",
    right: 0,
    top: 0,
  },
  scrubReset: {
    borderColor: palette.border,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  scrubResetLabel: {
    color: palette.accent,
    fontSize: 11,
    fontWeight: "600",
  },
  switchRow: {
    alignSelf: "center",
    borderColor: palette.border,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: "row",
    gap: 4,
    padding: 3,
  },
  switchChip: {
    alignItems: "center",
    borderRadius: 999,
    flexDirection: "row",
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  switchChipActive: {
    backgroundColor: palette.accentSoft,
  },
  switchLabel: {
    color: palette.muted,
    fontSize: 12,
    fontWeight: "600",
  },
  switchLabelActive: {
    color: palette.accent,
  },
  globeHint: {
    color: palette.dim,
    fontSize: 10,
  },
  empty: {
    color: palette.muted,
    fontSize: 13,
  },
  overlay: {
    alignItems: "center",
    bottom: 0,
    gap: 8,
    justifyContent: "center",
    left: 0,
    position: "absolute",
    right: 0,
    top: 0,
  },
  overlayText: {
    color: palette.muted,
    fontSize: 12,
  },
  legend: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    justifyContent: "center",
  },
  legendItem: {
    alignItems: "center",
    flexDirection: "row",
    gap: 5,
  },
  legendMark: {
    borderRadius: 3,
    height: 6,
    width: 12,
  },
  legendLabel: {
    color: palette.dim,
    fontSize: 10,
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
  retry: {
    alignItems: "center",
    alignSelf: "flex-start",
    borderColor: palette.border,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: "row",
    gap: 6,
    marginTop: 4,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  retryLabel: {
    color: palette.accent,
    fontSize: 12,
    fontWeight: "600",
  },
  pressed: {
    opacity: 0.65,
  },
  list: {
    gap: 8,
  },
  row: {
    gap: 10,
    padding: 14,
  },
  rowHead: {
    alignItems: "center",
    flexDirection: "row",
    gap: 8,
  },
  swatch: {
    borderRadius: 5,
    height: 9,
    width: 9,
  },
  rowName: {
    color: palette.textSoft,
    flex: 1,
    fontSize: 13,
    fontWeight: "600",
  },
  status: {
    fontSize: 8,
    fontWeight: "700",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  stats: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  stat: {
    flex: 1,
    gap: 2,
  },
  statLabel: {
    color: palette.dim,
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 0.8,
  },
  statValue: {
    color: palette.text,
    fontSize: 13,
    fontWeight: "600",
  },
  footNote: {
    color: palette.dim,
    fontSize: 11,
    lineHeight: 16,
    textAlign: "center",
  },
});
