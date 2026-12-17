import { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/lib/api";
import { clientIp, RateLimiter } from "@/lib/rate-limit";
import {
  disableDevicePushSubscription,
  getDb,
  upsertDevicePushSubscription,
} from "@/lib/db";
import { parseNumber, validateLatLon } from "@/lib/utils";
import { ALERT_EVENT_TYPES, type AlertEventType } from "@/types";

export const runtime = "nodejs";

const PUSH_LIMIT = 30;
const PUSH_WINDOW_MS = 60_000;

// FCM device tokens are long opaque strings (letters, digits, ':' and '-').
const TOKEN_PATTERN = /^[A-Za-z0-9:_-]{10,4096}$/;

const limiter = new RateLimiter();

interface DevicePushBody {
  token?: unknown;
  platform?: unknown;
  lat?: unknown;
  lon?: unknown;
  events?: unknown;
}

export async function POST(request: NextRequest) {
  const rate = limiter.check(clientIp(request), PUSH_LIMIT, PUSH_WINDOW_MS);
  if (!rate.allowed) {
    return jsonError(
      "Too many requests — please try again in a minute.",
      429,
      "RATE_LIMITED",
      { "Retry-After": String(rate.retryAfterSeconds) },
    );
  }

  let body: DevicePushBody;
  try {
    body = (await request.json()) as DevicePushBody;
  } catch {
    return jsonError("Invalid JSON body.", 400, "INVALID_BODY");
  }

  const token = typeof body.token === "string" ? body.token.trim() : "";
  if (!TOKEN_PATTERN.test(token)) {
    return jsonError(
      "A valid device push token is required.",
      400,
      "INVALID_TOKEN",
    );
  }

  const lat =
    typeof body.lat === "number" ? body.lat : parseNumber(String(body.lat));
  const lon =
    typeof body.lon === "number" ? body.lon : parseNumber(String(body.lon));
  if (lat === null || lon === null) {
    return jsonError(
      "Latitude and longitude are required.",
      400,
      "MISSING_COORDINATES",
    );
  }
  const validation = validateLatLon(lat, lon);
  if (validation) {
    return jsonError(validation, 400, "INVALID_COORDINATES");
  }

  const requested = Array.isArray(body.events) ? body.events : [];
  const events = requested.filter((event): event is AlertEventType =>
    ALERT_EVENT_TYPES.includes(event as AlertEventType),
  );
  if (events.length === 0) {
    return jsonError(
      "Select at least one event type (iss, aurora or showers).",
      400,
      "NO_EVENTS",
    );
  }

  const platform = body.platform === "ios" ? "ios" : "android";

  try {
    const id = await upsertDevicePushSubscription(await getDb(), {
      token,
      platform,
      lat,
      lon,
      events: events.join(","),
    });
    return jsonOk({ id }, { status: 201 });
  } catch (error) {
    return jsonError(
      error instanceof Error
        ? error.message
        : "Could not save the device push subscription.",
      500,
      "DEVICE_PUSH_SAVE_FAILED",
    );
  }
}

interface DeleteBody {
  token?: unknown;
}

export async function DELETE(request: NextRequest) {
  let body: DeleteBody;
  try {
    body = (await request.json()) as DeleteBody;
  } catch {
    return jsonError("Invalid JSON body.", 400, "INVALID_BODY");
  }

  const token = typeof body.token === "string" ? body.token.trim() : "";
  if (!TOKEN_PATTERN.test(token)) {
    return jsonError(
      "A valid device push token is required.",
      400,
      "INVALID_TOKEN",
    );
  }

  const found = await disableDevicePushSubscription(await getDb(), token);
  return jsonOk({ unsubscribed: true, found });
}
