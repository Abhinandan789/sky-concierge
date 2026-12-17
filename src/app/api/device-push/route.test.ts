import { beforeEach, describe, expect, it, vi } from "vitest";

// In-memory DB for every route test — read lazily by getDb().
vi.stubEnv("DATABASE_URL", ":memory:");

import { NextRequest } from "next/server";
import { getDb, listEnabledDevicePushSubscriptions } from "@/lib/db";
import { DELETE as devicePushDelete, POST as devicePushPost } from "./route";

const TOKEN = "device-token-1234567890:APA91b-example";

function request(method: string, body: unknown, ip = "203.0.113.9") {
  return new NextRequest("http://localhost/api/device-push", {
    method,
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": ip,
    },
    body: JSON.stringify(body),
  });
}

async function resetDb() {
  const db = await getDb();
  await db.exec(
    `DELETE FROM device_push_logs;
     DELETE FROM device_push_subscriptions;`,
  );
}

describe("/api/device-push", () => {
  beforeEach(async () => {
    await resetDb();
    vi.stubEnv("DATABASE_URL", ":memory:");
  });

  it("saves a phone token with its place and events", async () => {
    const response = await devicePushPost(
      request("POST", {
        token: TOKEN,
        platform: "android",
        lat: 40.7128,
        lon: -74.006,
        events: ["iss", "aurora"],
      }),
    );
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(body.success).toBe(true);
    expect(body.data.id).toBeTruthy();

    const rows = await listEnabledDevicePushSubscriptions(await getDb());
    expect(rows).toHaveLength(1);
    expect(rows[0].token).toBe(TOKEN);
    expect(rows[0].events).toBe("iss,aurora");
  });

  it("updates the same row when the phone sends its token again", async () => {
    await devicePushPost(
      request("POST", {
        token: TOKEN,
        lat: 40.71,
        lon: -74.01,
        events: ["iss"],
      }),
    );
    await devicePushPost(
      request("POST", {
        token: TOKEN,
        lat: 51.5,
        lon: -0.12,
        events: ["showers"],
      }),
    );
    const rows = await listEnabledDevicePushSubscriptions(await getDb());
    expect(rows).toHaveLength(1);
    expect(rows[0].lat).toBe(51.5);
    expect(rows[0].events).toBe("showers");
  });

  it("rejects a bad token, place or empty event list", async () => {
    const badToken = await devicePushPost(
      request("POST", {
        token: "short",
        lat: 40.71,
        lon: -74.01,
        events: ["iss"],
      }),
    );
    expect(badToken.status).toBe(400);

    const badPlace = await devicePushPost(
      request("POST", {
        token: TOKEN,
        lat: 999,
        lon: -74.01,
        events: ["iss"],
      }),
    );
    expect(badPlace.status).toBe(400);

    const noEvents = await devicePushPost(
      request("POST", {
        token: TOKEN,
        lat: 40.71,
        lon: -74.01,
        events: [],
      }),
    );
    expect(noEvents.status).toBe(400);
  });

  it("turns alerts off for a token with DELETE", async () => {
    await devicePushPost(
      request("POST", {
        token: TOKEN,
        lat: 40.71,
        lon: -74.01,
        events: ["iss"],
      }),
    );
    const response = await devicePushDelete(
      request("DELETE", { token: TOKEN }),
    );
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.data.unsubscribed).toBe(true);
    expect(body.data.found).toBe(true);
    expect(
      await listEnabledDevicePushSubscriptions(await getDb()),
    ).toHaveLength(0);
  });
});
