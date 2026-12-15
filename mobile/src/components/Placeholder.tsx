import Ionicons from "@expo/vector-icons/Ionicons";
import { StyleSheet, Text, View } from "react-native";

import { palette } from "../theme";
import { Screen } from "./Frame";

/** Temporary screen body for tabs that arrive in a later build. */
export function Placeholder({
  title,
  body,
  next,
  icon = "construct-outline",
}: {
  title: string;
  body: string;
  next: string;
  icon?: "construct-outline" | "compass-outline" | "notifications-outline" | "options-outline";
}) {
  return (
    <Screen>
      <View style={styles.wrap}>
        <Text style={styles.title}>{title}</Text>
        <View style={styles.empty}>
          <View style={styles.iconCircle}>
            <Ionicons name={icon} size={26} color={palette.accent} />
          </View>
          <Text style={styles.body}>{body}</Text>
          <View style={styles.pill}>
            <Ionicons name="time-outline" size={13} color={palette.dim} />
            <Text style={styles.next}>{next}</Text>
          </View>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 16,
    padding: 20,
  },
  title: {
    color: palette.text,
    fontSize: 30,
    fontWeight: "700",
    letterSpacing: -0.6,
  },
  empty: {
    alignItems: "center",
    backgroundColor: palette.card,
    borderColor: palette.border,
    borderRadius: 24,
    borderWidth: 1,
    gap: 12,
    padding: 24,
  },
  iconCircle: {
    alignItems: "center",
    backgroundColor: palette.accentSoft,
    borderRadius: 999,
    height: 56,
    justifyContent: "center",
    width: 56,
  },
  body: {
    color: palette.muted,
    fontSize: 14,
    lineHeight: 21,
    textAlign: "center",
  },
  pill: {
    alignItems: "center",
    backgroundColor: "rgba(255, 255, 255, 0.04)",
    borderRadius: 999,
    flexDirection: "row",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  next: {
    color: palette.dim,
    fontSize: 11,
    fontWeight: "600",
  },
});
