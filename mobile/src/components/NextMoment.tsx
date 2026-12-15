import Ionicons from "@expo/vector-icons/Ionicons";
import { StyleSheet, Text, View } from "react-native";

import { formatTime } from "@sky/core/format";

import { palette } from "../theme";
import { nextVisiblePass, passLine, type Tonight } from "../tonight";
import { Card } from "./Frame";
import { StaleDataNote } from "./StaleDataNote";

/** The two things that matter next: a pass, and when the sky goes dark. */
export function NextMoment({ tonight }: { tonight: Tonight }) {
  const { brief, timeZone } = tonight;
  const pass = nextVisiblePass(brief);
  const moon = brief.moon;
  const darkWindow = moon.moonDownAllNight
    ? "The Moon stays down all night"
    : moon.bestViewingWindow
      ? `From ${formatTime(moon.bestViewingWindow.start, timeZone)}`
      : "The Moon is up through the night";

  return (
    <Card style={styles.card}>
      <View style={styles.row}>
        <View style={[styles.icon, styles.iconAccent]}>
          <Ionicons name="sparkles" size={18} color={palette.accent} />
        </View>
        <View style={styles.body}>
          <Text style={styles.label}>NEXT VISIBLE PASS</Text>
          {pass ? (
            <>
              <Text style={styles.value}>{passLine(pass, timeZone)}</Text>
              <Text style={styles.note}>
                {pass.satelliteName ?? "Satellite"} · {relativeToNow(pass.start)}
              </Text>
              {tonight.tleSavedAt ? (
                <StaleDataNote savedAt={tonight.tleSavedAt} />
              ) : null}
            </>
          ) : (
            <Text style={styles.value}>No visible pass tonight</Text>
          )}
        </View>
      </View>

      <View style={styles.divider} />

      <View style={styles.row}>
        <View style={[styles.icon, styles.iconViolet]}>
          <Ionicons name="moon" size={16} color={palette.violet} />
        </View>
        <View style={styles.body}>
          <Text style={styles.label}>DARKEST WINDOW</Text>
          <Text style={styles.value}>{darkWindow}</Text>
          <Text style={styles.note}>
            {moon.phaseName} · {Math.round(moon.illumination * 100)}% lit
          </Text>
        </View>
      </View>
    </Card>
  );
}

function relativeToNow(when: Date): string {
  const minutes = Math.max(
    0,
    Math.round((when.getTime() - Date.now()) / 60_000),
  );
  if (minutes < 1) {
    return "now";
  }
  if (minutes < 60) {
    return `in ${minutes} min`;
  }
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `in ${hours} h` : `in ${hours} h ${rest} min`;
}

const styles = StyleSheet.create({
  card: {
    gap: 12,
    paddingVertical: 14,
  },
  row: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
  },
  icon: {
    alignItems: "center",
    borderRadius: 14,
    height: 40,
    justifyContent: "center",
    width: 40,
  },
  iconAccent: {
    backgroundColor: "rgba(103, 232, 249, 0.14)",
  },
  iconViolet: {
    backgroundColor: "rgba(165, 180, 252, 0.14)",
  },
  body: {
    flex: 1,
    gap: 2,
  },
  label: {
    color: palette.dim,
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 1.4,
  },
  value: {
    color: palette.text,
    fontSize: 15,
    fontWeight: "600",
  },
  note: {
    color: palette.dim,
    fontSize: 11,
  },
  divider: {
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    height: 1,
    marginLeft: 52,
  },
});
