import { useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import type { Place } from "../location";
import { palette } from "../theme";

/**
 * Manual coordinates, the fallback when the phone refuses location access.
 * Values are checked before they leave the sheet.
 */
export function ChangeLocationSheet({
  visible,
  initial,
  onClose,
  onSave,
}: {
  visible: boolean;
  initial: Place;
  onClose: () => void;
  onSave: (place: Place) => void;
}) {
  const [lat, setLat] = useState(String(initial.lat));
  const [lon, setLon] = useState(String(initial.lon));
  const [label, setLabel] = useState(initial.label ?? "");
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    const latValue = Number(lat.replace(",", "."));
    const lonValue = Number(lon.replace(",", "."));
    if (!Number.isFinite(latValue) || latValue < -90 || latValue > 90) {
      setError("Latitude must be a number between -90 and 90.");
      return;
    }
    if (!Number.isFinite(lonValue) || lonValue < -180 || lonValue > 180) {
      setError("Longitude must be a number between -180 and 180.");
      return;
    }
    setError(null);
    onSave({
      lat: latValue,
      lon: lonValue,
      ...(label.trim().length > 0 ? { label: label.trim() } : {}),
    });
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.backdrop}
      >
        <Pressable style={styles.backdropTap} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.grabber} />
          {/* The sheet scrolls, so Save stays reachable on a short screen or
              with the keyboard open. */}
          <ScrollView
            contentContainerStyle={styles.sheetBody}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
          <View style={styles.header}>
            <Text style={styles.title}>Set your place</Text>
            <Pressable onPress={onClose} style={styles.close}>
              <Text style={styles.closeLabel}>✕</Text>
            </Pressable>
          </View>
          <Text style={styles.hint}>
            Type coordinates, or use the locate button for your phone&apos;s
            position.
          </Text>

          <View style={styles.inputRow}>
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Latitude</Text>
              <TextInput
                value={lat}
                onChangeText={setLat}
                keyboardType="numbers-and-punctuation"
                autoCorrect={false}
                style={styles.input}
              />
            </View>
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Longitude</Text>
              <TextInput
                value={lon}
                onChangeText={setLon}
                keyboardType="numbers-and-punctuation"
                autoCorrect={false}
                style={styles.input}
              />
            </View>
          </View>

          <View style={styles.field}>
            <Text style={styles.fieldLabel}>Name (optional)</Text>
            <TextInput
              value={label}
              onChangeText={setLabel}
              placeholder="Home, rooftop, campsite…"
              placeholderTextColor={palette.dim}
              autoCorrect={false}
              style={styles.input}
            />
          </View>

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <Pressable
            onPress={save}
            style={({ pressed }) => [styles.save, pressed && styles.pressed]}
          >
            <Text style={styles.saveLabel}>Save place</Text>
          </Pressable>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    backgroundColor: "rgba(2, 3, 8, 0.7)",
    flex: 1,
    justifyContent: "flex-end",
  },
  backdropTap: {
    flex: 1,
  },
  sheet: {
    backgroundColor: "#0a0c16",
    borderColor: palette.border,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    maxHeight: "88%",
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 24,
  },
  sheetBody: {
    gap: 12,
  },
  grabber: {
    alignSelf: "center",
    backgroundColor: "rgba(255, 255, 255, 0.18)",
    borderRadius: 999,
    height: 4,
    marginBottom: 6,
    width: 40,
  },
  header: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  title: {
    color: palette.text,
    fontSize: 21,
    fontWeight: "700",
    letterSpacing: -0.3,
  },
  close: {
    alignItems: "center",
    backgroundColor: "rgba(255, 255, 255, 0.05)",
    borderRadius: 999,
    height: 30,
    justifyContent: "center",
    width: 30,
  },
  closeLabel: {
    color: palette.muted,
    fontSize: 13,
  },
  hint: {
    color: palette.muted,
    fontSize: 13,
    lineHeight: 19,
  },
  inputRow: {
    flexDirection: "row",
    gap: 10,
  },
  field: {
    flex: 1,
    gap: 6,
  },
  fieldLabel: {
    color: palette.dim,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 1.2,
    textTransform: "uppercase",
  },
  input: {
    backgroundColor: "rgba(255, 255, 255, 0.05)",
    borderColor: palette.border,
    borderRadius: 14,
    borderWidth: 1,
    color: palette.text,
    fontSize: 15,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  error: {
    color: palette.rose,
    fontSize: 12,
  },
  save: {
    alignItems: "center",
    backgroundColor: palette.accent,
    borderRadius: 16,
    marginTop: 4,
    paddingVertical: 14,
  },
  saveLabel: {
    color: "#04141a",
    fontSize: 15,
    fontWeight: "700",
  },
  pressed: {
    opacity: 0.8,
  },
});
