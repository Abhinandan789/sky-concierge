import type { PropsWithChildren } from "react";
import { StyleSheet, Text, View } from "react-native";

import { palette } from "../theme";

/** Small heading over a block, so the brief scans like a list of sections. */
export function Section({
  title,
  note,
  children,
}: PropsWithChildren<{ title: string; note?: string }>) {
  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <Text style={styles.title}>{title}</Text>
        {note ? <Text style={styles.note}>{note}</Text> : null}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 8,
  },
  head: {
    alignItems: "baseline",
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 2,
  },
  title: {
    color: palette.muted,
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.4,
  },
  note: {
    color: palette.dim,
    fontSize: 11,
  },
});
