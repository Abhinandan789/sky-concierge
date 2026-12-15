import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import { router, useFocusEffect } from "expo-router";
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

import { ChangeLocationSheet } from "../../src/components/ChangeLocationSheet";
import { Card, Screen } from "../../src/components/Frame";
import { FactGrid } from "../../src/components/FactGrid";
import { NextMoment } from "../../src/components/NextMoment";
import { PlaceHeader } from "../../src/components/PlaceHeader";
import { Starfield } from "../../src/components/Starfield";
import { VerdictHero } from "../../src/components/VerdictHero";
import { placeLabel, readDevicePlace, type Place } from "../../src/location";
import { useSky } from "../../src/store";
import { palette } from "../../src/theme";
import {
  computeTonight,
  readSnapshot,
  saveSnapshot,
  type Tonight,
  type TonightSnapshot,
} from "../../src/tonight";

const REFRESH_MS = 10 * 60 * 1000;

export default function TonightScreen() {
  const { ready, place, bortle, noradIds, setPlace } = useSky();
  const [tonight, setTonight] = useState<Tonight | null>(null);
  const [snapshot, setSnapshot] = useState<TonightSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [locating, setLocating] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Only the newest request may write state — a slow answer for the old
  // place must never replace the new one.
  const request = useRef(0);

  const run = useCallback(
    async (mode: "initial" | "pull" | "quiet") => {
      const id = ++request.current;
      if (mode === "pull") {
        setRefreshing(true);
      } else if (mode === "initial") {
        setLoading(true);
      }
      setError(null);
      try {
        const next = await computeTonight(place, { bortle, noradIds });
        if (id !== request.current) {
          return;
        }
        setTonight(next);
        void saveSnapshot(place, next);
      } catch (problem) {
        if (id !== request.current) {
          return;
        }
        setError(
          problem instanceof Error
            ? problem.message
            : "Could not compute tonight's sky.",
        );
        setSnapshot(await readSnapshot());
      } finally {
        if (id === request.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [place, bortle, noradIds],
  );

  // Wait for the saved place, so the screen never shows the default city for
  // a visitor who set their own.
  useEffect(() => {
    if (!ready) {
      return;
    }
    void run("initial");
  }, [ready, run]);

  // Keep the brief fresh while the screen is open, like the website.
  useFocusEffect(
    useCallback(() => {
      const timer = setInterval(() => {
        void run("quiet");
      }, REFRESH_MS);
      return () => clearInterval(timer);
    }, [run]),
  );

  const changePlace = (next: Place) => {
    setSheetOpen(false);
    setPlace(next);
  };

  const useDevicePlace = async () => {
    setLocating(true);
    setError(null);
    try {
      changePlace(await readDevicePlace());
    } catch (problem) {
      setError(
        problem instanceof Error
          ? problem.message
          : "Could not read your location.",
      );
    } finally {
      setLocating(false);
    }
  };

  return (
    <Screen>
      <LinearGradient
        colors={["#0b1226", "#06070f", palette.background]}
        locations={[0, 0.4, 1]}
        style={StyleSheet.absoluteFill}
      />
      <Starfield />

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
        <Text style={styles.brand}>SKY CONCIERGE</Text>

        <PlaceHeader
          place={place}
          busy={locating}
          onLocate={() => void useDevicePlace()}
          onChange={() => setSheetOpen(true)}
        />

        {loading ? (
          <Card style={styles.loadingCard}>
            <ActivityIndicator color={palette.accent} />
            <Text style={styles.loadingLabel}>Reading tonight&apos;s sky…</Text>
          </Card>
        ) : tonight ? (
          <VerdictHero verdict={tonight.verdict} />
        ) : snapshot ? (
          <Card style={styles.fallbackCard}>
            <Text style={styles.fallbackPlace}>{snapshot.place}</Text>
            <View style={styles.fallbackRow}>
              <Text style={styles.fallbackScore}>{snapshot.score}</Text>
              <Text style={styles.fallbackOutOf}>of 10</Text>
            </View>
            <Text style={styles.fallbackHeadline}>{snapshot.headline}</Text>
            <Text style={styles.fallbackSentence}>{snapshot.sentence}</Text>
            <Text style={styles.fallbackNote}>
              Saved {new Date(snapshot.savedAt).toLocaleString()} · no connection
            </Text>
          </Card>
        ) : null}

        {tonight ? (
          <>
            <Pressable
              onPress={() => router.push("/brief")}
              style={({ pressed }) => [
                styles.briefButton,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.briefLabel}>See the full brief</Text>
              <Ionicons
                name="arrow-forward"
                size={16}
                color={palette.accent}
              />
            </Pressable>

            <NextMoment tonight={tonight} />
            <FactGrid tonight={tonight} />
          </>
        ) : null}

        {error ? (
          <Card style={styles.errorCard}>
            <View style={styles.errorHead}>
              <Ionicons
                name="cloud-offline-outline"
                size={16}
                color={palette.amber}
              />
              <Text style={styles.errorTitle}>Some data is missing</Text>
            </View>
            <Text style={styles.errorText}>{error}</Text>
            <Pressable
              onPress={() => void run("pull")}
              style={({ pressed }) => [
                styles.retry,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons name="refresh" size={13} color={palette.accent} />
              <Text style={styles.retryLabel}>Try again</Text>
            </Pressable>
          </Card>
        ) : null}

        <Text style={styles.footNote}>
          Times use {placeLabel(place)}&apos;s timezone · skies update every 10
          minutes
        </Text>
      </ScrollView>

      <ChangeLocationSheet
        visible={sheetOpen}
        initial={place}
        onClose={() => setSheetOpen(false)}
        onSave={changePlace}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: 16,
    paddingBottom: 120,
    paddingHorizontal: 20,
    paddingTop: 14,
  },
  brand: {
    color: palette.dim,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 2.6,
  },
  loadingCard: {
    alignItems: "center",
    gap: 12,
    paddingVertical: 46,
  },
  loadingLabel: {
    color: palette.muted,
    fontSize: 13,
  },
  fallbackCard: {
    gap: 4,
    padding: 20,
  },
  fallbackPlace: {
    color: palette.dim,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 1.6,
    textTransform: "uppercase",
  },
  fallbackRow: {
    alignItems: "flex-end",
    flexDirection: "row",
    gap: 6,
    marginTop: 4,
  },
  fallbackScore: {
    color: palette.amber,
    fontSize: 48,
    fontWeight: "700",
    letterSpacing: -2,
    lineHeight: 52,
  },
  fallbackOutOf: {
    color: palette.dim,
    fontSize: 14,
    marginBottom: 8,
  },
  fallbackHeadline: {
    color: palette.text,
    fontSize: 18,
    fontWeight: "600",
  },
  fallbackSentence: {
    color: palette.muted,
    fontSize: 13,
    lineHeight: 19,
  },
  fallbackNote: {
    color: palette.dim,
    fontSize: 11,
    marginTop: 6,
  },
  briefButton: {
    alignItems: "center",
    backgroundColor: palette.accentSoft,
    borderColor: "rgba(103, 232, 249, 0.32)",
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: "row",
    gap: 8,
    justifyContent: "center",
    paddingVertical: 14,
  },
  briefLabel: {
    color: palette.accent,
    fontSize: 14,
    fontWeight: "700",
  },
  errorCard: {
    gap: 8,
  },
  errorHead: {
    alignItems: "center",
    flexDirection: "row",
    gap: 6,
  },
  errorTitle: {
    color: palette.amber,
    fontSize: 14,
    fontWeight: "700",
  },
  errorText: {
    color: palette.muted,
    fontSize: 13,
    lineHeight: 19,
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
  footNote: {
    color: palette.dim,
    fontSize: 11,
    lineHeight: 16,
    textAlign: "center",
  },
});
