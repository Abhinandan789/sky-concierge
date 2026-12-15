import type { LatLon } from "@/types";

export const APP_NAME = "Sky Concierge";

export const APP_TAGLINE = "Your night sky, curated.";

export const APP_DESCRIPTION =
  "ISS passes, aurora alerts and meteor showers — predicted for your exact location and delivered before you miss them.";

/**
 * Public base URL used to build verification / unsubscribe links. Defaults to
 * localhost so the app works with zero config; set SITE_URL in production.
 */
export function siteUrl(): string {
  return process.env.SITE_URL ?? "http://localhost:3000";
}

/** Shown when the visitor hasn't shared a location yet. */
export const DEFAULT_LOCATION: LatLon = { lat: 40.7128, lon: -74.006 };

/** Human name for the default coordinates, shown before a visitor sets a place. */
export const DEFAULT_LOCATION_NAME = "New York";

/**
 * Where the numbers come from. Only list data this app really uses: two
 * upstream feeds and two local math libraries. Do not add a source we do not
 * fetch from.
 */
export const DATA_SOURCES = [
  { name: "CelesTrak", href: "https://celestrak.org", note: "Satellite TLEs" },
  {
    name: "NOAA SWPC",
    href: "https://www.swpc.noaa.gov",
    note: "Aurora / Kp forecast",
  },
  {
    name: "Open-Meteo",
    href: "https://open-meteo.com",
    note: "Cloud cover, haze / air quality",
  },
  {
    name: "SunCalc",
    href: "https://github.com/mourner/suncalc",
    note: "Moon and Sun math, local",
  },
  {
    name: "astronomy-engine",
    href: "https://github.com/cosinekitty/astronomy",
    note: "Planet positions, local",
  },
];
