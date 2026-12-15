import type { Metadata } from "next";
import { Suspense } from "react";
import { PushNotifications } from "@/components/push-notifications";
import { RedNightToggle } from "@/components/red-night-toggle";
import { SkyViewSection } from "@/components/sky-view-section";
import { SkyBriefSection } from "@/components/sky-brief-view";
import { SubscribeSection } from "@/components/subscribe-form";
import { parseSatelliteIds } from "@/config/satellites";
import { parseBortle } from "@/config/sky-quality";
import {
  APP_DESCRIPTION,
  DATA_SOURCES,
  DEFAULT_LOCATION,
  siteUrl,
} from "@/config/site";
import { parseNumber, formatCoordinates, validateLatLon } from "@/lib/utils";

/**
 * Personalized Open Graph image: when the shared URL carries ?lat=&lon=&sat=,
 * the preview shows that exact location's verdict card (the same renderer as
 * /api/share-card). Next's file-based opengraph-image covers the plain URL;
 * this makes shared location links preview the right night too.
 */
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{
    lat?: string;
    lon?: string;
    sat?: string;
    bortle?: string;
  }>;
}): Promise<Metadata> {
  const params = await searchParams;
  const requestedLat = parseNumber(params.lat);
  const requestedLon = parseNumber(params.lon);
  const hasLocation =
    requestedLat !== null &&
    requestedLon !== null &&
    validateLatLon(requestedLat, requestedLon) === null;
  if (!hasLocation) {
    return {
      title: "Tonight's Sky",
      description: APP_DESCRIPTION,
      alternates: { canonical: "/" },
    };
  }

  const image = `${siteUrl()}/api/share-card?lat=${encodeURIComponent(
    params.lat!,
  )}&lon=${encodeURIComponent(params.lon!)}${params.sat ? `&sat=${encodeURIComponent(params.sat)}` : ""}${params.bortle ? `&bortle=${encodeURIComponent(params.bortle)}` : ""}`;

  return {
    title: `Tonight's sky at ${formatCoordinates(requestedLat, requestedLon)}`,
    description: APP_DESCRIPTION,
    // The query string is the page state, not a separate page — the plain
    // path is the canonical URL.
    alternates: { canonical: "/" },
    openGraph: {
      images: [
        {
          url: image,
          width: 1200,
          height: 630,
          alt: "Tonight's sky verdict for your location",
        },
      ],
    },
    twitter: { images: [image] },
  };
}

function FirstScreenSkeleton() {
  return (
    <div className="mx-auto max-w-3xl px-4 pt-10 pb-16">
      <div className="glass h-52 animate-pulse rounded-2xl" />
    </div>
  );
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{
    lat?: string;
    lon?: string;
    sat?: string;
    bortle?: string;
    view?: string;
    focus?: string;
  }>;
}) {
  const params = await searchParams;
  const requestedLat = parseNumber(params.lat);
  const requestedLon = parseNumber(params.lon);
  const hasLocation =
    requestedLat !== null &&
    requestedLon !== null &&
    validateLatLon(requestedLat, requestedLon) === null;
  const location = hasLocation
    ? { lat: requestedLat, lon: requestedLon }
    : DEFAULT_LOCATION;

  // Optional ?sat=25544,48274 — invalid input falls back to the default set.
  const satelliteIds = parseSatelliteIds(params.sat);
  const selectedSatelliteIds =
    satelliteIds.valid && satelliteIds.ids.length > 0 ? satelliteIds.ids : [];
  const noradIds =
    selectedSatelliteIds.length > 0 ? selectedSatelliteIds : undefined;

  // ?bortle=8 — the visitor's own sky brightness. Invalid values fall back to
  // the suburban default, so a hand-edited URL can never break the brief.
  const bortle = parseBortle(params.bortle);

  // Optional ?view=globe and ?focus=<norad> — restored into the tracker so a
  // page refresh (or a shared link) lands on the same view and satellite.
  const initialView = params.view === "globe" ? "globe" : "radar";
  const initialFocus =
    params.focus && /^\d+$/.test(params.focus) ? params.focus : null;

  return (
    <main className="relative">
      {/* The first screen is the place and tonight's verdict; the brief,
          passes, tracker and alert form follow in that order. */}
      <Suspense fallback={<FirstScreenSkeleton />}>
        <SkyBriefSection
          location={location}
          noradIds={noradIds}
          selectedIds={selectedSatelliteIds}
          hasLocation={hasLocation}
          bortle={bortle}
        >
          {/* Live tracker — after the brief, next to its pass list. */}
          <div id="tracker" className="scroll-mt-8">
            <h2 className="mb-6 text-center text-2xl font-bold text-slate-100">
              See what&apos;s overhead right now
            </h2>
            <SkyViewSection
              location={location}
              selectedIds={selectedSatelliteIds}
              initialView={initialView}
              initialFocus={initialFocus}
            />
          </div>

          {/* Alerts — the one action the page asks for, at the end. */}
          <section
            id="alerts"
            className="mx-auto max-w-3xl scroll-mt-8 pt-12 pb-16"
          >
            <h2 className="mb-6 text-center text-2xl font-bold text-slate-100">
              Let the sky come to you
            </h2>
            <SubscribeSection
              location={location}
              initialSatelliteIds={selectedSatelliteIds}
            />
            <PushNotifications location={location} />
          </section>
        </SkyBriefSection>
      </Suspense>

      {/* ── Red-light night mode toggle (keeps dark adaptation) ── */}
      <RedNightToggle />

      {/* ── Footer ───────────────────────────────────────────── */}
      <footer className="border-t border-white/5 py-10">
        <div className="mx-auto flex max-w-5xl flex-col items-center gap-4 px-4 text-center">
          <p className="text-xs text-slate-500">
            Data:{" "}
            {DATA_SOURCES.map((source, index) => (
              <span key={source.name}>
                <a
                  href={source.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-slate-400 underline-offset-2 hover:text-cyan-300 hover:underline"
                >
                  {source.name}
                </a>
                {source.note ? ` (${source.note})` : ""}
                {index < DATA_SOURCES.length - 1 ? " · " : ""}
              </span>
            ))}
          </p>
          <p className="text-xs text-slate-600">
            Sky Concierge — built for stargazers, one location at a time.
          </p>
        </div>
      </footer>
    </main>
  );
}
