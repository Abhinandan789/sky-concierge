import AsyncStorage from "@react-native-async-storage/async-storage";
import { buildTonightBrief } from "@sky/core/brief";
import { formatTime, timeZoneFor } from "@sky/core/format";
import { isPassVisible } from "@sky/core/iss-passes";
import { getTonightBounds } from "@sky/core/moon";
import { DEFAULT_BORTLE } from "@sky/core/sky-quality";
import type { IssPass, SkyBrief } from "@sky/core/types";
import { buildVerdict, type SkyVerdict } from "@sky/core/verdict";

import { placeLabel, type Place } from "./location";
import { resetStaleTle, skyFetcher, staleTle } from "./tle-store";

/** Satellites tracked until the picker arrives (same default as the site). */
export const TRACKED_NORAD_IDS = ["25544"];

const SNAPSHOT_KEY = "sky-concierge:last-tonight";

export interface Tonight {
  brief: SkyBrief;
  verdict: SkyVerdict;
  timeZone: string;
  computedAt: number;
  /** When the saved satellite copy was taken, or null for fresh data. */
  tleSavedAt: number | null;
}

/** Offline copy: enough to show the last verdict without a network. */
export interface TonightSnapshot {
  place: string;
  score: number;
  headline: string;
  sentence: string;
  savedAt: number;
}

/** Compute tonight's brief and verdict on the phone. */
export async function computeTonight(
  place: Place,
  options: { bortle?: number; noradIds?: string[] } = {},
): Promise<Tonight> {
  const now = new Date();
  resetStaleTle();
  const brief = await buildTonightBrief(
    { lat: place.lat, lon: place.lon },
    {
      noradIds: options.noradIds ?? TRACKED_NORAD_IDS,
      bortle: options.bortle ?? DEFAULT_BORTLE,
      now,
      fetcher: skyFetcher,
    },
  );
  const timeZone = timeZoneFor(place.lat, place.lon);
  const verdict = buildVerdict(
    brief,
    timeZone,
    getTonightBounds({ lat: place.lat, lon: place.lon }, now),
  );
  return {
    brief,
    verdict,
    timeZone,
    computedAt: now.getTime(),
    tleSavedAt: staleTle()?.savedAt ?? null,
  };
}

/** The next pass a person can really see (above the horizon, sunlit, dark sky). */
export function nextVisiblePass(brief: SkyBrief): IssPass | null {
  return brief.issPasses.find((pass) => isPassVisible(pass)) ?? null;
}

/** "3 h ago", "12 min ago" — for saved satellite data. */
export function formatAge(savedAt: number): string {
  const minutes = Math.max(0, Math.round((Date.now() - savedAt) / 60_000));
  if (minutes < 1) {
    return "just now";
  }
  if (minutes < 60) {
    return `${minutes} min ago`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `${hours} h ago`;
  }
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

export function passLine(pass: IssPass, timeZone: string): string {
  return `${formatTime(pass.start, timeZone)} · ${pass.maxElevationDeg}° high`;
}

export async function saveSnapshot(
  place: Place,
  tonight: Tonight,
): Promise<void> {
  const snapshot: TonightSnapshot = {
    place: placeLabel(place),
    score: tonight.verdict.score,
    headline: tonight.verdict.headline,
    sentence: tonight.verdict.sentence,
    savedAt: Date.now(),
  };
  try {
    await AsyncStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snapshot));
  } catch {
    // A missing offline copy is not worth an error.
  }
}

export async function readSnapshot(): Promise<TonightSnapshot | null> {
  try {
    const raw = await AsyncStorage.getItem(SNAPSHOT_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<TonightSnapshot>;
    if (
      typeof parsed.score === "number" &&
      typeof parsed.headline === "string" &&
      typeof parsed.sentence === "string"
    ) {
      return parsed as TonightSnapshot;
    }
    return null;
  } catch {
    return null;
  }
}
