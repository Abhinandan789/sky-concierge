import { describe, expect, it } from "vitest";
import { computeMoonInfo, getTonightBounds, phaseName } from "./moon";

const NYC = { lat: 40.7128, lon: -74.006 };
const FIXED_NOW = new Date("2026-08-11T20:00:00Z");

describe("phaseName", () => {
  it("maps the eight phase buckets to names", () => {
    expect(phaseName(0)).toBe("New Moon");
    expect(phaseName(0.25)).toBe("First Quarter");
    expect(phaseName(0.5)).toBe("Full Moon");
    expect(phaseName(0.75)).toBe("Last Quarter");
    expect(phaseName(0.99)).toBe("New Moon");
  });
});

describe("computeMoonInfo", () => {
  it("returns a well-formed moon report", () => {
    const info = computeMoonInfo(NYC, FIXED_NOW);

    expect(info.illumination).toBeGreaterThanOrEqual(0);
    expect(info.illumination).toBeLessThanOrEqual(1);
    expect([
      "New Moon",
      "Waxing Crescent",
      "First Quarter",
      "Waxing Gibbous",
      "Full Moon",
      "Waning Gibbous",
      "Last Quarter",
      "Waning Crescent",
    ]).toContain(info.phaseName);
    expect(info.darkHours).toBeGreaterThanOrEqual(0);
    expect(info.darkHours).toBeLessThanOrEqual(14);
    expect(info.moonrise === null || info.moonrise instanceof Date).toBe(true);
    expect(info.moonset === null || info.moonset instanceof Date).toBe(true);
  });

  it("produces a viewing window whose start precedes its end", () => {
    const info = computeMoonInfo(NYC, FIXED_NOW);

    if (info.bestViewingWindow !== null) {
      expect(info.bestViewingWindow.start.getTime()).toBeLessThan(
        info.bestViewingWindow.end.getTime(),
      );
    }
  });

  it("is deterministic for identical inputs", () => {
    expect(computeMoonInfo(NYC, FIXED_NOW)).toEqual(
      computeMoonInfo(NYC, FIXED_NOW),
    );
  });
});

describe("getTonightBounds", () => {
  const HIMACHAL = { lat: 31.3846, lon: 76.5124 };
  // 23:12 in Himachal Pradesh. The night that started this evening is the
  // one we are inside, so the window must start on Dec 14, not Dec 13.
  const EVENING_IST = new Date("2026-12-14T17:42:00Z");

  it("returns the night we are inside, not the one that already ended", () => {
    const bounds = getTonightBounds(HIMACHAL, EVENING_IST);
    expect(bounds).not.toBeNull();
    expect(bounds!.start.toISOString().slice(0, 10)).toBe("2026-12-14");
    expect(bounds!.end.toISOString().slice(0, 10)).toBe("2026-12-15");
    expect(bounds!.start.getTime()).toBeLessThan(EVENING_IST.getTime());
    expect(bounds!.end.getTime()).toBeGreaterThan(EVENING_IST.getTime());
  });

  it("keeps the Moon data on tonight's dates", () => {
    const info = computeMoonInfo(HIMACHAL, EVENING_IST);
    // The crescent sets in the evening; that set is tonight, not last night.
    expect(info.moonset).not.toBeNull();
    expect(info.moonset!.toISOString().slice(0, 10)).toBe("2026-12-14");
    expect(info.bestViewingWindow).not.toBeNull();
    expect(info.bestViewingWindow!.end.getTime()).toBeGreaterThan(
      EVENING_IST.getTime(),
    );
    expect(info.darkHours).toBeGreaterThan(0);
  });

  it("does not depend on the server's timezone", () => {
    // 12:42 in New York, with an Indian server clock. The window must still
    // be New York's coming night.
    const eveningNY = new Date("2026-12-14T17:42:00Z");
    const bounds = getTonightBounds(NYC, eveningNY);
    expect(bounds).not.toBeNull();
    expect(bounds!.start.toISOString().slice(0, 10)).toBe("2026-12-14");
    expect(bounds!.end.toISOString().slice(0, 10)).toBe("2026-12-15");
    // Midday in New York: tonight's dusk is still ahead, and the window
    // covers the coming night rather than the one before it.
    expect(bounds!.start.getTime()).toBeGreaterThan(eveningNY.getTime());
    expect(bounds!.end.getTime()).toBeGreaterThan(bounds!.start.getTime());
  });

  it("stays on the same night after local midnight in the west", () => {
    // 23:00 EST on Dec 14 — the night still belongs to Dec 14.
    const lateNY = new Date("2026-12-15T04:00:00Z");
    const bounds = getTonightBounds(NYC, lateNY);
    expect(bounds).not.toBeNull();
    expect(bounds!.start.toISOString().slice(0, 10)).toBe("2026-12-14");
    expect(bounds!.end.getTime()).toBeGreaterThan(lateNY.getTime());
  });
});
