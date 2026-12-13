import { NextRequest } from "next/server";
import { parseSatelliteIds } from "@/config/satellites";
import { clientIp, RateLimiter } from "@/lib/rate-limit";
import { parseNumber, validateLatLon } from "@/lib/utils";
import { computeSatellitePasses } from "@/services/sky/brief";
import { isPassVisible } from "@/services/sky/iss-passes";

export const runtime = "nodejs";

const LIMIT = 20;
const WINDOW_MS = 60_000;

const limiter = new RateLimiter();

/** ICS wants UTC stamps: YYYYMMDDTHHMMSSZ. */
function icsDate(date: Date): string {
  return `${date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z")}`;
}

/** Escape a text value for an ICS property. */
function icsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** Fold long lines at 75 octets, as RFC 5545 requires. */
function fold(line: string): string {
  if (line.length <= 75) {
    return line;
  }
  const parts: string[] = [];
  let rest = line;
  while (rest.length > 75) {
    parts.push(rest.slice(0, 75));
    rest = ` ${rest.slice(75)}`;
  }
  parts.push(rest);
  return parts.join("\r\n");
}

/**
 * GET /api/sky/calendar?lat=&lon=&norad=
 * Returns the next two nights' *visible* passes as a calendar file. Every
 * event is a real, naked-eye pass: above the horizon, sunlit, dark sky.
 */
export async function GET(request: NextRequest) {
  const rate = limiter.check(clientIp(request), LIMIT, WINDOW_MS);
  if (!rate.allowed) {
    return new Response("Too many requests — try again in a minute.", {
      status: 429,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Retry-After": String(rate.retryAfterSeconds),
      },
    });
  }

  const params = request.nextUrl.searchParams;
  const lat = parseNumber(params.get("lat"));
  const lon = parseNumber(params.get("lon"));
  const validation =
    lat === null || lon === null
      ? "Query parameters 'lat' and 'lon' are required."
      : validateLatLon(lat, lon);
  if (lat === null || lon === null || validation) {
    return new Response(validation ?? "Invalid coordinates.", {
      status: 400,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  const satelliteIds = parseSatelliteIds(params.get("norad"));
  if (!satelliteIds.valid) {
    return new Response("Invalid 'norad' parameter.", {
      status: 400,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  const noradIds = satelliteIds.ids.length > 0 ? satelliteIds.ids : undefined;

  const { passes } = await computeSatellitePasses({ lat, lon }, { noradIds });
  const visible = passes.filter(isPassVisible).slice(0, 40);
  const generatedAt = new Date();

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Sky Concierge//Satellite passes//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Sky Concierge passes",
  ];

  for (const pass of visible) {
    const name = pass.satelliteName?.replace(/\s*\(.*\)/, "") ?? "Satellite";
    const title = `${name} pass — max ${pass.maxElevationDeg}°`;
    const description = [
      `Visible from ${lat.toFixed(3)}, ${lon.toFixed(3)}.`,
      `Rises in the ${Math.round(pass.riseAzimuthDeg ?? pass.maxAzimuthDeg)}° direction, peaks at ${pass.maxElevationDeg}° above the horizon for ${pass.durationMinutes} minutes.`,
      pass.magnitude !== undefined ? `Approximate peak magnitude ${pass.magnitude}.` : "",
      "Look up — no telescope needed.",
    ]
      .filter(Boolean)
      .join(" ");
    lines.push(
      "BEGIN:VEVENT",
      `UID:${pass.noradId ?? "sat"}-${pass.start.getTime()}@sky-concierge`,
      `DTSTAMP:${icsDate(generatedAt)}`,
      `DTSTART:${icsDate(pass.start)}`,
      `DTEND:${icsDate(pass.end)}`,
      fold(`SUMMARY:${icsText(title)}`),
      fold(`DESCRIPTION:${icsText(description)}`),
      fold(
        `GEO:${lat.toFixed(6)};${lon.toFixed(6)}`,
      ),
      "BEGIN:VALARM",
      "TRIGGER:-PT10M",
      "ACTION:DISPLAY",
      fold(`DESCRIPTION:${icsText(`${title} in 10 minutes — look up`)}`),
      "END:VALARM",
      "END:VEVENT",
    );
  }

  lines.push("END:VCALENDAR");

  return new Response(`${lines.join("\r\n")}\r\n`, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="sky-concierge-passes.ics"',
      "Cache-Control": "public, max-age=300",
    },
  });
}
