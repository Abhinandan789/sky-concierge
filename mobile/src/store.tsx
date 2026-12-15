import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from "react";

import { DEFAULT_BORTLE } from "@sky/core/sky-quality";

import {
  DEFAULT_LOCATION,
  loadPlace,
  savePlace,
  type Place,
} from "./location";
import { TRACKED_NORAD_IDS } from "./tonight";

const SETTINGS_KEY = "sky-concierge:settings";

interface StoredSettings {
  bortle: number;
  noradIds: string[];
}

interface SkyState {
  ready: boolean;
  place: Place;
  bortle: number;
  noradIds: string[];
  setPlace: (place: Place) => void;
  setBortle: (bortle: number) => void;
  setNoradIds: (ids: string[]) => void;
}

const SkyContext = createContext<SkyState | null>(null);

/**
 * One source of truth for the place, the sky class and the tracked
 * satellites — shared by every tab so they never disagree.
 */
export function SkyProvider({ children }: PropsWithChildren) {
  const [ready, setReady] = useState(false);
  const [place, setPlaceState] = useState<Place>(DEFAULT_LOCATION);
  const [bortle, setBortleState] = useState(DEFAULT_BORTLE);
  const [noradIds, setNoradState] = useState<string[]>(TRACKED_NORAD_IDS);

  useEffect(() => {
    let active = true;
    void (async () => {
      const [savedPlace, savedSettings] = await Promise.all([
        loadPlace(),
        readSettings(),
      ]);
      if (!active) {
        return;
      }
      setPlaceState(savedPlace);
      if (savedSettings) {
        setBortleState(savedSettings.bortle);
        setNoradState(savedSettings.noradIds);
      }
      setReady(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  const value = useMemo<SkyState>(
    () => ({
      ready,
      place,
      bortle,
      noradIds,
      setPlace: (next) => {
        setPlaceState(next);
        void savePlace(next);
      },
      setBortle: (next) => {
        setBortleState(next);
        void persistSettings({ bortle: next, noradIds });
      },
      setNoradIds: (next) => {
        setNoradState(next);
        void persistSettings({ bortle, noradIds: next });
      },
    }),
    [ready, place, bortle, noradIds],
  );

  return <SkyContext.Provider value={value}>{children}</SkyContext.Provider>;
}

export function useSky(): SkyState {
  const state = useContext(SkyContext);
  if (!state) {
    throw new Error("useSky must be used inside SkyProvider");
  }
  return state;
}

async function readSettings(): Promise<StoredSettings | null> {
  try {
    const raw = await AsyncStorage.getItem(SETTINGS_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<StoredSettings>;
    const ids = Array.isArray(parsed.noradIds)
      ? parsed.noradIds.filter((id): id is string => typeof id === "string")
      : TRACKED_NORAD_IDS;
    return {
      bortle: typeof parsed.bortle === "number" ? parsed.bortle : DEFAULT_BORTLE,
      noradIds: ids.length > 0 ? ids : TRACKED_NORAD_IDS,
    };
  } catch {
    return null;
  }
}

async function persistSettings(settings: StoredSettings): Promise<void> {
  try {
    await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Settings are a convenience; never block the sky on them.
  }
}
