import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * Satellite (TLE) data that survives a failed download. CelesTrak can answer
 * 403 or time out; the last good answer is kept on the phone and reused, so
 * the pass list still works. The caller can ask how old that copy is.
 */

const CACHE_KEY = "sky-concierge:tle-cache";
const TIMEOUT_MS = 12_000;
const MAX_ENTRIES = 12;

interface CachedTle {
  text: string;
  /** Epoch ms of the successful download. */
  savedAt: number;
}

type CacheMap = Record<string, CachedTle>;

let cache: CacheMap | null = null;
let loading: Promise<CacheMap> | null = null;
let stale: { savedAt: number } | null = null;

async function readCache(): Promise<CacheMap> {
  if (cache) {
    return cache;
  }
  if (!loading) {
    loading = (async () => {
      try {
        const raw = await AsyncStorage.getItem(CACHE_KEY);
        cache = raw ? (JSON.parse(raw) as CacheMap) : {};
      } catch {
        cache = {};
      }
      return cache;
    })();
  }
  return loading;
}

async function saveEntry(url: string, text: string): Promise<void> {
  const map = await readCache();
  map[url] = { text, savedAt: Date.now() };
  const keys = Object.keys(map);
  if (keys.length > MAX_ENTRIES) {
    keys
      .sort((a, b) => map[a].savedAt - map[b].savedAt)
      .slice(0, keys.length - MAX_ENTRIES)
      .forEach((key) => {
        delete map[key];
      });
  }
  try {
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(map));
  } catch {
    // A full disk must not break the brief.
  }
}

/** Call before a sky calculation, so old fallback flags do not leak in. */
export function resetStaleTle(): void {
  stale = null;
}

/**
 * The oldest saved copy used since the last reset, or null when every
 * satellite came from the network.
 */
export function staleTle(): { savedAt: number } | null {
  return stale;
}

function isCelesTrak(url: string): boolean {
  return url.includes("celestrak.org");
}

async function fetchWithTimeout(
  url: string,
  init?: RequestInit,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * A fetch that keeps CelesTrak answers on the phone. On 403, a network error
 * or a timeout it serves the saved copy and records its age. Other hosts
 * (NOAA, Open-Meteo) pass straight through.
 */
export const skyFetcher: typeof fetch = async (input, init) => {
  const url =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.toString()
        : input.url;

  if (!isCelesTrak(url)) {
    return fetch(input, init);
  }

  try {
    const response = await fetchWithTimeout(url, init);
    if (!response.ok) {
      throw new Error(`CelesTrak returned HTTP ${response.status}`);
    }
    const text = await response.text();
    void saveEntry(url, text);
    return new Response(text, {
      status: response.status,
      headers: response.headers,
    });
  } catch (problem) {
    const saved = (await readCache())[url];
    if (!saved) {
      throw problem;
    }
    // Show the oldest copy in use, not the newest — that is the real age of
    // the data on screen.
    if (!stale || saved.savedAt < stale.savedAt) {
      stale = { savedAt: saved.savedAt };
    }
    return new Response(saved.text, {
      status: 200,
      headers: { "content-type": "text/plain" },
    });
  }
};
