import Ionicons from "@expo/vector-icons/Ionicons";
import { StyleSheet, Text, View } from "react-native";

import { palette } from "../theme";
import { formatAge } from "../tonight";

/**
 * Shown when the pass list comes from a saved CelesTrak copy instead of the
 * network, so a person knows the times may be a little old.
 */
export function StaleDataNote({ savedAt }: { savedAt: number }) {
  return (
    <View style={styles.note}>
      <Ionicons name="cloud-offline-outline" size={13} color={palette.amber} />
      <Text style={styles.text}>
        Saved satellite data · {formatAge(savedAt)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  note: {
    alignItems: "center",
    alignSelf: "flex-start",
    backgroundColor: "rgba(251, 191, 36, 0.1)",
    borderRadius: 999,
    flexDirection: "row",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  text: {
    color: palette.amber,
    fontSize: 11,
    fontWeight: "600",
  },
});
