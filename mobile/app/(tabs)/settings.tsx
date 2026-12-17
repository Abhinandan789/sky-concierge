import Ionicons from "@expo/vector-icons/Ionicons";
import Constants from "expo-constants";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { formatCoordinates } from "@sky/core/format";
import { satelliteLabel } from "@sky/core/satellites";
import { SKY_QUALITY_PRESETS, skyQualityInfo } from "@sky/core/sky-quality";

import { Card, Screen } from "../../src/components/Frame";
import { Section } from "../../src/components/Section";
import { placeLabel } from "../../src/location";
import { useSky } from "../../src/store";
import { palette } from "../../src/theme";

export default function SettingsScreen() {
  const { place, bortle, noradIds, setBortle } = useSky();
  const quality = skyQualityInfo(bortle);
  const version = Constants.expoConfig?.version ?? "0.0.0";
  const build = Constants.expoConfig?.android?.versionCode;

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.title}>Settings</Text>

        <Section title="Place">
          <Card style={styles.card}>
            <Text style={styles.place}>{placeLabel(place)}</Text>
            <Text style={styles.note}>
              {formatCoordinates(place.lat, place.lon)}
            </Text>
            <Text style={styles.note}>
              Change it on the Tonight tab with the place name or the locate
              button.
            </Text>
          </Card>
        </Section>

        <Section title="Sky brightness">
          <Card style={styles.card}>
            <Text style={styles.note}>
              {quality.label} — naked-eye limit about magnitude{" "}
              {quality.limitMag}.
            </Text>
            <View style={styles.chips}>
              {SKY_QUALITY_PRESETS.map((preset) => {
                const active = preset.bortle === bortle;
                return (
                  <Pressable
                    key={preset.bortle}
                    onPress={() => setBortle(preset.bortle)}
                    style={({ pressed }) => [
                      styles.chip,
                      active && styles.chipActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipLabel,
                        active && styles.chipLabelActive,
                      ]}
                    >
                      {preset.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Card>
        </Section>

        <Section title="Satellites">
          <Card style={styles.card}>
            {noradIds.map((id) => (
              <View key={id} style={styles.satRow}>
                <Ionicons
                  name="sparkles-outline"
                  size={14}
                  color={palette.accent}
                />
                <Text style={styles.satName}>{satelliteLabel(id)}</Text>
              </View>
            ))}
            <Text style={styles.note}>
              Pick satellites on the Passes tab. Up to four can be tracked.
            </Text>
          </Card>
        </Section>

        <Section title="About">
          <Card style={styles.card}>
            <Text style={styles.note}>
              Version {version}
              {build ? ` (build ${build})` : ""}.
            </Text>
            <Text style={styles.note}>
              The sky maths runs on your phone; satellite orbits, aurora and
              weather come from CelesTrak, NOAA SWPC and Open-Meteo.
            </Text>
          </Card>
        </Section>
      </ScrollView>
    </Screen>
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
  card: {
    gap: 8,
    padding: 16,
  },
  place: {
    color: palette.text,
    fontSize: 17,
    fontWeight: "600",
  },
  note: {
    color: palette.dim,
    fontSize: 12,
    lineHeight: 18,
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    borderColor: palette.border,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 7,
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
  satRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 8,
  },
  satName: {
    color: palette.textSoft,
    fontSize: 13,
    fontWeight: "600",
  },
});
