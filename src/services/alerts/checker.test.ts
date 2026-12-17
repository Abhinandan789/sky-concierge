import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import type { SkyDb } from "@/lib/db/types";
import {
  listEnabledDevicePushSubscriptions,
  listEnabledPushSubscriptions,
  upsertDevicePushSubscription,
  upsertPushSubscription,
  upsertSubscription,
} from "@/lib/db";
import { formatTime } from "@/lib/utils";
import { siteUrl } from "@/config/site";
import type { IssPass, SkyBrief } from "@/types";
import * as briefModule from "@/services/sky/brief";
import { fcmConfigured, sendDevicePush } from "./fcm";
import { sendPush } from "./push";
import {
  candidatesFromBrief,
  composeDigestMessage,
  isoWeekKey,
  runAlertCheck,
  runDigestCheck,
} from "./checker";

// Control push dispatch directly; the real sendPush no-ops without VAPID keys.
vi.mock("./push", () => ({
  sendPush: vi.fn(async () => undefined),
}));

// Phone push is off unless a test turns it on.
vi.mock("./fcm", () => ({
  fcmConfigured: vi.fn(() => false),
  sendDevicePush: vi.fn(async () => undefined),
}));

// One PGlite per file (its WASM compile is a ~10s one-time cost); tests get
// isolation via a full table wipe instead of a fresh instance.
let db: SkyDb;

beforeAll(async () => {
  db = await createMemoryDb();
});

beforeEach(async () => {
  await db.exec(
    `DELETE FROM email_events;
     DELETE FROM device_push_logs;
     DELETE FROM device_push_subscriptions;
     DELETE FROM push_logs;
     DELETE FROM alert_logs;
     DELETE FROM push_subscriptions;
     DELETE FROM alert_subscriptions;`,
  );
});

const NOW = new Date("2026-08-11T20:00:00Z");

function makePass(startOffsetMinutes: number): IssPass {
  const start = new Date(NOW.getTime() + startOffsetMinutes * 60_000);
  return {
    start,
    max: new Date(start.getTime() + 3 * 60_000),
    end: new Date(start.getTime() + 6 * 60_000),
    maxElevationDeg: 45,
    maxAzimuthDeg: 135,
    durationMinutes: 6,
  };
}

function makeBrief(overrides: Partial<SkyBrief> = {}): SkyBrief {
  return {
    location: { lat: 40.71, lon: -74.01 },
    generatedAt: NOW,
    issPasses: [],
    aurora: null,
    showers: [],
    moon: {
      illumination: 0.5,
      phaseName: "Full Moon",
      moonrise: null,
      moonset: null,
      bestViewingWindow: null,
      moonDownAllNight: false,
      darkHours: 0,
    },
    clouds: { level: "CLEAR", average: 10, hours: [] },
    planets: [],
    conjunctions: [],
    errors: [],
    ...overrides,
  };
}

const SUBSCRIPTION = {
  id: "sub-1",
  email: "a@b.co",
  lat: 40.71,
  lon: -74.01,
  events: "iss,aurora,showers",
};

/** A fetcher that never reaches the network — sections degrade gracefully. */
const offlineFetcher = (async () => {
  throw new Error("network unavailable");
}) as unknown as typeof fetch;

describe("candidatesFromBrief", () => {
  it("alerts when an ISS pass starts within the lead window", () => {
    const candidates = candidatesFromBrief(
      SUBSCRIPTION,
      makeBrief({ issPasses: [makePass(30)] }),
      NOW,
    );
    expect(candidates.map((c) => c.eventType)).toContain("iss");
    expect(candidates.find((c) => c.eventType === "iss")?.message.subject).toBe(
      "ISS pass in ~30 min over your location",
    );
  });

  it("ships a styled HTML body alongside the plain text", () => {
    const candidates = candidatesFromBrief(
      SUBSCRIPTION,
      makeBrief({ issPasses: [makePass(30)] }),
      NOW,
    );
    const message = candidates.find((c) => c.eventType === "iss")?.message;
    expect(message?.html).toBeDefined();
    expect(message?.html).toContain("ISS in ~30 min");
    expect(message?.html).toContain("Satellite pass");
  });

  it("uses the satellite name in the alert subject when present", () => {
    const candidates = candidatesFromBrief(
      SUBSCRIPTION,
      makeBrief({
        issPasses: [{ ...makePass(30), satelliteName: "ISS (ZARYA)" }],
      }),
      NOW,
    );
    expect(candidates.find((c) => c.eventType === "iss")?.message.subject).toBe(
      "ISS (ZARYA) pass in ~30 min over your location",
    );
  });

  it("renders alert times in the requested timezone", () => {
    const candidates = candidatesFromBrief(
      SUBSCRIPTION,
      makeBrief({ issPasses: [makePass(30)] }),
      NOW,
      "America/New_York",
    );
    const body = candidates.find((c) => c.eventType === "iss")?.message.body;
    // The pass starts 30 min after NOW (20:00Z) → 20:30Z = 16:30 in New York.
    expect(body).toContain(
      formatTime(new Date(NOW.getTime() + 30 * 60_000), "America/New_York"),
    );
  });

  it("does not alert for an ISS pass already underway", () => {
    const candidates = candidatesFromBrief(
      SUBSCRIPTION,
      makeBrief({ issPasses: [makePass(-5)] }),
      NOW,
    );
    expect(candidates.map((c) => c.eventType)).not.toContain("iss");
  });

  it("does not alert for an ISS pass more than an hour away", () => {
    const candidates = candidatesFromBrief(
      SUBSCRIPTION,
      makeBrief({ issPasses: [makePass(90)] }),
      NOW,
    );
    expect(candidates.map((c) => c.eventType)).not.toContain("iss");
  });

  it("alerts for MODERATE or stronger aurora, never LOW", () => {
    // 60°N — inside the aurora oval for a Kp 4 night.
    const northern = { ...SUBSCRIPTION, lat: 60, lon: 10 };
    const moderate = candidatesFromBrief(
      northern,
      makeBrief({
        aurora: {
          maxKpTonight: 4.2,
          level: "MODERATE",
          viewingLatitudeHint: "hint",
        },
      }),
      NOW,
    );
    expect(moderate.map((c) => c.eventType)).toContain("aurora");

    const low = candidatesFromBrief(
      northern,
      makeBrief({
        aurora: { maxKpTonight: 2, level: "LOW", viewingLatitudeHint: "hint" },
      }),
      NOW,
    );
    expect(low.map((c) => c.eventType)).not.toContain("aurora");
  });

  it("does not promise aurora to a latitude the oval never reaches", () => {
    // 40.7°N with Kp 4.2 — the oval stays far north of New York.
    const candidates = candidatesFromBrief(
      SUBSCRIPTION,
      makeBrief({
        aurora: {
          maxKpTonight: 4.2,
          level: "MODERATE",
          viewingLatitudeHint: "hint",
        },
      }),
      NOW,
    );
    expect(candidates.map((c) => c.eventType)).not.toContain("aurora");
  });

  it("skips a pass alert on a solid overcast night", () => {
    const candidates = candidatesFromBrief(
      SUBSCRIPTION,
      makeBrief({
        issPasses: [makePass(30)],
        clouds: { level: "CLOUDY", average: 95, hours: [] },
      }),
      NOW,
    );
    expect(candidates.map((c) => c.eventType)).not.toContain("iss");
  });

  it("still alerts a pass on a partly cloudy night", () => {
    const candidates = candidatesFromBrief(
      SUBSCRIPTION,
      makeBrief({
        issPasses: [makePass(30)],
        clouds: { level: "PARTLY_CLOUDY", average: 40, hours: [] },
      }),
      NOW,
    );
    expect(candidates.map((c) => c.eventType)).toContain("iss");
  });

  it("puts the cloud forecast in shower and aurora emails", () => {
    const shower = candidatesFromBrief(
      SUBSCRIPTION,
      makeBrief({
        clouds: { level: "CLOUDY", average: 95, hours: [] },
        showers: [
          {
            name: "Perseids",
            zhr: 100,
            peakDate: "2026-08-12",
            daysUntilPeak: 1,
            isPeakTonight: false,
            isPeakingThisWeek: true,
          },
        ],
      }),
      NOW,
    ).find((c) => c.eventType === "showers");
    expect(shower?.message.body).toContain("95% cloud");

    const aurora = candidatesFromBrief(
      { ...SUBSCRIPTION, lat: 60, lon: 10 },
      makeBrief({
        clouds: { level: "PARTLY_CLOUDY", average: 40, hours: [] },
        aurora: {
          maxKpTonight: 6,
          level: "HIGH",
          viewingLatitudeHint: "hint",
        },
      }),
      NOW,
    ).find((c) => c.eventType === "aurora");
    expect(aurora?.message.body).toContain("40% cloud");
  });

  it("alerts for showers peaking within three days, not later or past", () => {
    const soon = candidatesFromBrief(
      SUBSCRIPTION,
      makeBrief({
        showers: [
          {
            name: "Perseids",
            zhr: 100,
            peakDate: "2026-08-12",
            daysUntilPeak: 1,
            isPeakTonight: false,
            isPeakingThisWeek: true,
          },
        ],
      }),
      NOW,
    );
    expect(soon.map((c) => c.eventType)).toContain("showers");

    const far = candidatesFromBrief(
      SUBSCRIPTION,
      makeBrief({
        showers: [
          {
            name: "Geminids",
            zhr: 150,
            peakDate: "2026-12-14",
            daysUntilPeak: 125,
            isPeakTonight: false,
            isPeakingThisWeek: false,
          },
        ],
      }),
      NOW,
    );
    expect(far.map((c) => c.eventType)).not.toContain("showers");
  });

  it("respects the subscription's event selection", () => {
    const candidates = candidatesFromBrief(
      { ...SUBSCRIPTION, events: "aurora" },
      makeBrief({ issPasses: [makePass(30)] }),
      NOW,
    );
    expect(candidates).toHaveLength(0);
  });

  it("alerts for the subscriber's chosen satellite, using its name", () => {
    const candidates = candidatesFromBrief(
      { ...SUBSCRIPTION, satelliteIds: "48274" },
      makeBrief({
        issPasses: [{ ...makePass(30), satelliteName: "CSS (TIANHE)" }],
      }),
      NOW,
    );
    expect(candidates.find((c) => c.eventType === "iss")?.message.subject).toBe(
      "CSS (TIANHE) pass in ~30 min over your location",
    );
  });
});

describe("runAlertCheck", () => {
  it("dispatches due alerts once and dedupes on re-runs", async () => {
    await upsertSubscription(db, {
      email: "shower@example.com",
      lat: 40.71,
      lon: -74.01,
      events: "showers",
    });

    const sender = {
      send: vi.fn(async () => undefined),
    };

    // Aug 11 → Perseids peak in 1 day → shower alert is due.
    const now = new Date(2026, 7, 11, 20, 0, 0);

    const first = await runAlertCheck({
      db,
      sender,
      now,
      fetcher: offlineFetcher,
    });
    expect(first.checked).toBe(1);
    expect(first.sent).toBe(1);
    expect(sender.send).toHaveBeenCalledTimes(1);
    expect(sender.send).toHaveBeenCalledWith(
      "shower@example.com",
      expect.objectContaining({ subject: expect.stringContaining("Perseids") }),
    );

    const second = await runAlertCheck({
      db,
      sender,
      now,
      fetcher: offlineFetcher,
    });
    expect(second.sent).toBe(0);
    expect(sender.send).toHaveBeenCalledTimes(1);
  });

  it("rolls back the claim and rethrows when a send fails, then retries", async () => {
    await upsertSubscription(db, {
      email: "retry@example.com",
      lat: 40.71,
      lon: -74.01,
      events: "showers",
    });

    const failingSender = {
      send: vi.fn(async () => {
        throw new Error("smtp down");
      }),
    };
    const now = new Date(2026, 7, 11, 20, 0, 0);

    await expect(
      runAlertCheck({
        db,
        sender: failingSender,
        now,
        fetcher: offlineFetcher,
      }),
    ).rejects.toThrow("smtp down");

    // The claim was rolled back, so a healthy sender retries successfully.
    const healthySender = { send: vi.fn(async () => undefined) };
    const retry = await runAlertCheck({
      db,
      sender: healthySender,
      now,
      fetcher: offlineFetcher,
    });
    expect(retry.sent).toBe(1);
    expect(healthySender.send).toHaveBeenCalledTimes(1);
  });

  it("reports zero when nothing is due (no network needed)", async () => {
    await upsertSubscription(db, {
      email: "quiet@example.com",
      lat: 51.5,
      lon: -0.1,
      events: "aurora",
    });

    const sender = { send: vi.fn(async () => undefined) };
    const result = await runAlertCheck({
      db,
      sender,
      fetcher: offlineFetcher,
    });

    expect(result.sent).toBe(0);
    expect(sender.send).not.toHaveBeenCalled();
  });

  it("works with the console sender when no sender is provided", async () => {
    await upsertSubscription(db, {
      email: "console@example.com",
      lat: 40.71,
      lon: -74.01,
      events: "showers",
    });

    const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      const result = await runAlertCheck({
        db,
        now: new Date(2026, 7, 11, 20, 0, 0),
        fetcher: offlineFetcher,
      });
      expect(result.sent).toBe(1);
    } finally {
      consoleSpy.mockRestore();
    }
  });

  it("evaluates push-only subscriptions independently of email subscriptions", async () => {
    // No email subscriptions at all — just a browser that registered for push.
    await upsertPushSubscription(db, {
      endpoint: "https://push.example.com/standalone",
      p256dh: "key",
      auth: "auth",
      lat: 40.71,
      lon: -74.01,
      events: "showers",
    });

    const sender = { send: vi.fn(async () => undefined) };
    const result = await runAlertCheck({
      db,
      sender,
      now: new Date(2026, 7, 11, 20, 0, 0), // Perseids peak in 1 day
      fetcher: offlineFetcher,
    });

    expect(sender.send).not.toHaveBeenCalled();
    // The push-only browser was still evaluated (0 email subs + 1 push sub).
    expect(result.checked).toBe(1);
    const logs = (await db.all(
      `SELECT event_type AS "eventType" FROM push_logs`,
    )) as { eventType: string }[];
    expect(logs.map((log) => log.eventType)).toContain("showers");
  });

  it("disables a push endpoint that returns a permanent 404/410 and keeps going", async () => {
    await upsertPushSubscription(db, {
      endpoint: "https://push.example.com/stale",
      p256dh: "key",
      auth: "auth",
      lat: 40.71,
      lon: -74.01,
      events: "showers",
    });

    const sender = { send: vi.fn(async () => undefined) };
    vi.mocked(sendPush).mockRejectedValueOnce(
      Object.assign(new Error("gone"), { statusCode: 410 }),
    );

    // Must not throw: a stale endpoint must not poison the whole run.
    const result = await runAlertCheck({
      db,
      sender,
      now: new Date(2026, 7, 11, 20, 0, 0),
      fetcher: offlineFetcher,
    });
    expect(sender.send).not.toHaveBeenCalled();
    expect(result.checked).toBe(1);
    // The revoked endpoint is disabled and the claim rolled back, so the
    // next run is clean and the endpoint is never retried.
    expect(await listEnabledPushSubscriptions(db)).toHaveLength(0);
    expect(
      (
        (await db.get(`SELECT COUNT(*)::int AS n FROM push_logs`)) as {
          n: number;
        }
      ).n,
    ).toBe(0);
  });

  it("still rethrows transient push failures for a retry", async () => {
    await upsertPushSubscription(db, {
      endpoint: "https://push.example.com/flaky",
      p256dh: "key",
      auth: "auth",
      lat: 40.71,
      lon: -74.01,
      events: "showers",
    });

    vi.mocked(sendPush).mockRejectedValueOnce(new Error("service down"));
    await expect(
      runAlertCheck({
        db,
        sender: { send: vi.fn(async () => undefined) },
        now: new Date(2026, 7, 11, 20, 0, 0),
        fetcher: offlineFetcher,
      }),
    ).rejects.toThrow("service down");
    // The endpoint stays enabled for the next run's retry.
    expect(await listEnabledPushSubscriptions(db)).toHaveLength(1);
  });

  it("sends a phone push once per day for a due alert", async () => {
    await upsertDevicePushSubscription(db, {
      token: "device-token-1234567890:APA91b-example",
      platform: "android",
      lat: 40.71,
      lon: -74.01,
      events: "showers",
    });
    vi.mocked(fcmConfigured).mockReturnValue(true);
    try {
      const now = new Date(2026, 7, 11, 20, 0, 0); // Perseids peak in 1 day
      const sender = { send: vi.fn(async () => undefined) };
      const first = await runAlertCheck({
        db,
        sender,
        now,
        fetcher: offlineFetcher,
      });
      expect(first.checked).toBe(1);
      expect(first.sent).toBe(1);
      expect(sendDevicePush).toHaveBeenCalledWith(
        "device-token-1234567890:APA91b-example",
        expect.objectContaining({ data: { event: "showers" } }),
      );

      const second = await runAlertCheck({
        db,
        sender,
        now,
        fetcher: offlineFetcher,
      });
      expect(second.sent).toBe(0);
      expect(sendDevicePush).toHaveBeenCalledTimes(1);
    } finally {
      vi.mocked(fcmConfigured).mockReturnValue(false);
    }
  });

  it("disables a phone token FCM reports as unregistered", async () => {
    await upsertDevicePushSubscription(db, {
      token: "gone-token-1234567890:APA91b-example",
      platform: "android",
      lat: 40.71,
      lon: -74.01,
      events: "showers",
    });
    vi.mocked(fcmConfigured).mockReturnValue(true);
    vi.mocked(sendDevicePush).mockRejectedValueOnce(
      Object.assign(new Error("not found"), {
        statusCode: 404,
        unregistered: true,
      }),
    );
    try {
      const result = await runAlertCheck({
        db,
        sender: { send: vi.fn(async () => undefined) },
        now: new Date(2026, 7, 11, 20, 0, 0),
        fetcher: offlineFetcher,
      });
      expect(result.checked).toBe(1);
      expect(await listEnabledDevicePushSubscriptions(db)).toHaveLength(0);
    } finally {
      vi.mocked(fcmConfigured).mockReturnValue(false);
    }
  });

  it("does not double-evaluate push subs already covered by a nearby email sub", async () => {
    await upsertSubscription(db, {
      email: "nearby@example.com",
      lat: 40.71,
      lon: -74.01,
      events: "showers",
    });
    await upsertPushSubscription(db, {
      endpoint: "https://push.example.com/covered",
      p256dh: "key",
      auth: "auth",
      lat: 40.71,
      lon: -74.01,
      events: "showers",
    });

    const sender = { send: vi.fn(async () => undefined) };
    const result = await runAlertCheck({
      db,
      sender,
      now: new Date(2026, 7, 11, 20, 0, 0),
      fetcher: offlineFetcher,
    });

    // 1 email sub evaluated; the push sub was covered by it, not re-checked.
    expect(result.checked).toBe(1);
    const logs = (await db.all(
      `SELECT event_type AS "eventType" FROM push_logs`,
    )) as { eventType: string }[];
    expect(logs).toHaveLength(1);
    expect(logs[0].eventType).toBe("showers");
  });

  it("evaluates the subscriber's own satellite selection, not just the server set", async () => {
    await upsertSubscription(db, {
      email: "multi@example.com",
      lat: 40.71,
      lon: -74.01,
      events: "iss",
      satelliteIds: "48274,25544",
    });

    const spy = vi.spyOn(briefModule, "buildTonightBrief").mockResolvedValue(
      makeBrief({
        issPasses: [{ ...makePass(30), satelliteName: "CSS (TIANHE)" }],
      }),
    );
    try {
      const sender = { send: vi.fn(async () => undefined) };
      const result = await runAlertCheck({
        db,
        sender,
        now: NOW,
        fetcher: offlineFetcher,
      });
      expect(result.sent).toBe(1);
      const options = spy.mock.calls[0][1] as briefModule.BuildBriefOptions;
      expect(options.noradIds).toEqual(["48274", "25544"]);
      expect(sender.send).toHaveBeenCalledWith(
        "multi@example.com",
        expect.objectContaining({
          subject: expect.stringContaining("CSS (TIANHE)"),
        }),
      );
    } finally {
      spy.mockRestore();
    }
  });

  it("falls back to the server-configured set when no satellites are stored", async () => {
    await upsertSubscription(db, {
      email: "default@example.com",
      lat: 40.71,
      lon: -74.01,
      events: "iss",
    });

    const spy = vi
      .spyOn(briefModule, "buildTonightBrief")
      .mockResolvedValue(makeBrief({}));
    try {
      await runAlertCheck({
        db,
        sender: { send: vi.fn(async () => undefined) },
        now: NOW,
        fetcher: offlineFetcher,
      });
      const options = spy.mock.calls[0][1] as briefModule.BuildBriefOptions;
      expect(options.noradIds).toBeUndefined();
    } finally {
      spy.mockRestore();
    }
  });

  it("appends an unsubscribe link to every emailed alert", async () => {
    const { unsubscribeToken } = await upsertSubscription(db, {
      email: "unsub@example.com",
      lat: 40.71,
      lon: -74.01,
      events: "showers",
    });

    const sender = { send: vi.fn(async () => undefined) };
    await runAlertCheck({
      db,
      sender,
      now: new Date(2026, 7, 11, 20, 0, 0),
      fetcher: offlineFetcher,
    });

    const message = (
      sender.send.mock.calls[0] as unknown as [
        string,
        {
          subject: string;
          body: string;
          html?: string;
          headers?: Record<string, string>;
        },
      ]
    )[1];
    expect(message.body).toContain(`/unsubscribe?token=${unsubscribeToken}`);
    // The HTML body embeds the same unsubscribe link in its footer.
    expect(message.html).toContain(`/unsubscribe?token=${unsubscribeToken}`);
    // RFC 2369 headers give mail clients (and Gmail) one-click unsubscribe.
    expect(message.headers).toEqual({
      "List-Unsubscribe": `<${siteUrl()}/unsubscribe?token=${unsubscribeToken}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    });
  });
});

describe("isoWeekKey", () => {
  it("computes ISO week keys (incl. year-boundary weeks)", () => {
    // 2021-01-01 belongs to ISO week 53 of 2020.
    expect(isoWeekKey(new Date("2021-01-01T12:00:00Z"))).toBe("2020-W53");
    // Same week, different days → same key.
    expect(isoWeekKey(new Date("2026-08-10T00:00:00Z"))).toBe(
      isoWeekKey(new Date("2026-08-14T23:59:59Z")),
    );
    // Different weeks → different keys.
    expect(isoWeekKey(new Date("2026-08-10T12:00:00Z"))).not.toBe(
      isoWeekKey(new Date("2026-08-24T12:00:00Z")),
    );
  });
});

describe("composeDigestMessage", () => {
  it("mentions upcoming passes, showers and aurora when present", () => {
    const brief = makeBrief({
      issPasses: [{ ...makePass(60), satelliteName: "ISS (ZARYA)" }],
      aurora: { maxKpTonight: 5, level: "HIGH", viewingLatitudeHint: "hint" },
      showers: [
        {
          name: "Perseids",
          zhr: 100,
          peakDate: "2026-08-12",
          daysUntilPeak: 1,
          isPeakTonight: false,
          isPeakingThisWeek: true,
        },
      ],
    });
    const message = composeDigestMessage(brief, NOW);
    expect(message.subject).toBe("Sky Concierge — weekly sky highlights");
    expect(message.body).toContain("ISS (ZARYA)");
    expect(message.body).toContain("Perseids");
    expect(message.body).toContain("Aurora watch");
  });
});

describe("runDigestCheck", () => {
  it("sends a digest at most once per ISO week", async () => {
    await upsertSubscription(db, {
      email: "digest@example.com",
      lat: 40.71,
      lon: -74.01,
      events: "iss,aurora,showers",
    });

    const sender = { send: vi.fn(async () => undefined) };
    const now = new Date(2026, 7, 11, 20, 0, 0); // Tuesday

    const first = await runDigestCheck({
      db,
      sender,
      now,
      fetcher: offlineFetcher,
    });
    expect(first.checked).toBe(1);
    expect(first.sent).toBe(1);

    const second = await runDigestCheck({
      db,
      sender,
      now,
      fetcher: offlineFetcher,
    });
    expect(second.sent).toBe(0);
    expect(sender.send).toHaveBeenCalledTimes(1);
  });

  it("skips unverified subscriptions", async () => {
    await upsertSubscription(db, {
      email: "pending@example.com",
      lat: 40.71,
      lon: -74.01,
      events: "iss",
      verified: false,
    });

    const sender = { send: vi.fn(async () => undefined) };
    const result = await runDigestCheck({
      db,
      sender,
      fetcher: offlineFetcher,
    });
    expect(result.checked).toBe(0);
    expect(sender.send).not.toHaveBeenCalled();
  });
});
