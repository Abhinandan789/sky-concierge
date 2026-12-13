import { describe, expect, it } from "vitest";
import {
  findSatellitePasses,
  isPassVisible,
  isSatelliteShadowed,
  satelliteApparentMagnitude,
  VISIBLE_MAX_SUN_ALTITUDE_DEG,
} from "./iss-passes";

// Real ISS (ZARYA) TLE fetched from CelesTrak. Stays syntactically valid
// indefinitely — the tests only assert structural properties, not accuracy.
const ISS_TLE = {
  line1: "1 25544U 98067A   26222.50435993  .00003786  00000+0  75820-4 0  9991",
  line2: "2 25544  51.6324  31.2750 0007420  32.4605 327.6839 15.49403146580170",
};

const NYC = { lat: 40.7128, lon: -74.006 };
const FIXED_NOW = new Date("2026-08-11T00:00:00Z");

describe("findSatellitePasses", () => {
  it("finds at least one pass within 48 hours for a mid-latitude observer", () => {
    const passes = findSatellitePasses(
      ISS_TLE.line1,
      ISS_TLE.line2,
      NYC,
      { now: FIXED_NOW },
    );
    expect(passes.length).toBeGreaterThan(0);
  });

  it("returns well-formed passes above the horizon, sorted by start", () => {
    const passes = findSatellitePasses(
      ISS_TLE.line1,
      ISS_TLE.line2,
      NYC,
      { now: FIXED_NOW },
    );

    for (const pass of passes) {
      expect(pass.maxElevationDeg).toBeGreaterThanOrEqual(10);
      expect(pass.start.getTime()).toBeLessThanOrEqual(pass.max.getTime());
      expect(pass.max.getTime()).toBeLessThanOrEqual(pass.end.getTime());
      expect(pass.durationMinutes).toBeGreaterThan(0);
    }

    for (let i = 1; i < passes.length; i += 1) {
      expect(passes[i].start.getTime()).toBeGreaterThanOrEqual(
        passes[i - 1].start.getTime(),
      );
    }
  });

  it("is deterministic for identical inputs", () => {
    const first = findSatellitePasses(ISS_TLE.line1, ISS_TLE.line2, NYC, {
      now: FIXED_NOW,
    });
    const second = findSatellitePasses(ISS_TLE.line1, ISS_TLE.line2, NYC, {
      now: FIXED_NOW,
    });
    expect(second).toEqual(first);
  });

  it("never marks a pass in a bright sky as visible", () => {
    const passes = findSatellitePasses(ISS_TLE.line1, ISS_TLE.line2, NYC, {
      now: FIXED_NOW,
    });

    // A 48-hour window must contain daylight passes; each one is unusable.
    const daylight = passes.filter(
      (pass) => (pass.sunAltitudeDeg ?? 0) > VISIBLE_MAX_SUN_ALTITUDE_DEG,
    );
    expect(daylight.length).toBeGreaterThan(0);
    for (const pass of daylight) {
      expect(pass.visible).toBe(false);
      expect(isPassVisible(pass)).toBe(false);
    }

    for (const pass of passes) {
      expect(typeof pass.visible).toBe("boolean");
      if (pass.visible) {
        expect(pass.shadowed).toBe(false);
        expect(pass.sunAltitudeDeg).toBeLessThanOrEqual(
          VISIBLE_MAX_SUN_ALTITUDE_DEG,
        );
      }
    }
  });

  it("records a rise → peak → set path for the sky chart", () => {
    const passes = findSatellitePasses(ISS_TLE.line1, ISS_TLE.line2, NYC, {
      now: FIXED_NOW,
    });
    for (const pass of passes) {
      expect(pass.pathAzEl?.length).toBeGreaterThan(1);
      expect(pass.pathAzEl!.length).toBeLessThanOrEqual(25);
      expect(pass.setAzimuthDeg).toBeGreaterThanOrEqual(0);
      expect(pass.setAzimuthDeg).toBeLessThan(360);
      // The chart starts where the pass rises and ends where it sets.
      expect(pass.pathAzEl![0].az).toBeCloseTo(pass.riseAzimuthDeg!, 1);
      expect(pass.pathAzEl![pass.pathAzEl!.length - 1].az).toBeCloseTo(
        pass.setAzimuthDeg!,
        1,
      );
    }
  });

  it("respects an extreme horizon threshold", () => {
    const passes = findSatellitePasses(
      ISS_TLE.line1,
      ISS_TLE.line2,
      NYC,
      { now: FIXED_NOW, horizonDeg: 89 },
    );
    for (const pass of passes) {
      expect(pass.maxElevationDeg).toBeGreaterThanOrEqual(89);
    }
  });
});

describe("satelliteApparentMagnitude", () => {
  it("matches the reference magnitude at 1000 km and phase 0", () => {
    // Phase 0 adds +0.44 (the Lambert integral at opposition is 2/3).
    expect(satelliteApparentMagnitude(1000, 0, -1.8)).toBeCloseTo(-1.36, 1);
  });

  it("is brighter when closer", () => {
    expect(satelliteApparentMagnitude(400, 0, -1.8)).toBeLessThan(
      satelliteApparentMagnitude(1000, 0, -1.8),
    );
  });

  it("is dimmer at larger phase angles (side-lit)", () => {
    expect(satelliteApparentMagnitude(1000, 90, -1.8)).toBeGreaterThan(
      satelliteApparentMagnitude(1000, 0, -1.8),
    );
  });

  it("keeps the ISS in the bright range on a typical good pass", () => {
    // ~420 km range, ~70° phase — a classic overhead pass.
    expect(satelliteApparentMagnitude(420, 70, -1.8)).toBeLessThan(-2);
  });
});

describe("isSatelliteShadowed", () => {
  const SUN = [1, 0, 0] as [number, number, number];
  const ORBIT_R = 6870; // ~400 km altitude

  it("is lit on the sun-facing side", () => {
    expect(isSatelliteShadowed([ORBIT_R, 0, 0], SUN)).toBe(false);
  });

  it("is dark on the far side of Earth", () => {
    expect(isSatelliteShadowed([-ORBIT_R, 0, 0], SUN)).toBe(true);
  });

  it("is lit just past the terminator (before the umbra edge)", () => {
    // dot ≈ −0.8 → still outside the umbra boundary (−0.927).
    const y = Math.sqrt(1 - 0.8 * 0.8) * ORBIT_R;
    expect(isSatelliteShadowed([-0.8 * ORBIT_R, y, 0], SUN)).toBe(false);
  });

  it("is dark once the Earth fully blocks the sun", () => {
    // dot ≈ −0.95 → past the umbra boundary (−0.927).
    const y = Math.sqrt(1 - 0.95 * 0.95) * ORBIT_R;
    expect(isSatelliteShadowed([-0.95 * ORBIT_R, y, 0], SUN)).toBe(true);
  });
});
