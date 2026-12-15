import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import { formatCoordinates } from "@sky/core/format";

/** Shown before the visitor picks a place — same default as the website. */
export const DEFAULT_LOCATION: Place = { lat: 40.7128, lon: -74.006 };

const PLACE_KEY = "sky-concierge:place";
const DEFAULT_MATCH_DEGREES = 0.01;

export interface Place {
  lat: number;
  lon: number;
  /** Optional name the visitor typed. */
  label?: string;
}

/** "New York" at the default spot, else the coordinates. */
export function placeLabel(place: Place): string {
  if (place.label && place.label.trim().length > 0) {
    return place.label.trim();
  }
  const isDefault =
    Math.abs(place.lat - DEFAULT_LOCATION.lat) <= DEFAULT_MATCH_DEGREES &&
    Math.abs(place.lon - DEFAULT_LOCATION.lon) <= DEFAULT_MATCH_DEGREES;
  return isDefault ? "New York" : formatCoordinates(place.lat, place.lon);
}

export async function loadPlace(): Promise<Place> {
  try {
    const raw = await AsyncStorage.getItem(PLACE_KEY);
    if (!raw) {
      return DEFAULT_LOCATION;
    }
    const parsed = JSON.parse(raw) as Partial<Place>;
    if (
      typeof parsed.lat === "number" &&
      typeof parsed.lon === "number" &&
      Number.isFinite(parsed.lat) &&
      Number.isFinite(parsed.lon)
    ) {
      return {
        lat: parsed.lat,
        lon: parsed.lon,
        ...(typeof parsed.label === "string" ? { label: parsed.label } : {}),
      };
    }
    return DEFAULT_LOCATION;
  } catch {
    return DEFAULT_LOCATION;
  }
}

export async function savePlace(place: Place): Promise<void> {
  try {
    await AsyncStorage.setItem(PLACE_KEY, JSON.stringify(place));
  } catch {
    // Saving is a convenience; never block tonight's sky on it.
  }
}

/**
 * Ask Android for permission and read the current position. Throws with a
 * message the UI can show, so a denied permission is never a silent failure.
 */
export async function readDevicePlace(): Promise<Place> {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (permission.status !== "granted") {
    throw new Error(
      "Location permission was not granted. You can type coordinates instead.",
    );
  }
  const position = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.Balanced,
  });
  return {
    lat: round(position.coords.latitude),
    lon: round(position.coords.longitude),
  };
}

function round(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}
