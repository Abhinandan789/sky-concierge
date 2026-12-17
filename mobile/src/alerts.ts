import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { ALERT_EVENT_TYPES, type AlertEventType } from "@sky/core/types";

import type { Place } from "./location";

const PREFS_KEY = "sky-concierge:alerts";
const CHANNEL_ID = "alerts";
const DEFAULT_API_URL = "https://sky-concierge-six.vercel.app";

export interface AlertPrefs {
  enabled: boolean;
  events: AlertEventType[];
  /** True when alerts are off here but the server opt-out still failed. */
  optOutPending: boolean;
}

export const DEFAULT_ALERT_PREFS: AlertPrefs = {
  enabled: false,
  events: [...ALERT_EVENT_TYPES],
  optOutPending: false,
};

export const ALERT_EVENT_OPTIONS: {
  key: AlertEventType;
  label: string;
  note: string;
}[] = [
  {
    key: "iss",
    label: "Satellite passes",
    note: "About an hour before a visible pass.",
  },
  {
    key: "aurora",
    label: "Aurora",
    note: "When the forecast reaches your latitude.",
  },
  {
    key: "showers",
    label: "Meteor showers",
    note: "Up to three days before a peak.",
  },
];

/** Base URL of the Sky Concierge server (set in app.json extra.apiUrl). */
export function apiUrl(): string {
  const extra = Constants.expoConfig?.extra as { apiUrl?: unknown } | undefined;
  const value = typeof extra?.apiUrl === "string" ? extra.apiUrl.trim() : "";
  return (value || DEFAULT_API_URL).replace(/\/+$/, "");
}

/** The Android channel the server targets with channel_id "alerts". */
export async function ensureNotificationChannel(): Promise<void> {
  if (Platform.OS !== "android") {
    return;
  }
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: "Sky alerts",
    description: "Satellite passes, aurora and meteor showers",
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: "#67e8f9",
    sound: "default",
  });
}

export async function readAlertPrefs(): Promise<AlertPrefs> {
  try {
    const raw = await AsyncStorage.getItem(PREFS_KEY);
    if (!raw) {
      return DEFAULT_ALERT_PREFS;
    }
    const parsed = JSON.parse(raw) as Partial<AlertPrefs>;
    const events = Array.isArray(parsed.events)
      ? ALERT_EVENT_TYPES.filter((key) =>
          (parsed.events as unknown[]).includes(key),
        )
      : [...ALERT_EVENT_TYPES];
    const enabled = parsed.enabled === true;
    return {
      enabled,
      events: events.length > 0 ? events : [...ALERT_EVENT_TYPES],
      optOutPending: !enabled && parsed.optOutPending === true,
    };
  } catch {
    return DEFAULT_ALERT_PREFS;
  }
}

export async function saveAlertPrefs(prefs: AlertPrefs): Promise<void> {
  try {
    await AsyncStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // A lost preference just means the Alerts tab asks again next time.
  }
}

/** True when the app may show notifications for Sky Concierge. */
export async function notificationsAllowed(): Promise<boolean> {
  const status = await Notifications.getPermissionsAsync();
  return status.status === "granted";
}

/** Ask for notification permission; returns true when the phone allows them. */
export async function requestNotificationsPermission(): Promise<boolean> {
  await ensureNotificationChannel();
  const status = await Notifications.getPermissionsAsync();
  if (status.status === "granted") {
    return true;
  }
  const next = await Notifications.requestPermissionsAsync();
  return next.status === "granted";
}

/** The phone's Firebase push token, used by the server to send alerts. */
export async function devicePushToken(): Promise<string> {
  await ensureNotificationChannel();
  const token = await Notifications.getDevicePushTokenAsync();
  if (typeof token.data !== "string" || token.data.length === 0) {
    throw new Error("The phone did not return a push token.");
  }
  return token.data;
}

async function sendRegistration(
  token: string,
  place: Place,
  events: AlertEventType[],
): Promise<void> {
  const response = await fetch(`${apiUrl()}/api/device-push`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      token,
      platform: Platform.OS,
      lat: place.lat,
      lon: place.lon,
      events,
    }),
  });
  if (response.ok) {
    return;
  }
  let detail = "";
  try {
    const body = (await response.json()) as {
      error?: { message?: string };
    };
    detail = body.error?.message ?? "";
  } catch {
    // Not JSON — fall back to the status code below.
  }
  if (response.status === 404) {
    throw new Error("Phone alerts are not live on the server yet.");
  }
  throw new Error(detail || `The server returned HTTP ${response.status}.`);
}

/** Save this phone's token, place and events on the server. */
export async function registerForAlerts(
  place: Place,
  events: AlertEventType[],
): Promise<void> {
  const token = await devicePushToken();
  await sendRegistration(token, place, events);
}

/**
 * Stop alerts for this phone: disable the token on the server. Returns false
 * when the phone has no push token (nothing to disable), so turning alerts off
 * never fails on a token lookup. A failed server call throws.
 */
export async function unregisterFromAlerts(): Promise<boolean> {
  let token: string;
  try {
    token = await devicePushToken();
  } catch {
    return false;
  }
  const response = await fetch(`${apiUrl()}/api/device-push`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
  });
  if (!response.ok) {
    throw new Error(`The server returned HTTP ${response.status}.`);
  }
  return true;
}

/** Turn a raw error into a sentence the Alerts tab can show. */
export function alertErrorMessage(problem: unknown): string {
  const raw = problem instanceof Error ? problem.message : String(problem);
  if (/firebase|fcm|google-services|service/i.test(raw)) {
    return "Push is not set up in this app build yet. Install a newer APK.";
  }
  if (/network request failed|failed to fetch|timed out/i.test(raw)) {
    return "Could not reach Sky Concierge. Check your connection and try again.";
  }
  return raw || "Something went wrong. Try again.";
}

/** Where a notification tap should land in the app. */
export function alertRoute(event: unknown): "/passes" | "/" {
  return event === "iss" ? "/passes" : "/";
}
