import {
  Bell,
  MapPin,
  MoonStar,
  Orbit,
  Satellite,
  Sparkles,
  TriangleAlert,
  Zap,
} from "lucide-react";
import {
  formatCoordinates,
  formatDuration,
  formatTime,
  timeZoneFor,
} from "@/lib/utils";
import { DEFAULT_BORTLE, skyQualityInfo } from "@/config/sky-quality";
import { DEFAULT_LOCATION, DEFAULT_LOCATION_NAME } from "@/config/site";
import { buildTonightBrief, resolveNoradIds } from "@/services/sky/brief";
import { buildVerdict } from "@/services/sky/verdict";
import { getTonightBounds } from "@/services/sky/moon";
import type { LatLon } from "@/types";
import { AutoRefresh } from "./auto-refresh";
import { HowToReadModal } from "./how-to-read-modal";
import { LocateButton } from "./locate-button";
import { LocationInput } from "./location-input";
import { NextPassBanner } from "./next-pass-banner";
import { NightTimeline } from "./night-timeline";
import { SatellitePassesPanel } from "./satellite-passes-panel";
import { SatellitePicker } from "./satellite-picker";
import { ShareTonightButton } from "./share-tonight-button";
import { SkyQualityPicker } from "./sky-quality-picker";

const VERDICT_TONE_STYLES = {
  emerald: "border-emerald-400/25 bg-emerald-400/10",
  amber: "border-amber-400/25 bg-amber-400/10",
  rose: "border-rose-400/25 bg-rose-400/10",
} as const;

const VERDICT_SCORE_STYLES = {
  emerald: "text-emerald-300",
  amber: "text-amber-300",
  rose: "text-rose-300",
} as const;

const AURORA_BADGES: Record<string, { label: string; className: string }> = {
  LOW: {
    label: "Low",
    className: "border-slate-600/50 bg-slate-500/10 text-slate-400",
  },
  MODERATE: {
    label: "Moderate",
    className: "border-cyan-400/40 bg-cyan-400/10 text-cyan-300",
  },
  HIGH: {
    label: "High",
    className: "border-amber-400/40 bg-amber-400/10 text-amber-300",
  },
  STORM: {
    label: "Storm",
    className: "aurora-glow border-rose-400/40 bg-rose-400/10 text-rose-300",
  },
};

function CardShell({
  icon,
  title,
  accent,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  accent: string;
  children: React.ReactNode;
}) {
  return (
    <div className="glass glass-hover flex flex-col rounded-2xl p-5">
      <div className="mb-4 flex items-center gap-2.5">
        <span
          className={`flex size-9 items-center justify-center rounded-lg border border-white/10 bg-white/5 ${accent}`}
        >
          {icon}
        </span>
        <h3 className="text-sm font-semibold tracking-wide text-slate-200 uppercase">
          {title}
        </h3>
      </div>
      <div className="flex-1">{children}</div>
    </div>
  );
}

export async function SkyBriefSection({
  location,
  noradIds,
  selectedIds,
  hasLocation,
  bortle,
  children,
}: {
  location: LatLon;
  /** NORAD ids to track; defaults to the server-configured set. */
  noradIds?: string[];
  /** The ids the visitor picked, for the tracker rows. */
  selectedIds: string[];
  /** True when the URL carries a real location (drives picker navigation). */
  hasLocation: boolean;
  /** Bortle class of the visitor's sky (1 = darkest, 9 = city centre). */
  bortle: number;
  /** Lower page content (live tracker + alerts), rendered after the brief. */
  children?: React.ReactNode;
}) {
  const brief = await buildTonightBrief(location, { noradIds, bortle });
  const moon = brief.moon;
  const bounds = getTonightBounds(location, brief.generatedAt);
  const trackedIds = resolveNoradIds(noradIds);
  const quality = brief.skyQuality ?? skyQualityInfo(DEFAULT_BORTLE);
  // All times are rendered in the *location's* timezone, not the server's —
  // a stargazer in Tokyo sees Tokyo time for when to look up.
  const tz = timeZoneFor(location.lat, location.lon);

  const verdict = buildVerdict(brief, tz, bounds);
  const windowOver =
    moon.bestViewingWindow !== null &&
    moon.bestViewingWindow.end.getTime() < brief.generatedAt.getTime();

  // No place-name lookup yet: the default city has a name, any other spot
  // is labelled as the visitor's own and shows its coordinates.
  const atDefault =
    Math.abs(location.lat - DEFAULT_LOCATION.lat) < 0.01 &&
    Math.abs(location.lon - DEFAULT_LOCATION.lon) < 0.01;
  const placeName = atDefault ? DEFAULT_LOCATION_NAME : "Your location";

  return (
    <div>
      {/* Keep the brief current: refresh the server data every 10 minutes
          while the tab is visible. */}
      <AutoRefresh />
      {/* Live countdown to the next pass — appears only when imminent. */}
      <NextPassBanner passes={brief.issPasses} />

      {/* ── First screen: where you are, then the answer ───────── */}
      <section
        id="tonight"
        className="mx-auto max-w-3xl scroll-mt-8 px-4 pt-10 pb-16 text-center"
      >
        <span className="glass inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-medium tracking-wide text-cyan-200 uppercase">
          <MoonStar className="size-3.5" />
          Sky Concierge
        </span>

        <div className="mt-5 flex flex-col items-center gap-3">
          <p className="inline-flex items-center gap-1.5 text-lg font-bold text-slate-100">
            <MapPin className="size-4 text-cyan-300" />
            {placeName}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <LocateButton className="px-4 py-2 text-xs" />
            <LocationInput
              defaultLat={location.lat}
              defaultLon={location.lon}
            />
          </div>
        </div>

        {/* Tonight's verdict — the one-line answer before any detail. */}
        <div
          className={`mt-8 flex items-center gap-4 rounded-2xl border p-4 text-left ${VERDICT_TONE_STYLES[verdict.tone]}`}
        >
          <div className="flex shrink-0 flex-col items-center leading-none">
            <span
              className={`mono text-3xl font-bold ${VERDICT_SCORE_STYLES[verdict.tone]}`}
            >
              {verdict.score}
            </span>
            <span className="mt-1 text-[9px] tracking-wider text-slate-400 uppercase">
              /10 night
            </span>
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-semibold text-slate-100">
              {verdict.headline}
            </h1>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-400">
              {verdict.sentence}
            </p>
            <p className="mt-1.5 text-[10px] text-slate-500">
              10 = clear, dark and something to see · 1 = nothing worth going
              outside for.
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <a
            href="#alerts"
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-500 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-500/20 transition hover:brightness-110"
          >
            <Bell className="size-4" />
            Get tonight&apos;s alert
          </a>
          <a
            href="#details"
            className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-6 py-3 text-sm font-semibold text-slate-200 transition hover:border-white/30 hover:bg-white/10"
          >
            <Satellite className="size-4" />
            See the full brief
          </a>
        </div>
      </section>

      {/* ── Details: after the answer ─────────────────────────── */}
      <section
        id="details"
        className="mx-auto max-w-5xl scroll-mt-8 px-4 pb-16"
      >
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-slate-100">
              Tonight&apos;s Brief
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Everything worth looking at, computed from live orbital and space
              weather data.
            </p>
          </div>
          {/* Two small tags, not clutter — the share card reuses the brief's
              own verdict, and full explanations live behind a modal. */}
          <div className="flex flex-wrap items-center gap-2">
            <ShareTonightButton />
            <HowToReadModal />
          </div>
        </div>

        <div className="space-y-4">
          <NightTimeline
            location={location}
            now={brief.generatedAt}
            moon={moon}
            passes={brief.issPasses}
            showers={brief.showers}
            clouds={brief.clouds}
          />

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {/* Meteor showers */}
            <CardShell
              icon={<MoonStar className="size-4.5" />}
              title="Meteor Showers"
              accent="text-fuchsia-300"
            >
              {brief.showers.length === 0 ? (
                <p className="text-sm leading-relaxed text-slate-400">
                  No major shower activity within the next three weeks.
                </p>
              ) : (
                <ul className="space-y-3">
                  {brief.showers.slice(0, 4).map((shower) => (
                    <li
                      key={shower.name}
                      className="flex items-center gap-2 border-b border-white/5 pb-3 last:border-0 last:pb-0"
                    >
                      <span className="text-sm font-medium text-slate-200">
                        {shower.name}
                      </span>
                      <span className="ml-auto shrink-0 text-right">
                        <span
                          className={`text-xs font-medium ${
                            shower.isPeakTonight
                              ? "text-fuchsia-300"
                              : shower.daysUntilPeak > 0
                                ? "text-slate-400"
                                : "text-slate-500"
                          }`}
                        >
                          {shower.isPeakTonight
                            ? "Peaks tonight ✨"
                            : shower.daysUntilPeak > 0
                              ? `in ${shower.daysUntilPeak} day${shower.daysUntilPeak === 1 ? "" : "s"}`
                              : `passed ${Math.abs(shower.daysUntilPeak)}d ago`}
                        </span>
                        <span className="mono block text-[10px] text-slate-500">
                          ~{shower.zhr}/hr
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-4 text-xs leading-relaxed text-slate-500">
                Rates are zenithal — real counts depend on moonlight and sky
                quality. Best after midnight.
              </p>
            </CardShell>

            {/* Sky darkness — the site's own light pollution, plus tonight's
                haze. A city sky hides more than the Moon ever will. */}
            <CardShell
              icon={<Sparkles className="size-4.5" />}
              title="Sky Darkness"
              accent="text-indigo-300"
            >
              <div className="space-y-3">
                <SkyQualityPicker value={quality.bortle} />
                <p className="text-sm text-slate-300">
                  Bortle {quality.bortle} · naked-eye limit ≈{" "}
                  <span className="mono text-indigo-200">
                    {quality.limitMag}
                  </span>{" "}
                  mag
                </p>
                <p className="text-xs leading-relaxed text-slate-500">
                  {quality.hint}
                </p>
                {brief.haze ? (
                  <p className="border-t border-white/5 pt-3 text-xs leading-relaxed text-slate-400">
                    {brief.haze.note}
                    {brief.haze.aqi !== null
                      ? ` Air quality index ${brief.haze.aqi}.`
                      : ""}
                  </p>
                ) : (
                  <p className="border-t border-white/5 pt-3 text-xs leading-relaxed text-slate-500">
                    No air-quality forecast for tonight.
                  </p>
                )}
              </div>
            </CardShell>

            {/* Aurora — kept last: low-value on most nights, so it stops
                crowding the first screen. */}
            <CardShell
              icon={<Zap className="size-4.5" />}
              title="Aurora"
              accent="text-amber-300"
            >
              {brief.aurora === null ? (
                <p className="text-sm leading-relaxed text-slate-400">
                  No aurora forecast available for tonight.
                </p>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-slate-300">
                      Peak Kp tonight
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${AURORA_BADGES[brief.aurora.level].className}`}
                    >
                      {AURORA_BADGES[brief.aurora.level].label}
                    </span>
                  </div>

                  {/* Kp meter 0-9 */}
                  <div>
                    <div className="relative h-2 overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-amber-400 to-rose-500"
                        style={{
                          width: `${Math.min(100, (brief.aurora.maxKpTonight / 9) * 100)}%`,
                        }}
                      />
                    </div>
                    <div className="mono mt-1.5 flex justify-between text-[10px] text-slate-500">
                      <span>0</span>
                      <span className="text-amber-300/80">
                        Kp {brief.aurora.maxKpTonight.toFixed(1)}
                      </span>
                      <span>9</span>
                    </div>
                  </div>

                  <p className="text-sm leading-relaxed text-slate-400">
                    {brief.aurora.viewingLatitudeHint}. Head to a dark spot with
                    a clear northern view after midnight.
                  </p>
                  <p className="text-[11px] leading-relaxed text-slate-500">
                    Kp measures geomagnetic activity; 4+ means aurora may be
                    visible at lower latitudes.
                  </p>
                </div>
              )}
            </CardShell>
          </div>

          {/* Planets tonight */}
          <div className="glass glass-hover rounded-2xl p-6">
            <div className="mb-5 flex items-center gap-2.5">
              <span className="flex size-9 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-amber-300">
                <Orbit className="size-4.5" />
              </span>
              <h3 className="text-sm font-semibold tracking-wide text-slate-200 uppercase">
                Planets Tonight
              </h3>
            </div>

            {!bounds && (
              <p className="mb-4 rounded-xl border border-amber-400/20 bg-amber-400/5 p-3 text-sm text-amber-200/90">
                No astronomical night at this latitude tonight — the sun stays
                too high for a fully dark sky. Planet times below are still
                local.
              </p>
            )}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {brief.planets.map((planet) => (
                <div
                  key={planet.name}
                  className="rounded-xl border border-white/5 bg-white/[0.03] p-4"
                >
                  <div className="flex items-baseline justify-between">
                    <span className="text-sm font-semibold text-slate-100">
                      {planet.name}
                    </span>
                    {planet.visible && planet.magnitude !== null && (
                      <span className="mono text-xs text-amber-200/90">
                        mag {planet.magnitude.toFixed(1)}
                      </span>
                    )}
                  </div>
                  {planet.visible ? (
                    <div className="mt-3 space-y-1 text-xs text-slate-400">
                      <p>
                        <span className="text-slate-200">
                          Peaks {planet.maxAltitudeDeg}°
                        </span>{" "}
                        in the {planet.direction}
                        {planet.bestTime
                          ? ` at ${formatTime(planet.bestTime, tz)}`
                          : ""}
                      </p>
                      <p className="text-slate-500">
                        {planet.riseTime
                          ? `Rises ${formatTime(planet.riseTime, tz)}`
                          : "Already up when dusk falls"}
                        {planet.setTime
                          ? ` · sets ${formatTime(planet.setTime, tz)}`
                          : " · up past dawn"}
                      </p>
                    </div>
                  ) : (
                    <p className="mt-3 text-xs text-slate-500">
                      Not visible tonight from this spot.
                    </p>
                  )}
                </div>
              ))}
            </div>

            {brief.conjunctions.length > 0 && (
              <div className="mt-4 rounded-xl border border-fuchsia-400/20 bg-fuchsia-400/5 p-4">
                <p className="text-[10px] tracking-wide text-fuchsia-300/80 uppercase">
                  Moon meets planet
                </p>
                <ul className="mt-2 space-y-1">
                  {brief.conjunctions.map((conjunction) => (
                    <li key={conjunction.planet} className="text-sm text-slate-300">
                      The Moon passes{" "}
                      <span className="font-medium text-slate-100">
                        {conjunction.planet}
                      </span>{" "}
                      at {formatTime(conjunction.time, tz)} — only{" "}
                      <span className="mono font-medium text-fuchsia-300">
                        {conjunction.separationDeg}°
                      </span>{" "}
                      apart. Unmissable.
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Moon & best viewing window */}
          <div className="glass glass-hover rounded-2xl p-6">
            <div className="mb-5 flex items-center gap-2.5">
              <span className="flex size-9 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-indigo-300">
                <MoonStar className="size-4.5" />
              </span>
              <h3 className="text-sm font-semibold tracking-wide text-slate-200 uppercase">
                Moon &amp; Best Viewing Window
              </h3>
            </div>

            <div className="grid gap-6 md:grid-cols-3">
              {/* Phase */}
              <div className="flex items-center gap-4">
                <div className="relative size-16 shrink-0">
                  <div className="absolute inset-0 rounded-full bg-gradient-to-br from-slate-100 via-slate-400 to-slate-700 shadow-[0_0_36px_-6px_rgba(226,232,255,0.45)]" />
                  <div
                    className="absolute inset-0 rounded-full bg-[#0a0a1c]"
                    style={{
                      clipPath: moonClip(moon.illumination),
                    }}
                  />
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-100">
                    {moon.phaseName}
                  </p>
                  <div className="mt-2 h-1.5 w-28 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-slate-300 to-indigo-300"
                      style={{ width: `${Math.round(moon.illumination * 100)}%` }}
                    />
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {Math.round(moon.illumination * 100)}% illuminated
                  </p>
                </div>
              </div>

              {/* Rise / set / dark hours */}
              <div className="grid grid-cols-3 gap-3 self-center text-center">
                <div className="rounded-xl border border-white/5 bg-white/[0.03] p-3">
                  <p className="text-[10px] tracking-wide text-slate-500 uppercase">
                    Moonrise tonight
                  </p>
                  <p className="mono mt-1 text-sm text-slate-200">
                    {moon.moonrise
                      ? formatTime(moon.moonrise, tz)
                      : "no rise before dawn"}
                  </p>
                </div>
                <div className="rounded-xl border border-white/5 bg-white/[0.03] p-3">
                  <p className="text-[10px] tracking-wide text-slate-500 uppercase">
                    Moonset tonight
                  </p>
                  <p className="mono mt-1 text-sm text-slate-200">
                    {moon.moonset
                      ? formatTime(moon.moonset, tz)
                      : "sets before dusk"}
                  </p>
                </div>
                <div className="rounded-xl border border-white/5 bg-white/[0.03] p-3">
                  <p className="text-[10px] tracking-wide text-slate-500 uppercase">
                    Dark sky
                  </p>
                  <p className="mono mt-1 text-sm text-indigo-200">
                    ~{moon.darkHours} h
                  </p>
                </div>
              </div>

              {/* Best window */}
              <div className="flex flex-col justify-center rounded-xl border border-indigo-400/20 bg-indigo-400/5 p-4">
                <p className="text-[10px] tracking-wide text-indigo-300/80 uppercase">
                  {windowOver ? "Moon-free window (already over)" : "Best viewing window"}
                </p>
                {moon.moonDownAllNight ? (
                  <p className="mt-1 text-sm font-medium text-slate-100">
                    Moonless night ✨ — dark skies all night
                  </p>
                ) : moon.bestViewingWindow ? (
                  <p className="mono mt-1 text-lg font-semibold text-indigo-200">
                    {formatTime(moon.bestViewingWindow.start, tz)}
                    <span className="mx-1 text-xs text-slate-500">→</span>
                    {formatTime(moon.bestViewingWindow.end, tz)}
                  </p>
                ) : (
                  <p className="mt-1 text-sm text-slate-300">
                    Moon up all night — go for the brightest events
                  </p>
                )}
                {moon.bestViewingWindow && (
                  <p className="mt-1 text-xs text-slate-500">
                    {formatDuration(
                      (moon.bestViewingWindow.end.getTime() -
                        moon.bestViewingWindow.start.getTime()) /
                        60_000,
                    )}{" "}
                    of moon-free sky — the dark window between moonset and moonrise.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Section footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
            <span className="mono">
              {formatCoordinates(location.lat, location.lon)} · updated{" "}
              {formatTime(brief.generatedAt, tz)}
              <span className="ml-1 text-slate-600">
                · all times are local to this location
              </span>
            </span>
            {brief.errors.length > 0 && (
              <span className="inline-flex items-center gap-1.5 text-amber-300/80">
                <TriangleAlert className="size-3.5" />
                {brief.errors.map((error) => error.section).join(", ")} data
                temporarily unavailable
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="size-3.5" />
              Updated automatically
            </span>
          </div>

          {/* Passes sit with the tracker, below the brief: track the
              selection here, then see the list and the map together. */}
          <SatellitePicker
            selected={selectedIds}
            location={hasLocation ? location : null}
          >
            <SatellitePassesPanel
              passes={brief.issPasses}
              selectedIds={trackedIds}
              location={location}
              now={brief.generatedAt}
            />
          </SatellitePicker>

          {children}
        </div>
      </section>
    </div>
  );
}

/**
 * Clip-path for the moon disc: the unlit portion as an offset circle.
 * illumination 0 = fully dark disc, 1 = fully lit disc.
 */
function moonClip(illumination: number) {
  if (illumination >= 0.995) {
    return "inset(0 0 0 0)"; // full moon — no overlay
  }
  const offset = 62 - illumination * 52; // px shift of the shadow circle
  return `circle(50% at calc(50% + ${offset.toFixed(1)}px) 50%)`;
}
