import { describe, expect, it } from "vitest";
import type { IssPass, SkyBrief } from "@/types";
import { buildVerdict } from "./verdict";

const NOW = new Date("2026-12-14T17:42:00Z"); // 23:12 IST
const TZ = "Asia/Kolkata";
const NIGHT = {
  start: new Date("2026-12-14T13:19:00Z"),
  end: new Date("2026-12-15T00:18:00Z"),
};

function makePass(offsetMinutes: number, elevation = 45): IssPass {
  const start = new Date(NOW.getTime() + offsetMinutes * 60_000);
  return {
    start,
    max: new Date(start.getTime() + 3 * 60_000),
    end: new Date(start.getTime() + 6 * 60_000),
    maxElevationDeg: elevation,
    maxAzimuthDeg: 200,
    durationMinutes: 6,
    visible: true,
    shadowed: false,
    sunAltitudeDeg: -30,
    noradId: "25544",
  };
}

function makeBrief(overrides: Partial<SkyBrief> = {}): SkyBrief {
  return {
    location: { lat: 31.3846, lon: 76.5124 },
    generatedAt: NOW,
    issPasses: [],
    aurora: null,
    showers: [],
    moon: {
      illumination: 0.26,
      phaseName: "Waxing Crescent",
      moonrise: null,
      moonset: new Date("2026-12-14T15:30:00Z"),
      bestViewingWindow: {
        start: new Date("2026-12-14T15:30:00Z"),
        end: NIGHT.end,
      },
      moonDownAllNight: false,
      darkHours: 8.7,
    },
    clouds: { level: "CLEAR", average: 0, hours: [] },
    planets: [],
    conjunctions: [],
    errors: [],
    ...overrides,
  };
}

describe("buildVerdict", () => {
  it("scores a meteor-shower peak tonight", () => {
    const quiet = buildVerdict(makeBrief(), TZ, NIGHT);
    const peak = buildVerdict(
      makeBrief({
        showers: [
          {
            name: "Geminids",
            zhr: 150,
            peakDate: "2026-12-14",
            daysUntilPeak: 0,
            isPeakTonight: true,
            isPeakingThisWeek: true,
          },
        ],
      }),
      TZ,
      NIGHT,
    );

    expect(peak.score).toBeGreaterThan(quiet.score);
    expect(peak.sentence).toContain("Geminids peak tonight");
  });

  it("ignores a bright pass that is not tonight", () => {
    // 30 hours after "now" — the night after tomorrow, not tonight.
    const tomorrowNight = makeBrief({ issPasses: [makePass(30 * 60, 64.4)] });
    const verdict = buildVerdict(tomorrowNight, TZ, NIGHT);

    expect(verdict.sentence).toContain("no visible passes tonight");
    expect(verdict.sentence).not.toContain("64.4");
  });

  it("still names the shower on a cloudy peak night", () => {
    const verdict = buildVerdict(
      makeBrief({
        clouds: { level: "CLOUDY", average: 97, hours: [] },
        showers: [
          {
            name: "Geminids",
            zhr: 150,
            peakDate: "2026-12-14",
            daysUntilPeak: 0,
            isPeakTonight: true,
            isPeakingThisWeek: true,
          },
        ],
      }),
      TZ,
      NIGHT,
    );

    expect(verdict.sentence).toContain("Geminids peak tonight");
    expect(verdict.sentence).toContain("cloud cover expected");
    // Something is still worth watching, so the gaps note stays.
    expect(verdict.sentence).toContain("gaps may open");
  });

  it("does not promise gaps on an empty cloudy night", () => {
    const verdict = buildVerdict(
      makeBrief({ clouds: { level: "CLOUDY", average: 97, hours: [] } }),
      TZ,
      NIGHT,
    );

    expect(verdict.sentence).not.toContain("gaps may open");
  });

  it("calls a too-short cloud forecast what it is", () => {
    const verdict = buildVerdict(
      makeBrief({
        clouds: {
          level: "UNKNOWN",
          average: 97,
          hours: [],
          shortForecast: true,
        },
      }),
      TZ,
      NIGHT,
    );

    expect(verdict.sentence).toContain("cloud forecast too short");
    expect(verdict.sentence).not.toContain("cloud cover expected");
  });
});
