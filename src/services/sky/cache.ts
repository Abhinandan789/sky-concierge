import { TtlCache } from "@/lib/ttl-cache";
import { fetchKpForecast, type KpForecastRow } from "./aurora";
import { fetchCloudForecast, type CloudForecastHour } from "./clouds";
import { fetchHazeForecast, type HazeForecastHour } from "./haze";
import { fetchTleSet, type TleSet } from "./tle";

/**
 * Cached wrappers around the upstream fetchers. TLEs are valid for hours and
 * the Kp forecast updates slowly, so a short TTL cache removes the bulk of
 * redundant CelesTrak / NOAA traffic without serving stale data. The raw
 * fetcher stays injectable so tests can mock the network.
 */

const TLE_TTL_MS = 4 * 3600 * 1000; // 4h
const KP_TTL_MS = 15 * 60 * 1000; // 15min
const CLOUD_TTL_MS = 30 * 60 * 1000; // 30min
const HAZE_TTL_MS = 30 * 60 * 1000; // 30min

const tleCache = new TtlCache<string, TleSet>();
const kpCache = new TtlCache<string, KpForecastRow[]>();
const cloudCache = new TtlCache<string, CloudForecastHour[]>();
const hazeCache = new TtlCache<string, HazeForecastHour[]>();

export function clearUpstreamCache(): void {
  tleCache.clear();
  kpCache.clear();
  cloudCache.clear();
  hazeCache.clear();
}

export async function getCachedTleSet(
  noradId: string,
  fetcher: typeof fetch = fetch,
): Promise<TleSet> {
  const cached = tleCache.get(noradId);
  if (cached) {
    return cached;
  }
  const fresh = await fetchTleSet(noradId, fetcher);
  tleCache.set(noradId, fresh, TLE_TTL_MS);
  return fresh;
}

export async function getCachedKpForecast(
  fetcher: typeof fetch = fetch,
): Promise<KpForecastRow[]> {
  const cached = kpCache.get("kp-forecast");
  if (cached) {
    return cached;
  }
  const fresh = await fetchKpForecast(fetcher);
  kpCache.set("kp-forecast", fresh, KP_TTL_MS);
  return fresh;
}

export async function getCachedCloudForecast(
  lat: number,
  lon: number,
  fetcher: typeof fetch = fetch,
): Promise<CloudForecastHour[]> {
  const key = `${lat.toFixed(4)},${lon.toFixed(4)}`;
  const cached = cloudCache.get(key);
  if (cached) {
    return cached;
  }
  const fresh = await fetchCloudForecast(lat, lon, fetcher);
  cloudCache.set(key, fresh, CLOUD_TTL_MS);
  return fresh;
}

export async function getCachedHazeForecast(
  lat: number,
  lon: number,
  fetcher: typeof fetch = fetch,
): Promise<HazeForecastHour[]> {
  const key = `${lat.toFixed(4)},${lon.toFixed(4)}`;
  const cached = hazeCache.get(key);
  if (cached) {
    return cached;
  }
  const fresh = await fetchHazeForecast(lat, lon, fetcher);
  hazeCache.set(key, fresh, HAZE_TTL_MS);
  return fresh;
}
