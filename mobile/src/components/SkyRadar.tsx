import { Fragment, useMemo } from "react";
import Svg, { Circle, Line, Path, Text as SvgText } from "react-native-svg";

import { computeMoonTrack } from "@sky/core/moon-track";
import {
  RADAR_RADIUS_KM,
  computeGroundTrack,
  currentGroundPoint,
  horizonRadiusKm,
  toLocalKm,
  watchableTrack,
} from "@sky/core/satellite-map";

import { palette } from "../theme";

export interface RadarTle {
  noradId: string;
  name: string;
  line1: string;
  line2: string;
}

/** Satellite dot colours, in tracking order. */
export const RADAR_COLORS = ["#67e8f9", "#fbbf24", "#e879f9", "#34d399"];

/** Lime line where a satellite is really visible — shared with the legend. */
export const WATCHABLE_COLOR = "#a3e635";
export const MOON_COLOR = "#f1f5f9";

const PAD = 26;
const GRID = "rgba(148, 163, 184, 0.14)";
const EDGE = "rgba(148, 163, 184, 0.3)";
const AXIS = "rgba(148, 163, 184, 0.09)";
const LABEL = "rgba(148, 163, 184, 0.8)";

interface Pixel {
  x: number;
  y: number;
}

function pathFrom(points: Pixel[]): string {
  return points
    .map((point, index) => `${index === 0 ? "M" : "L"}${point.x} ${point.y}`)
    .join(" ");
}

/**
 * Paths for a track, cut at each point that is off the disc — a satellite on
 * the far side of the planet then never draws a false line across the radar.
 */
function trackPaths(points: (Pixel | null)[]): string[] {
  const paths: string[] = [];
  let run: Pixel[] = [];
  for (const point of points) {
    if (point) {
      run.push(point);
    } else {
      if (run.length > 1) {
        paths.push(pathFrom(run));
      }
      run = [];
    }
  }
  if (run.length > 1) {
    paths.push(pathFrom(run));
  }
  return paths;
}

/**
 * Flat radar centred on the observer: range rings, the horizon for a 400 km
 * orbit, each satellite's ground track (past dim, future bright), the lime
 * part where a satellite is really visible, the Moon's sub-point track and
 * the live position of every satellite.
 *
 * The maths is pure and shared with the website; this component only draws.
 */
export function SkyRadar({
  place,
  tles,
  now,
  size,
}: {
  place: { lat: number; lon: number };
  tles: RadarTle[];
  /** Epoch ms — moves the dots. */
  now: number;
  /** Square side in points. */
  size: number;
}) {
  const center = size / 2;
  const radius = center - PAD;
  const kmPerPx = RADAR_RADIUS_KM / radius;
  // Tracks and the Moon path are rebuilt on the minute; between those ticks
  // only the dots move, so a one-second clock stays cheap.
  const minuteStamp = Math.floor(now / 60_000) * 60_000;
  const moonStamp = Math.floor(now / 600_000) * 600_000;

  /**
   * Lat/lon to a point on the disc. Points beyond the radar radius are
   * dropped, or pinned to the rim when `pin` is asked for (the Moon).
   */
  const project = (lat: number, lon: number, pin = false): Pixel | null => {
    const local = toLocalKm(lat, lon, place);
    const distance = Math.hypot(local.eastKm, local.northKm);
    if (distance > RADAR_RADIUS_KM && !pin) {
      return null;
    }
    const scale = distance > RADAR_RADIUS_KM ? RADAR_RADIUS_KM / distance : 1;
    return {
      x: center + (local.eastKm * scale) / kmPerPx,
      y: center - (local.northKm * scale) / kmPerPx,
    };
  };

  const scene = useMemo(() => {
    const trackDate = new Date(minuteStamp);

    const satellites = tles.map((tle, index) => {
      const track = computeGroundTrack(tle.line1, tle.line2, {
        now: trackDate,
      });
      const flags = watchableTrack(tle.line1, tle.line2, place, track);
      const splitIndex = track.findIndex((point) => point.time > minuteStamp);
      const split = splitIndex === -1 ? track.length : splitIndex;
      const pixels = track.map((point) => project(point.lat, point.lon));

      // Only the future side matters for visibility — the past is over.
      const visible: Pixel[] = [];
      const visiblePaths: string[] = [];
      for (let i = split; i < track.length; i += 1) {
        const point = pixels[i];
        if (flags[i] && point) {
          visible.push(point);
          continue;
        }
        if (visible.length > 1) {
          visiblePaths.push(pathFrom(visible));
        }
        visible.length = 0;
      }
      if (visible.length > 1) {
        visiblePaths.push(pathFrom(visible));
      }

      return {
        tle,
        color: RADAR_COLORS[index % RADAR_COLORS.length],
        past: trackPaths(pixels.slice(0, split)),
        future: trackPaths(pixels.slice(split)),
        visible: visiblePaths,
      };
    });

    // The Moon sits far beyond the disc, so its marker pins to the rim.
    const moon = computeMoonTrack(new Date(moonStamp));
    const moonPixels = moon.track.map(
      (point) => project(point.lat, point.lon, true) as Pixel,
    );
    const moonSplit = moon.track.findIndex((point) => point.time > minuteStamp);

    return {
      satellites,
      moonPast: pathFrom(moonPixels.slice(0, Math.max(1, moonSplit))),
      moonFuture: pathFrom(moonPixels.slice(Math.max(0, moonSplit - 1))),
      moonMarker: project(moon.now.lat, moon.now.lon, true) as Pixel,
    };
  }, [tles, place, minuteStamp, moonStamp, center, radius]);

  const horizonPx = Math.min(
    (horizonRadiusKm(400) / RADAR_RADIUS_KM) * radius,
    radius,
  );
  const nowDate = new Date(now);

  const cardinals = [
    { text: "N", x: center, y: 12, anchor: "middle" },
    { text: "S", x: center, y: size - 3, anchor: "middle" },
    { text: "E", x: size - 5, y: center + 4, anchor: "end" },
    { text: "W", x: 5, y: center + 4, anchor: "start" },
  ] as const;

  return (
    <Svg width={size} height={size}>
      <Circle
        cx={center}
        cy={center}
        r={radius}
        fill="rgba(3, 8, 24, 0.72)"
        stroke={EDGE}
      />

      {[1000, 2000].map((km) => (
        <Circle
          key={km}
          cx={center}
          cy={center}
          r={(km / RADAR_RADIUS_KM) * radius}
          fill="none"
          stroke={GRID}
        />
      ))}

      <Circle
        cx={center}
        cy={center}
        r={horizonPx}
        fill="none"
        stroke={EDGE}
        strokeDasharray="4 6"
      />

      <Line
        x1={center - radius}
        y1={center}
        x2={center + radius}
        y2={center}
        stroke={AXIS}
      />
      <Line
        x1={center}
        y1={center - radius}
        x2={center}
        y2={center + radius}
        stroke={AXIS}
      />

      {cardinals.map((mark) => (
        <SvgText
          key={mark.text}
          x={mark.x}
          y={mark.y}
          fill={LABEL}
          fontSize={10}
          fontWeight="600"
          textAnchor={mark.anchor}
        >
          {mark.text}
        </SvgText>
      ))}

      <Path
        d={scene.moonPast}
        stroke={MOON_COLOR}
        strokeOpacity={0.22}
        strokeWidth={1.5}
        fill="none"
      />
      <Path
        d={scene.moonFuture}
        stroke={MOON_COLOR}
        strokeOpacity={0.5}
        strokeWidth={1.5}
        fill="none"
      />
      <Circle
        cx={scene.moonMarker.x}
        cy={scene.moonMarker.y}
        r={5.5}
        fill="none"
        stroke={MOON_COLOR}
        strokeWidth={2}
      />
      <SvgText
        x={scene.moonMarker.x + 9}
        y={scene.moonMarker.y + 3}
        fill={MOON_COLOR}
        fontSize={9}
        fontWeight="600"
      >
        Moon
      </SvgText>

      {scene.satellites.map(({ tle, color, past, future, visible }) => {
        const current = currentGroundPoint(tle.line1, tle.line2, nowDate);
        const dot = current === null ? null : project(current.lat, current.lon);
        const labelOnLeft = dot !== null && dot.x > center;

        return (
          <Fragment key={tle.noradId}>
            {past.map((path, index) => (
              <Path
                key={`past-${index}`}
                d={path}
                stroke={color}
                strokeOpacity={0.25}
                strokeWidth={1.4}
                fill="none"
              />
            ))}
            {future.map((path, index) => (
              <Path
                key={`future-${index}`}
                d={path}
                stroke={color}
                strokeOpacity={0.8}
                strokeWidth={1.4}
                fill="none"
              />
            ))}
            {visible.map((path, index) => (
              <Path
                key={`visible-${index}`}
                d={path}
                stroke={WATCHABLE_COLOR}
                strokeWidth={2}
                fill="none"
              />
            ))}
            {dot ? (
              <>
                <Circle
                  cx={dot.x}
                  cy={dot.y}
                  r={8}
                  fill="none"
                  stroke={color}
                  strokeOpacity={0.35}
                />
                <Circle cx={dot.x} cy={dot.y} r={3.8} fill={color} />
                <SvgText
                  x={labelOnLeft ? dot.x - 10 : dot.x + 10}
                  y={dot.y + 3}
                  fill={color}
                  fontSize={9}
                  fontWeight="600"
                  textAnchor={labelOnLeft ? "end" : "start"}
                >
                  {tle.name}
                </SvgText>
              </>
            ) : null}
          </Fragment>
        );
      })}
    </Svg>
  );
}
