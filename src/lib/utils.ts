import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

// The pure helpers live in the shared sky engine so the Android app can use
// them too. This file keeps the web-only class-name helper and re-exports the
// rest under the old path, so existing imports do not change.
export * from "@sky/core/format";
export type { LatLon } from "@sky/core/types";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
