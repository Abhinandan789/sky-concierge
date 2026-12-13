"use client";

import dynamic from "next/dynamic";
import { Globe2, Loader2, Radar, TriangleAlert } from "lucide-react";
import { Component, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { LatLon } from "@/types";
import { SatelliteMap } from "./satellite-map";

// The three.js globe is ~150 KB gzipped — load it only when the user asks.
const SatelliteGlobe = dynamic(
  () => import("./satellite-globe").then((module) => module.SatelliteGlobe),
  {
    ssr: false,
    loading: () => (
      <div className="glass flex aspect-[2/1] items-center justify-center gap-2 rounded-2xl text-sm text-slate-500">
        <Loader2 className="size-5 animate-spin" />
        Loading the 3D globe… slow connection? Switch to Radar.
      </div>
    ),
  },
);

type View = "radar" | "globe";

const VIEWS: { id: View; label: string; icon: ReactNode }[] = [
  { id: "radar", label: "Radar", icon: <Radar className="size-3.5" /> },
  { id: "globe", label: "3D globe", icon: <Globe2 className="size-3.5" /> },
];

/**
 * Catches a failed globe — no WebGL, a lost GPU context, or a chunk that never
 * downloaded. Without this the panel sat on "Loading the 3D globe…" forever.
 */
class GlobeBoundary extends Component<
  { children: ReactNode; onUseRadar: () => void },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return (
        <div className="glass flex aspect-[2/1] flex-col items-center justify-center gap-3 rounded-2xl p-6 text-center">
          <TriangleAlert className="size-6 text-amber-300" />
          <p className="text-sm font-medium text-slate-200">
            The 3D globe could not start on this device.
          </p>
          <p className="max-w-sm text-xs leading-relaxed text-slate-500">
            WebGL may be off, or the connection dropped while the globe loaded.
            The 2D radar shows the same passes without WebGL.
          </p>
          <button
            type="button"
            onClick={() => {
              this.setState({ failed: false });
              this.props.onUseRadar();
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/40 bg-cyan-400/10 px-4 py-2 text-xs font-semibold text-cyan-200 transition hover:border-cyan-300/70 hover:bg-cyan-400/20"
          >
            <Radar className="size-3.5" />
            Use the 2D radar
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

/**
 * "See what's overhead right now" — a toggle between the 2D ground-track
 * radar (default) and the 3D globe with real Earth rotation.
 */
export function SkyViewSection({
  location,
  selectedIds,
  initialView = "radar",
  initialFocus = null,
}: {
  location: LatLon;
  selectedIds: string[];
  /** Restored from ?view= in the URL (server-parsed, so hydration matches). */
  initialView?: View;
  /** Restored from ?focus= in the URL. */
  initialFocus?: string | null;
}) {
  const [view, setView] = useState<View>(initialView);
  // Satellite currently focused — shared so switching views keeps the same
  // dot highlighted (globe locks the camera, radar shows a focus ring).
  const [focusedId, setFocusedId] = useState<string | null>(initialFocus);

  // Persist the view + focus in the URL (?view=globe&focus=25544) so a page
  // refresh — or sharing the link — restores the exact state. Written with
  // history.replaceState to avoid a server round-trip on every toggle.
  const syncUrl = (nextView: View, nextFocus: string | null) => {
    const url = new URL(window.location.href);
    url.searchParams.set("view", nextView);
    if (nextFocus) {
      url.searchParams.set("focus", nextFocus);
    } else {
      url.searchParams.delete("focus");
    }
    window.history.replaceState(null, "", url);
  };

  const setViewAndUrl = (nextView: View) => {
    setView(nextView);
    syncUrl(nextView, focusedId);
  };

  const setFocusedIdAndUrl = (nextFocus: string | null) => {
    setFocusedId(nextFocus);
    syncUrl(view, nextFocus);
  };

  return (
    <div>
      <div className="mb-4 flex justify-center">
        <div className="glass inline-flex rounded-full p-1">
          {VIEWS.map(({ id, label, icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setViewAndUrl(id)}
              aria-pressed={view === id}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-semibold transition sm:py-1.5",
                view === id
                  ? "bg-cyan-400/15 text-cyan-200"
                  : "text-slate-400 hover:text-slate-200",
              )}
            >
              {icon}
              {label}
            </button>
          ))}
        </div>
      </div>

      {view === "radar" ? (
        <SatelliteMap
          location={location}
          selectedIds={selectedIds}
          focusedId={focusedId}
          onFocusChange={setFocusedIdAndUrl}
        />
      ) : (
        <GlobeBoundary onUseRadar={() => setViewAndUrl("radar")}>
          <SatelliteGlobe
            location={location}
            selectedIds={selectedIds}
            focusedId={focusedId}
            onFocusChange={setFocusedIdAndUrl}
          />
        </GlobeBoundary>
      )}
    </div>
  );
}
