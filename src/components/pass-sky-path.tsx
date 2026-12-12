import { formatCompass } from "@/lib/utils";
import type { IssPass } from "@/types";

/**
 * Altitude–azimuth sky chart for one pass: azimuth runs N → E → S → W → N
 * across the bottom, elevation rises up the page. A line from the rise point,
 * over the peak, to the set point is far easier to read than "rises SW · max
 * 61°". Pure SVG, so it costs nothing and works without WebGL.
 */

const WIDTH = 320;
const HEIGHT = 150;
const PAD_X = 14;
const HORIZON_Y = 126;
const TOP_Y = 18;

function xFor(az: number): number {
  const normalized = ((az % 360) + 360) % 360;
  return PAD_X + (normalized / 360) * (WIDTH - PAD_X * 2);
}

function yFor(elevationDeg: number): number {
  const clamped = Math.max(0, Math.min(90, elevationDeg));
  return HORIZON_Y - (clamped / 90) * (HORIZON_Y - TOP_Y);
}

/** Split the arc where the azimuth wraps past north, so no line jumps across. */
function arcSegments(path: { az: number; el: number }[]) {
  const segments: { az: number; el: number }[][] = [];
  let current: { az: number; el: number }[] = [];
  for (const point of path) {
    const previous = current[current.length - 1];
    if (previous && Math.abs(previous.az - point.az) > 180) {
      segments.push(current);
      current = [];
    }
    current.push(point);
  }
  if (current.length > 0) {
    segments.push(current);
  }
  return segments;
}

export function PassSkyPath({ pass }: { pass: IssPass }) {
  const path = pass.pathAzEl ?? [];
  if (path.length < 2) {
    return null;
  }

  const peak = path.reduce((best, point) =>
    point.el > best.el ? point : best,
  );
  const first = path[0];
  const last = path[path.length - 1];

  return (
    <figure className="mt-3">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={`Sky path: rises ${formatCompass(pass.riseAzimuthDeg ?? first.az)}, peaks at ${pass.maxElevationDeg}° in the ${formatCompass(pass.maxAzimuthDeg)}, sets ${formatCompass(pass.setAzimuthDeg ?? last.az)}.`}
        className="w-full"
      >
        <defs>
          <linearGradient id="pass-arc" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#a3e635" />
            <stop offset="100%" stopColor="#22d3ee" />
          </linearGradient>
        </defs>

        {/* Altitude guides at 30° and 60°. */}
        {[30, 60].map((altitude) => (
          <g key={altitude}>
            <line
              x1={PAD_X}
              x2={WIDTH - PAD_X}
              y1={yFor(altitude)}
              y2={yFor(altitude)}
              stroke="rgba(148,163,184,0.18)"
              strokeDasharray="3 4"
            />
            <text
              x={PAD_X + 2}
              y={yFor(altitude) - 3}
              fill="rgba(148,163,184,0.55)"
              fontSize="7"
            >
              {altitude}°
            </text>
          </g>
        ))}

        {/* Horizon and compass frame. */}
        <line
          x1={PAD_X}
          x2={WIDTH - PAD_X}
          y1={HORIZON_Y}
          y2={HORIZON_Y}
          stroke="rgba(148,163,184,0.4)"
        />
        {[
          { az: 0, label: "N" },
          { az: 90, label: "E" },
          { az: 180, label: "S" },
          { az: 270, label: "W" },
          { az: 360, label: "N" },
        ].map((tick) => (
          <text
            key={tick.az}
            x={xFor(tick.az)}
            y={HORIZON_Y + 12}
            textAnchor="middle"
            fill="rgba(148,163,184,0.7)"
            fontSize="8"
          >
            {tick.label}
          </text>
        ))}

        {/* The arc itself. */}
        {arcSegments(path).map((segment, index) => (
          <polyline
            key={index}
            points={segment.map((p) => `${xFor(p.az)},${yFor(p.el)}`).join(" ")}
            fill="none"
            stroke="url(#pass-arc)"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}

        {/* Rise, peak and set markers. */}
        <circle cx={xFor(first.az)} cy={yFor(first.el)} r="2.6" fill="#22d3ee" />
        <circle cx={xFor(peak.az)} cy={yFor(peak.el)} r="3.4" fill="#a3e635" />
        <circle cx={xFor(last.az)} cy={yFor(last.el)} r="2.6" fill="#22d3ee" />
        <text
          x={xFor(peak.az)}
          y={yFor(peak.el) - 6}
          textAnchor="middle"
          fill="#d9f99d"
          fontSize="8.5"
          fontWeight="600"
        >
          max {pass.maxElevationDeg}°
        </text>
        <text
          x={xFor(first.az)}
          y={HORIZON_Y - 6}
          textAnchor="middle"
          fill="#67e8f9"
          fontSize="7.5"
        >
          rise
        </text>
        <text
          x={xFor(last.az)}
          y={HORIZON_Y - 6}
          textAnchor="middle"
          fill="#67e8f9"
          fontSize="7.5"
        >
          set
        </text>
      </svg>
    </figure>
  );
}
