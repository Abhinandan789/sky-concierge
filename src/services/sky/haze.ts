import type { HazeInfo, HazeLevel } from "@/types";

/**
 * Air quality for tonight, from Open-Meteo's free air-quality API (no key).
 * Haze and smoke dim faint stars far more than a little moonlight does, so
 * the verdict and the sky card use it next to cloud cover.
 */

export interface HazeForecastHour {
  /** ISO hour boundary, e.g. "2026-12-12T18:00". */
  time: string;
  pm25: number | null;
  aqi: number | null;
}

const AQI_URL = "https://air-quality-api.open-meteo.com/v1/air-quality";

/** Fetch the next 72 hours of PM2.5 and US AQI for a location. */
export async function fetchHazeForecast(
  lat: number,
  lon: number,
  fetcher: typeof fetch = fetch,
): Promise<HazeForecastHour[]> {
  const url =
    `${AQI_URL}?latitude=${lat}&longitude=${lon}` +
    `&hourly=pm2_5,us_aqi&timezone=UTC&forecast_days=3`;
  const response = await fetcher(url);
  if (!response.ok) {
    throw new Error(`Open-Meteo air quality responded with ${response.status}`);
  }
  const body = (await response.json()) as {
    hourly?: {
      time?: string[];
      pm2_5?: (number | null)[];
      us_aqi?: (number | null)[];
    };
  };
  const times = body.hourly?.time ?? [];
  if (times.length === 0) {
    throw new Error("Malformed Open-Meteo air quality response");
  }
  const pm25 = body.hourly?.pm2_5 ?? [];
  const aqi = body.hourly?.us_aqi ?? [];
  return times.map((time, index) => ({
    time,
    pm25: pm25[index] ?? null,
    aqi: aqi[index] ?? null,
  }));
}

function parseUtcHour(time: string): Date {
  if (/[zZ]$/.test(time) || /[+-]\d\d:\d\d$/.test(time)) {
    return new Date(time);
  }
  return new Date(`${time}Z`);
}

function hazeLevel(pm25: number): HazeLevel {
  if (pm25 < 20) return "CLEAR";
  if (pm25 < 60) return "LIGHT";
  return "HAZY";
}

function hazeNote(level: HazeLevel, pm25: number): string {
  const rounded = Math.round(pm25);
  if (level === "CLEAR") {
    return `Clear air (PM2.5 ${rounded}) — little haze tonight.`;
  }
  if (level === "LIGHT") {
    return `Some haze (PM2.5 ${rounded}) — the faintest stars will fade.`;
  }
  return `Thick haze (PM2.5 ${rounded}) — only bright objects will cut through.`;
}

/**
 * Average tonight's haze over the dark window. Returns null when no model
 * hour falls inside the window, so the UI can stay quiet.
 */
export function summarizeHaze(
  forecast: HazeForecastHour[],
  nightStart: Date,
  nightEnd: Date,
): HazeInfo | null {
  const pm: number[] = [];
  const aqi: number[] = [];
  for (const hour of forecast) {
    const time = parseUtcHour(hour.time).getTime();
    if (time < nightStart.getTime() || time >= nightEnd.getTime()) {
      continue;
    }
    if (hour.pm25 !== null) {
      pm.push(hour.pm25);
    }
    if (hour.aqi !== null) {
      aqi.push(hour.aqi);
    }
  }
  if (pm.length === 0) {
    return null;
  }
  const pm25 = Math.round((pm.reduce((a, b) => a + b, 0) / pm.length) * 10) / 10;
  const aqiAverage =
    aqi.length > 0
      ? Math.round(aqi.reduce((a, b) => a + b, 0) / aqi.length)
      : null;
  const level = hazeLevel(pm25);
  return { aqi: aqiAverage, pm25, level, note: hazeNote(level, pm25) };
}

/** Score penalty for hazy air (0 for clear air). */
export function hazePenalty(haze: HazeInfo | null | undefined): number {
  if (!haze || haze.pm25 === null) {
    return 0;
  }
  if (haze.pm25 >= 120) return 2;
  if (haze.pm25 >= 60) return 1;
  if (haze.pm25 >= 35) return 0.5;
  return 0;
}
