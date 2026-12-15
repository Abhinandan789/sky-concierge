import * as SunCalc from "suncalc";
import { timeZoneFor } from "@/lib/utils";
import type { LatLon, MoonInfo, ViewingWindow } from "@/types";

const PHASE_NAMES = [
  "New Moon",
  "Waxing Crescent",
  "First Quarter",
  "Waxing Gibbous",
  "Full Moon",
  "Waning Gibbous",
  "Last Quarter",
  "Waning Crescent",
] as const;

/** Map a SunCalc phase (0 = new, 0.5 = full, 1 = new again) to a name. */
export function phaseName(phase: number): string {
  const index = Math.round(phase * 8) % 8;
  return PHASE_NAMES[index];
}

const DARK_SAMPLE_MINUTES = 10;
const MIN_DARK_WINDOW_MINUTES = 30;
/** Bisection steps used to land a horizon crossing to about a second. */
const REFINE_STEPS = 24;

/** Moon altitude in degrees above the horizon at a moment. */
function moonAltitude(location: LatLon, date: Date): number {
  return SunCalc.getMoonPosition(date, location.lat, location.lon).altitude;
}

/**
 * Refine a sign change of `f` between two times to the crossing instant.
 * Ten bisection steps already beat a minute; 24 is effectively exact and
 * still cheap because it only runs on the few edges per night.
 */
function refineCrossing(
  f: (date: Date) => number,
  before: Date,
  after: Date,
): Date {
  let low = before.getTime();
  let high = after.getTime();
  const lowSign = f(before) < 0;
  for (let i = 0; i < REFINE_STEPS; i += 1) {
    const mid = (low + high) / 2;
    const sign = f(new Date(mid)) < 0;
    if (sign === lowSign) {
      low = mid;
    } else {
      high = mid;
    }
  }
  return new Date(Math.round((low + high) / 2));
}

export interface DarkWindow {
  start: Date;
  end: Date;
}

/**
 * Sample the Moon's altitude across the night and group contiguous
 * below-horizon periods into dark windows. Edges are refined by bisection, so
 * the window starts exactly at moonset — not at the next sample tick.
 */
export function findDarkWindows(
  location: LatLon,
  nightStart: Date,
  nightEnd: Date,
): DarkWindow[] {
  const windows: DarkWindow[] = [];
  const altitudeAt = (date: Date) => moonAltitude(location, date);
  const stepMs = DARK_SAMPLE_MINUTES * 60_000;

  let windowStart: Date | null = null;
  let previous: Date | null = null;

  for (
    let t = nightStart.getTime();
    t <= nightEnd.getTime();
    t += stepMs
  ) {
    const date = new Date(Math.min(t, nightEnd.getTime()));
    const belowHorizon = altitudeAt(date) < 0;

    if (previous !== null) {
      const previousBelow = altitudeAt(previous) < 0;
      if (belowHorizon !== previousBelow) {
        const crossing = refineCrossing(altitudeAt, previous, date);
        if (belowHorizon) {
          windowStart = crossing;
        } else if (windowStart !== null) {
          windows.push({ start: windowStart, end: crossing });
          windowStart = null;
        }
      }
    }

    if (belowHorizon && windowStart === null) {
      windowStart = date;
    }
    previous = date;
    if (date.getTime() >= nightEnd.getTime()) {
      break;
    }
  }

  if (windowStart !== null) {
    windows.push({ start: windowStart, end: nightEnd });
  }

  return windows;
}

/**
 * The Moon's rise and set inside tonight's window, refined to the second.
 * SunCalc's own `getMoonTimes` scans a calendar day, so it happily returns a
 * set that already happened — exactly the bug this replaces.
 */
export function findMoonRiseSet(
  location: LatLon,
  nightStart: Date,
  nightEnd: Date,
): { rise: Date | null; set: Date | null } {
  const altitudeAt = (date: Date) => moonAltitude(location, date);
  let rise: Date | null = null;
  let set: Date | null = null;

  const stepMs = DARK_SAMPLE_MINUTES * 60_000;
  let previous = nightStart;
  let previousBelow = altitudeAt(previous) < 0;

  for (
    let t = nightStart.getTime() + stepMs;
    t <= nightEnd.getTime();
    t += stepMs
  ) {
    const date = new Date(Math.min(t, nightEnd.getTime()));
    const below = altitudeAt(date) < 0;
    if (below !== previousBelow) {
      const crossing = refineCrossing(altitudeAt, previous, date);
      if (!below && rise === null) {
        rise = crossing;
      } else if (below && set === null) {
        set = crossing;
      }
      if (rise && set) {
        break;
      }
    }
    previous = date;
    previousBelow = below;
  }

  return { rise, set };
}

export interface NightBounds {
  start: Date;
  end: Date;
}

/** Wall-clock parts of a UTC instant, as seen in an IANA timezone. */
function zoneParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const read = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value ?? "0");
  return {
    year: read("year"),
    month: read("month"),
    day: read("day"),
    // Some engines report midnight as 24.
    hour: read("hour") % 24,
    minute: read("minute"),
    second: read("second"),
  };
}

/** Offset (ms) to add to UTC to get wall-clock time in the zone. */
function zoneOffsetMs(date: Date, timeZone: string) {
  const { year, month, day, hour, minute, second } = zoneParts(
    date,
    timeZone,
  );
  return Date.UTC(year, month - 1, day, hour, minute, second) - date.getTime();
}

/** Step a calendar day in wall-clock terms, immune to DST and server TZ. */
function addDays(
  parts: { year: number; month: number; day: number },
  days: number,
) {
  const stepped = new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day + days),
  );
  return {
    year: stepped.getUTCFullYear(),
    month: stepped.getUTCMonth() + 1,
    day: stepped.getUTCDate(),
  };
}

/** The UTC instant of local noon on a wall-clock date. */
function zonedNoon(
  parts: { year: number; month: number; day: number },
  timeZone: string,
): Date {
  const guess = Date.UTC(parts.year, parts.month - 1, parts.day, 12);
  return new Date(guess - zoneOffsetMs(new Date(guess), timeZone));
}

/**
 * Find the astronomical-darkness window for "tonight" — the night we are
 * currently inside, or the one approaching next.
 *
 * SunCalc's `getTimes(now)` can't be trusted for this: it groups events by
 * the UTC day of the instant it receives, so a local midnight east of GMT
 * lands on the *previous* day. That returned the night that had already
 * ended, one day stale. Instead we work in the observer's own timezone:
 *   1. read the local calendar date of `now`;
 *   2. hand SunCalc local *noon* as the anchor, so it always picks that day;
 *   3. if `now` precedes that day's solar noon, step back one day;
 *   4. tonight = [thatDay.night, nextDay.nightEnd].
 * The server's own timezone plays no part.
 */
export function getTonightBounds(
  location: LatLon,
  now: Date,
): NightBounds | null {
  const timeZone = timeZoneFor(location.lat, location.lon);
  const today = zoneParts(now, timeZone);
  const todayNoonTimes = SunCalc.getTimes(
    zonedNoon(today, timeZone),
    location.lat,
    location.lon,
  );
  const solarNoon = todayNoonTimes.solarNoon;
  if (!solarNoon) return null;

  const anchor =
    now.getTime() < solarNoon.getTime() ? addDays(today, -1) : today;
  const dayTimes = SunCalc.getTimes(
    zonedNoon(anchor, timeZone),
    location.lat,
    location.lon,
  );
  const nextDayTimes = SunCalc.getTimes(
    zonedNoon(addDays(anchor, 1), timeZone),
    location.lat,
    location.lon,
  );

  const start = dayTimes.night;
  const end = nextDayTimes.nightEnd;

  // Polar day/night can leave these undefined; degrade gracefully.
  if (!start || !end || end.getTime() <= start.getTime()) return null;
  return { start, end };
}

export function computeMoonInfo(location: LatLon, now: Date): MoonInfo {
  const bounds = getTonightBounds(location, now);
  const illumination = SunCalc.getMoonIllumination(now);

  if (!bounds) {
    return {
      illumination: Math.round(illumination.fraction * 100) / 100,
      phaseName: phaseName(illumination.phase),
      moonrise: null,
      moonset: null,
      bestViewingWindow: null,
      moonDownAllNight: false,
      darkHours: 0,
    };
  }

  const { start: nightStart, end: nightEnd } = bounds;
  const { rise: moonrise, set: moonset } = findMoonRiseSet(
    location,
    nightStart,
    nightEnd,
  );

  // All below-horizon time counts toward darkHours; the minimum-duration
  // filter applies only when picking a *recommended* window, so a night with
  // brief moon-free bursts is still reported as dark.
  const darkWindows = findDarkWindows(location, nightStart, nightEnd);
  const darkMinutes = darkWindows.reduce(
    (sum, window) =>
      sum + (window.end.getTime() - window.start.getTime()) / 60_000,
    0,
  );

  let bestViewingWindow: ViewingWindow | null = null;
  for (const window of darkWindows) {
    const duration = window.end.getTime() - window.start.getTime();
    if (
      duration < MIN_DARK_WINDOW_MINUTES * 60_000 ||
      (bestViewingWindow !== null &&
        duration <=
          bestViewingWindow.end.getTime() - bestViewingWindow.start.getTime())
    ) {
      continue;
    }
    bestViewingWindow = window;
  }

  const nightMinutes = (nightEnd.getTime() - nightStart.getTime()) / 60_000;

  return {
    illumination: Math.round(illumination.fraction * 100) / 100,
    phaseName: phaseName(illumination.phase),
    moonrise,
    moonset,
    bestViewingWindow,
    moonDownAllNight: nightMinutes > 0 && darkMinutes >= nightMinutes * 0.9,
    darkHours: Math.round((darkMinutes / 60) * 10) / 10,
  };
}
