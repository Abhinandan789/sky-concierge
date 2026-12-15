import type { SkyQuality } from "./types";

/**
 * Sky brightness the visitor observes from. A real Bortle class needs a
 * light-pollution map; instead we offer four honest, self-identified classes.
 * Each one carries the naked-eye limiting magnitude it implies, which is what
 * actually decides whether a faint pass or meteor is visible.
 */
export const SKY_QUALITY_PRESETS: SkyQuality[] = [
  {
    bortle: 8,
    label: "City",
    limitMag: 4.5,
    hint: "Bright orange sky — only the Moon, planets and the brightest passes show.",
  },
  {
    bortle: 6,
    label: "Suburb",
    limitMag: 5.5,
    hint: "Light dome near the horizon; the Milky Way is hard to see.",
  },
  {
    bortle: 4,
    label: "Rural",
    limitMag: 6.5,
    hint: "The Milky Way is clear; faint stars are easy.",
  },
  {
    bortle: 2,
    label: "Dark site",
    limitMag: 7.0,
    hint: "True dark sky — the Milky Way casts a shadow.",
  },
];

/** Middle-of-the-road default: most visitors live in or near a town. */
export const DEFAULT_BORTLE = 6;

/** Parse a `?bortle=` value. Invalid input falls back to the default. */
export function parseBortle(raw: unknown): number {
  if (typeof raw !== "string" || raw.trim() === "") {
    return DEFAULT_BORTLE;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > 9) {
    return DEFAULT_BORTLE;
  }
  return value;
}

/**
 * Resolve a Bortle class to its display info. A class that is not one of the
 * presets (e.g. Bortle 7 from a hand-written URL) is mapped to the nearest
 * preset, so the UI always has a label and a limiting magnitude.
 */
export function skyQualityInfo(bortle: number): SkyQuality {
  if (!Number.isFinite(bortle)) {
    return SKY_QUALITY_PRESETS[1];
  }
  let closest = SKY_QUALITY_PRESETS[0];
  for (const preset of SKY_QUALITY_PRESETS) {
    if (Math.abs(preset.bortle - bortle) < Math.abs(closest.bortle - bortle)) {
      closest = preset;
    }
  }
  return { ...closest, bortle };
}

/** Score penalty for a light-polluted sky (0 for a rural or darker site). */
export function lightPollutionPenalty(bortle: number): number {
  if (bortle >= 8) return 2;
  if (bortle >= 7) return 1.5;
  if (bortle >= 6) return 1;
  if (bortle >= 5) return 0.5;
  return 0;
}
