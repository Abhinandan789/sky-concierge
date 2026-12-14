"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Re-render the current route on a timer, so pass times, Moon data and the
 * cloud forecast do not slowly go stale in an open tab. Only fires while the
 * tab is visible — no point recomputing a night nobody is looking at.
 */
const REFRESH_INTERVAL_MS = 10 * 60_000;

export function AutoRefresh() {
  const router = useRouter();

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") {
        router.refresh();
      }
    }, REFRESH_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [router]);

  return null;
}
