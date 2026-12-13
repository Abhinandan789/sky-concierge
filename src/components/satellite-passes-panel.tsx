import { CalendarPlus, Satellite } from "lucide-react";
import { satelliteLabel } from "@/config/satellites";
import {
  formatCompass,
  formatDayTime,
  formatDuration,
  formatTime,
  timeZoneFor,
} from "@/lib/utils";
import { isPassVisible } from "@/services/sky/iss-passes";
import type { IssPass, LatLon } from "@/types";
import { PassSkyPath } from "./pass-sky-path";

/** How many upcoming passes to show per satellite (the first is always
 * visible; the rest sit behind the "more passes" disclosure). */
const PASSES_PER_SATELLITE = 2;

/** How easy a pass is to spot, from its peak magnitude. */
function easeInfo(magnitude: number): {
  label: string;
  className: string;
  hint: string;
} {
  if (magnitude <= -1) {
    return {
      label: "very bright",
      className: "border-lime-400/30 bg-lime-400/10 text-lime-300",
      hint: "brighter than any star — unmissable",
    };
  }
  if (magnitude <= 1) {
    return {
      label: "bright",
      className: "border-emerald-400/30 bg-emerald-400/10 text-emerald-300",
      hint: "as bright as the brightest stars",
    };
  }
  if (magnitude <= 3) {
    return {
      label: "faint",
      className: "border-amber-400/30 bg-amber-400/10 text-amber-300",
      hint: "faint — binoculars help",
    };
  }
  return {
    label: "hard",
    className: "border-rose-400/30 bg-rose-400/10 text-rose-300",
    hint: "hard — dark skies and binoculars needed",
  };
}

/** Clock time for today, weekday + time for tomorrow onward. */
function passTime(pass: IssPass, now: Date, tz: string): string {
  const dayKey = (date: Date) =>
    date.toLocaleDateString("en-CA", { timeZone: tz });
  return dayKey(pass.start) === dayKey(now)
    ? formatTime(pass.start, tz)
    : formatDayTime(pass.start, tz);
}

/** A single pass row: times, rise direction, elevation/duration, and why the
 * pass is or is not visible. */
function renderPassRow(pass: IssPass, index: number, now: Date, tz: string) {
  return (
    <li key={index} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
      <span className="mono text-xs font-semibold text-cyan-200">
        {passTime(pass, now, tz)}
      </span>
      <span className="text-[10px] text-slate-600">→</span>
      <span className="mono text-[10px] text-slate-400">
        {formatTime(pass.end, tz)}
      </span>
      <span className="ml-auto min-w-0 text-[10px] text-slate-500">
        rises{" "}
        <span className="font-medium text-cyan-300/80">
          {formatCompass(pass.riseAzimuthDeg ?? pass.maxAzimuthDeg)}
        </span>
        <span className="text-slate-600"> · </span>
        <span className="mono">
          max {pass.maxElevationDeg}° · {formatDuration(pass.durationMinutes)}
        </span>
        {pass.shadowed ? (
          <span
            className="ml-1.5 rounded border border-slate-500/30 bg-slate-500/10 px-1 text-[9px] text-slate-400"
            title="The satellite is in Earth's shadow at its peak — it won't be visible even though it's above the horizon."
          >
            in shadow
          </span>
        ) : !isPassVisible(pass) ? (
          <span
            className="ml-1.5 rounded border border-sky-500/30 bg-sky-500/10 px-1 text-[9px] text-sky-300/80"
            title={`The sky at your spot is still bright at this pass (sun ${pass.sunAltitudeDeg ?? "above"}°). A sunlit satellite against a blue sky cannot be seen.`}
          >
            daylight
          </span>
        ) : (
          pass.magnitude !== undefined && (
            <span
              className={`mono ml-1.5 rounded border px-1 text-[9px] ${easeInfo(pass.magnitude).className}`}
              title={`approximate magnitude ${pass.magnitude} — ${easeInfo(pass.magnitude).hint}`}
            >
              ≈mag {pass.magnitude}
            </span>
          )
        )}
      </span>
    </li>
  );
}

/**
 * The pass list for the satellites selected in the TRACK panel. It receives
 * the passes the brief already computed, so the selection and its list never
 * disagree and nothing is calculated twice.
 *
 * "Next good pass" now uses one rule everywhere: above the horizon, sunlit,
 * and a dark sky at the observer's spot.
 */
export function SatellitePassesPanel({
  passes,
  selectedIds,
  location,
  now,
}: {
  passes: IssPass[];
  selectedIds: string[];
  location: LatLon;
  now: Date;
}) {
  const tz = timeZoneFor(location.lat, location.lon);

  // Every satellite the user actually selected — passes grouped by NORAD id
  // so a satellite with no upcoming passes still gets a (muted) row.
  const byId = new Map<string, IssPass[]>();
  for (const pass of passes) {
    const id = pass.noradId ?? "other";
    const list = byId.get(id);
    if (list) {
      list.push(pass);
    } else {
      byId.set(id, [pass]);
    }
  }
  const groups = selectedIds.map((id) => ({
    id,
    name: satelliteLabel(id),
    passes: (byId.get(id) ?? []).slice(0, PASSES_PER_SATELLITE),
  }));

  // The best pass a person can actually see — daylight and shadowed passes
  // are skipped, not just shadowed ones.
  const visiblePasses = passes.filter(isPassVisible);
  const best =
    visiblePasses.length > 0
      ? visiblePasses.reduce((current, pass) =>
          pass.maxElevationDeg > current.maxElevationDeg ? pass : current,
        )
      : null;

  const calendarParams = new URLSearchParams({
    lat: String(location.lat),
    lon: String(location.lon),
  });
  if (selectedIds.length > 0) {
    calendarParams.set("norad", selectedIds.join(","));
  }
  const calendarHref = `/api/sky/calendar?${calendarParams.toString()}`;

  return (
    <div className="mt-3 border-t border-white/5 pt-3">
      <p className="mb-2 flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
        <Satellite className="size-3" />
        Upcoming passes
      </p>

      {best ? (
        <>
          <div className="mb-2.5 flex flex-wrap items-center gap-2 rounded-lg border border-cyan-400/25 bg-cyan-400/10 px-2.5 py-1.5">
            <span className="text-[10px] font-semibold tracking-wider text-cyan-300 uppercase">
              Next good pass
            </span>
            <span className="mono ml-auto shrink-0 text-xs font-semibold text-cyan-100">
              {passTime(best, now, tz)}
            </span>
            <span className="mono shrink-0 text-[10px] text-cyan-300/80">
              {best.maxElevationDeg}° max
            </span>
            {best.magnitude !== undefined && (
              <span
                className="mono shrink-0 rounded border border-cyan-400/20 bg-cyan-400/5 px-1 text-[10px] text-cyan-200/90"
                title={`approximate magnitude ${best.magnitude} — ${easeInfo(best.magnitude).hint}`}
              >
                ≈mag {best.magnitude}
              </span>
            )}
          </div>
          <PassSkyPath pass={best} />
        </>
      ) : (
        <p className="mb-2.5 text-[11px] leading-relaxed text-amber-300/80">
          No visible pass in the next two nights — every pass is either in
          daylight or in Earth&apos;s shadow.
        </p>
      )}

      <ul className="mt-2 space-y-2.5">
        {groups.map((group) => (
          <li key={group.id}>
            <p className="mb-1 text-[9px] font-semibold tracking-wide text-slate-500 uppercase">
              {group.name}
            </p>
            {group.passes.length === 0 ? (
              <p className="text-[10px] leading-relaxed text-slate-600">
                No passes above 10° in the next two nights — this one stays
                below your horizon.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {/* The first pass is always listed — the panel stays slim.
                    Extra passes sit behind a native disclosure toggle. */}
                {renderPassRow(group.passes[0], 0, now, tz)}
                {group.passes.length > 1 && (
                  <details className="group">
                    <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[10px] text-slate-500 transition hover:text-cyan-300 [&::-webkit-details-marker]:hidden">
                      <span className="inline-flex size-3.5 items-center justify-center rounded border border-white/10 bg-white/5 text-[8px] transition group-open:rotate-90">
                        ▸
                      </span>
                      {group.passes.length - 1} more pass
                      {group.passes.length - 1 > 1 ? "es" : ""}
                    </summary>
                    <div className="mt-1.5 space-y-1.5">
                      {group.passes.slice(1).map((pass, index) =>
                        renderPassRow(pass, index + 1, now, tz),
                      )}
                    </div>
                  </details>
                )}
              </ul>
            )}
          </li>
        ))}
      </ul>

      <a
        href={calendarHref}
        className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[11px] font-medium text-slate-300 transition hover:border-cyan-400/40 hover:text-cyan-200"
      >
        <CalendarPlus className="size-3.5" />
        Add visible passes to your calendar (.ics)
      </a>

      <p className="mt-2 text-[10px] leading-relaxed text-slate-600">
        mag ≈ how bright it appears at its peak — negative is brighter than any
        star. Only passes with a brightness badge can be seen: a sunlit
        satellite in a bright sky, or one in Earth&apos;s shadow, is invisible.
      </p>
    </div>
  );
}
