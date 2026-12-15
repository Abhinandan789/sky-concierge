/**
 * App colours and spacing. Same palette as the website, so the two products
 * look like one product.
 */
export const palette = {
  background: "#04040c",
  backgroundRaised: "#080a14",
  card: "rgba(255, 255, 255, 0.045)",
  cardStrong: "rgba(255, 255, 255, 0.08)",
  border: "rgba(255, 255, 255, 0.09)",
  borderStrong: "rgba(255, 255, 255, 0.16)",
  text: "#eef2f8",
  textSoft: "#cbd5e1",
  muted: "#94a3b8",
  dim: "#6b7688",
  accent: "#67e8f9",
  accentSoft: "rgba(103, 232, 249, 0.12)",
  emerald: "#34d399",
  amber: "#fbbf24",
  rose: "#fb7185",
  violet: "#a5b4fc",
} as const;

export const radius = {
  card: 24,
  tile: 18,
  pill: 999,
} as const;

export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
} as const;

export const toneColor = {
  emerald: palette.emerald,
  amber: palette.amber,
  rose: palette.rose,
} as const;

/** Soft colour wash behind the verdict, keyed to its tone. */
export const toneWash = {
  emerald: "rgba(52, 211, 153, 0.18)",
  amber: "rgba(251, 191, 36, 0.16)",
  rose: "rgba(251, 113, 133, 0.16)",
} as const;
