import Ionicons from "@expo/vector-icons/Ionicons";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { formatCoordinates } from "@sky/core/format";

import type { Place } from "../location";
import { placeLabel } from "../location";
import { palette } from "../theme";

/**
 * Place line styled as one tappable block: the name opens the place sheet,
 * the round button on the right asks the phone for a fresh location.
 */
export function PlaceHeader({
  place,
  busy,
  onLocate,
  onChange,
}: {
  place: Place;
  busy: boolean;
  onLocate: () => void;
  onChange: () => void;
}) {
  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={onChange}
        accessibilityRole="button"
        accessibilityLabel="Change place"
        style={({ pressed }) => [styles.placeBlock, pressed && styles.pressed]}
      >
        <View style={styles.nameRow}>
          <Text style={styles.place} numberOfLines={1}>
            {placeLabel(place)}
          </Text>
          <Ionicons name="chevron-down" size={18} color={palette.dim} />
        </View>
        <Text style={styles.coords}>
          {formatCoordinates(place.lat, place.lon)}
        </Text>
      </Pressable>

      <Pressable
        onPress={onLocate}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel="Use my location"
        style={({ pressed }) => [
          styles.locateButton,
          pressed && styles.pressed,
        ]}
      >
        {busy ? (
          <ActivityIndicator color={palette.accent} size="small" />
        ) : (
          <Ionicons name="locate-outline" size={20} color={palette.accent} />
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
  },
  placeBlock: {
    flex: 1,
    gap: 2,
  },
  nameRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 6,
  },
  place: {
    color: palette.text,
    flexShrink: 1,
    fontSize: 30,
    fontWeight: "700",
    letterSpacing: -0.8,
  },
  coords: {
    color: palette.dim,
    fontSize: 12,
    letterSpacing: 0.3,
  },
  locateButton: {
    alignItems: "center",
    backgroundColor: palette.accentSoft,
    borderColor: "rgba(103, 232, 249, 0.32)",
    borderRadius: 999,
    borderWidth: 1,
    height: 46,
    justifyContent: "center",
    width: 46,
  },
  pressed: {
    opacity: 0.65,
  },
});
