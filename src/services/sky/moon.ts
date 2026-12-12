import * as SunCalc from "suncalc";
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

/**
 * Find the astronomical-darkness window for "tonight" — the night we are
 * currently inside, or the one approaching next.
 *
 * SunCalc's `getTimes(now)` can't be trusted for this: it anchors the
 * calendar day to the *server's* timezone, and mid-night it pairs the
 * upcoming `night` with the already-passed `nightEnd`, producing a backwards
 * window. Instead we anchor on the observer's **solar noon** — a property of
 * the coordinates, so it is timezone-agnostic:
 *   1. take the server-local day containing `now`;
 *   2. if `now` precedes that day's solar noon, step back one day
 *      (via calendar arithmetic, so DST-transition days stay correct);
 *   3. tonight = [thatDay.night, nextDay.nightEnd].
 */
export function getTonightBounds(
  location: LatLon,
  now: Date,
): NightBounds | null {
  const startOfLocalDay = (date: Date) =>
    new Date(date.getFullYear(), date.getMonth(), date.getDate());

  let day = startOfLocalDay(now);
  let dayTimes = SunCalc.getTimes(day, location.lat, location.lon);
  const solarNoon = dayTimes.solarNoon;
  if (!solarNoon) return null;

  if (now.getTime() < solarNoon.getTime()) {
    day = new Date(day.getFullYear(), day.getMonth(), day.getDate() - 1);
    dayTimes = SunCalc.getTimes(day, location.lat, location.lon);
  }

  const nextDay = new Date(
    day.getFullYear(),
    day.getMonth(),
    day.getDate() + 1,
  );
  const nextDayTimes = SunCalc.getTimes(nextDay, location.lat, location.lon);

  const start = dayTimes.night;
  const end = nextDayTimes.nightEnd;

  // Polar day/night can leave these undefined; degrade gracefully.
  if (!start || !end) return null;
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
