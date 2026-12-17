import { GLView, type ExpoWebGLRenderingContext } from "expo-gl";
import { Asset } from "expo-asset";
import { useEffect, useRef, useState } from "react";
import { PanResponder, StyleSheet, Text, View } from "react-native";
import * as THREE from "three";

import {
  computeGroundTrack,
  currentGroundPoint,
  currentSatelliteTelemetry,
  watchableTrack,
} from "@sky/core/satellite-map";
import { computeMoonTrack, moonSubPoint } from "@sky/core/moon-track";

import { RADAR_COLORS, type RadarTle } from "./SkyRadar";
import { palette } from "../theme";

const EARTH_RADIUS_KM = 6371;
const TRACK_LIFT_KM = 10;
const TRACK_REFRESH_MS = 60_000;
const MOON_REFRESH_MS = 60_000;
const TELEMETRY_INTERVAL_MS = 500;

export interface GlobeTelemetry {
  noradId: string;
  name: string;
  lat: number;
  lon: number;
  altitudeKm: number;
  speedKmS: number;
}

function earthRotation(date: Date): number {
  const julianDate = date.getTime() / 86_400_000 + 2_440_587.5;
  const centuries = (julianDate - 2_451_545.0) / 36_525.0;
  let seconds =
    -6.2e-6 * centuries ** 3 +
    0.093104 * centuries ** 2 +
    (876_600.0 * 3600 + 8_640_184.812866) * centuries +
    67_310.548_41;
  seconds = ((seconds * Math.PI) / 180 / 240) % (2 * Math.PI);
  return seconds < 0 ? seconds + 2 * Math.PI : seconds;
}

function latLonToVector3(lat: number, lon: number, altitudeKm = 0): THREE.Vector3 {
  const phi = ((90 - lat) * Math.PI) / 180;
  const theta = (-lon * Math.PI) / 180;
  const radius = 1 + altitudeKm / EARTH_RADIUS_KM;
  return new THREE.Vector3(
    radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta),
  );
}

interface GlobeHandle {
  setTles: (tles: RadarTle[]) => void;
  setObserver: (lat: number, lon: number) => void;
  setSize: (size: number) => void;
  rotate: (dx: number, dy: number) => void;
  setRunning: (running: boolean) => void;
  setSimOffset: (offsetMs: number) => void;
  tap: (x: number, y: number) => void;
  dispose: () => void;
}

function fakeCanvas(gl: ExpoWebGLRenderingContext) {
  return {
    width: gl.drawingBufferWidth,
    height: gl.drawingBufferHeight,
    clientWidth: gl.drawingBufferWidth,
    clientHeight: gl.drawingBufferHeight,
    style: {},
    addEventListener: () => {},
    removeEventListener: () => {},
    getContext: () => gl,
  };
}

interface SatObject {
  tle: RadarTle;
  past: THREE.Line;
  future: THREE.Line;
  visible: THREE.LineSegments;
  dot: THREE.Mesh;
  builtAt: number;
}

async function createGlobe(
  gl: ExpoWebGLRenderingContext,
  size: number,
  onTelemetry: (telemetry: GlobeTelemetry | null) => void,
  onSelected: (id: string | null) => void,
): Promise<GlobeHandle> {
  const canvas = fakeCanvas(gl);
  const renderer = new THREE.WebGLRenderer({
    canvas: canvas as unknown as HTMLCanvasElement,
    context: gl as unknown as WebGLRenderingContext,
    antialias: true,
    alpha: true,
  });
  renderer.setPixelRatio(1);
  renderer.setSize(size, size, false);
  renderer.setClearAlpha(0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
  const rig = { azimuth: 0.35, elevation: 0.32, distance: 3.6 };
  const cameraDir = new THREE.Vector3(
    Math.cos(rig.elevation) * Math.sin(rig.azimuth),
    Math.sin(rig.elevation),
    Math.cos(rig.elevation) * Math.cos(rig.azimuth),
  );
  const placeCamera = () => {
    camera.position.copy(cameraDir.clone().multiplyScalar(rig.distance));
    camera.lookAt(0, 0, 0);
  };
  placeCamera();

  // Fixed starfield — the Earth turns beneath it, not the sky.
  const starPositions = new Float32Array(500 * 3);
  for (let i = 0; i < 500; i += 1) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    const radius = 42 + Math.random() * 18;
    starPositions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
    starPositions[i * 3 + 1] = radius * Math.cos(phi);
    starPositions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
  scene.add(
    new THREE.Points(
      starGeometry,
      new THREE.PointsMaterial({
        color: 0x94a3b8,
        size: 0.09,
        transparent: true,
        opacity: 0.6,
        sizeAttenuation: true,
      }),
    ),
  );

  // Earth-fixed group: everything inside turns with the planet.
  const earthGroup = new THREE.Group();
  scene.add(earthGroup);

  const earthMaterial = new THREE.MeshBasicMaterial({ color: 0x0e1626 });
  try {
    const asset = Asset.fromModule(
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require("../../assets/earth-night.jpg") as number,
    );
    await asset.downloadAsync();
    const uri = asset.localUri ?? asset.uri;
    if (uri) {
      const texture = await new Promise<THREE.Texture>((resolve, reject) => {
        new THREE.TextureLoader().load(uri, resolve, undefined, reject);
      });
      texture.colorSpace = THREE.SRGBColorSpace;
      earthMaterial.map = texture;
      earthMaterial.color.set(0xffffff);
      earthMaterial.needsUpdate = true;
    }
  } catch {
    // Keep the globe usable without the night-lights picture.
  }
  earthGroup.add(new THREE.Mesh(new THREE.SphereGeometry(1, 48, 48), earthMaterial));
  earthGroup.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(1.02, 32, 32),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.1,
        side: THREE.BackSide,
      }),
    ),
  );

  const dotGeometry = new THREE.SphereGeometry(0.022, 10, 10);
  const observerDot = new THREE.Mesh(dotGeometry, new THREE.MeshBasicMaterial({ color: 0x67e8f9 }));
  earthGroup.add(observerDot);

  const moonDot = new THREE.Mesh(
    new THREE.SphereGeometry(0.03, 12, 12),
    new THREE.MeshBasicMaterial({ color: 0xf1f5f9 }),
  );
  const moonRing = new THREE.Mesh(
    new THREE.RingGeometry(0.045, 0.062, 32),
    new THREE.MeshBasicMaterial({
      color: 0xf1f5f9,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  moonRing.renderOrder = 2;
  earthGroup.add(moonDot, moonRing);
  const moonPast = new THREE.Line(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: 0xf1f5f9, transparent: true, opacity: 0.25, depthWrite: false }),
  );
  const moonFuture = new THREE.Line(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: 0xf1f5f9, transparent: true, opacity: 0.6, depthWrite: false }),
  );
  earthGroup.add(moonPast, moonFuture);

  let sats: SatObject[] = [];
  let observer = { lat: 0, lon: 0 };
  let selectedId: string | null = null;
  let hooked = false;
  let moonTrack: ReturnType<typeof computeMoonTrack> | null = null;
  let lastMoonRefresh = 0;
  let simOffsetMs = 0;
  let lastSimOffsetMs = 0;
  let lastMoonSimOffsetMs = 0;
  let lastTelemetryAt = 0;

  const buildSatellite = (tle: RadarTle, index: number): SatObject => {
    const now = new Date(Date.now() + simOffsetMs);
          const track = computeGroundTrack(tle.line1, tle.line2, { now, stepSeconds: 45 });
    const split = Math.max(1, track.findIndex((point) => point.time > now.getTime()));
    const pastPositions = new Float32Array(split * 3);
    const futurePositions = new Float32Array((track.length - split) * 3);
    track.forEach((point, i) => {
      const vector = latLonToVector3(point.lat, point.lon, TRACK_LIFT_KM);
      const target = i < split ? pastPositions : futurePositions;
      const offset = (i < split ? i : i - split) * 3;
      target[offset] = vector.x;
      target[offset + 1] = vector.y;
      target[offset + 2] = vector.z;
    });
    const color = RADAR_COLORS[index % RADAR_COLORS.length];
    const makeLine = (positions: Float32Array, opacity: number) => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      return new THREE.Line(
        geometry,
        new THREE.LineBasicMaterial({
          color: new THREE.Color(color),
          transparent: true,
          opacity,
          depthWrite: false,
        }),
      );
    };
    const past = makeLine(pastPositions, 0.28);
    const future = makeLine(futurePositions, 0.85);

    // Visible pass: a lime line over the future track where the satellite is
    // really watchable. Drawn as segments so the gaps stay gaps.
    const flags = watchableTrack(tle.line1, tle.line2, observer, track);
    const visiblePositions: number[] = [];
    for (let i = split; i < track.length - 1; i += 1) {
      if (flags[i] && flags[i + 1]) {
        const a = latLonToVector3(track[i].lat, track[i].lon, TRACK_LIFT_KM + 1);
        const b = latLonToVector3(track[i + 1].lat, track[i + 1].lon, TRACK_LIFT_KM + 1);
        visiblePositions.push(a.x, a.y, a.z, b.x, b.y, b.z);
      }
    }
    const visibleGeometry = new THREE.BufferGeometry();
    visibleGeometry.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array(visiblePositions), 3),
    );
    const visible = new THREE.LineSegments(
      visibleGeometry,
      new THREE.LineBasicMaterial({
        color: new THREE.Color("#a3e635"),
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
      }),
    );

          const dot = new THREE.Mesh(dotGeometry, new THREE.MeshBasicMaterial({ color: new THREE.Color(color) }));
      dot.userData.noradId = tle.noradId;
    earthGroup.add(past, future, visible, dot);
    return { tle, past, future, visible, dot, builtAt: Date.now() };
  };

  const clearSats = () => {
    for (const sat of sats) {
      earthGroup.remove(sat.past, sat.future, sat.visible, sat.dot);
      sat.past.geometry.dispose();
      sat.future.geometry.dispose();
      sat.visible.geometry.dispose();
      (sat.past.material as THREE.Material).dispose();
      (sat.future.material as THREE.Material).dispose();
      (sat.visible.material as THREE.Material).dispose();
      (sat.dot.material as THREE.Material).dispose();
    }
    sats = [];
  };

  const handle: GlobeHandle = {
    setTles: (tles) => {
      clearSats();
      sats = tles.map((tle, index) => buildSatellite(tle, index));
    },
    setObserver: (lat, lon) => {
      observer = { lat, lon };
      observerDot.position.copy(latLonToVector3(lat, lon, 5));
    },
    setSize: (next) => {
      renderer.setSize(next, next, false);
      camera.aspect = 1;
      camera.updateProjectionMatrix();
    },
    rotate: (dx, dy) => {
      rig.azimuth -= dx * 0.007;
      rig.elevation = Math.max(-1.15, Math.min(1.15, rig.elevation + dy * 0.007));
      cameraDir.set(
        Math.cos(rig.elevation) * Math.sin(rig.azimuth),
        Math.sin(rig.elevation),
        Math.cos(rig.elevation) * Math.cos(rig.azimuth),
      );
      placeCamera();
      hooked = false;
      selectedId = null;
      onSelected(null);
    },
    setRunning: (running) => {
      if (running) {
        start();
      } else {
        stop();
      }
    },
    setSimOffset: (offsetMs) => {
      simOffsetMs = offsetMs;
    },
    tap: (x, y) => {
      pointer.x = (x / size) * 2 - 1;
      pointer.y = -(y / size) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(
        sats.map((sat) => sat.dot),
        false,
      );
      const hit =
        hits.length > 0 ? (hits[0].object.userData.noradId as string) : null;
      selectedId = hit;
      hooked = hit !== null;
      onSelected(hit);
    },
    dispose: () => {
      stop();
      clearSats();
      starGeometry.dispose();
      dotGeometry.dispose();
      earthMaterial.map?.dispose();
      earthMaterial.dispose();
      (moonPast.material as THREE.Material).dispose();
      (moonFuture.material as THREE.Material).dispose();
      moonPast.geometry.dispose();
      moonFuture.geometry.dispose();
      moonDot.geometry.dispose();
      (moonDot.material as THREE.Material).dispose();
      moonRing.geometry.dispose();
      (moonRing.material as THREE.Material).dispose();
      renderer.dispose();
    },
  };

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  let frame: number | null = null;
  const draw = () => {
    frame = requestAnimationFrame(draw);
    const now = new Date(Date.now() + simOffsetMs);
    earthGroup.rotation.y = earthRotation(now);

    // Rebuild tracks when the scrubber moves, or once a minute on the live clock.
    if (
      sats.length > 0 &&
      (simOffsetMs !== lastSimOffsetMs ||
        Date.now() - sats[0].builtAt > TRACK_REFRESH_MS)
    ) {
      lastSimOffsetMs = simOffsetMs;
      const tles = sats.map((sat) => sat.tle);
      clearSats();
      sats = tles.map((tle, index) => buildSatellite(tle, index));
    }

    // Moon ground track, rebuilt when the scrubber moves or once a minute.
    if (
      Date.now() - lastMoonRefresh > MOON_REFRESH_MS ||
      !moonTrack ||
      simOffsetMs !== lastMoonSimOffsetMs
    ) {
      lastMoonSimOffsetMs = simOffsetMs;
      moonTrack = computeMoonTrack(now);
      lastMoonRefresh = Date.now();
      const positions = new Float32Array(moonTrack.track.length * 3);
      moonTrack.track.forEach((point, i) => {
        const vector = latLonToVector3(point.lat, point.lon, 0);
        positions[i * 3] = vector.x;
        positions[i * 3 + 1] = vector.y;
        positions[i * 3 + 2] = vector.z;
      });
      const splitIndex = moonTrack.track.findIndex((point) => point.time > moonTrack!.now.time);
      const startIndex = moonTrack.track.findIndex((point) => point.time >= moonTrack!.now.time - 60 * 60_000);
      const endIndex = moonTrack.track.findIndex((point) => point.time > moonTrack!.now.time + 180 * 60_000);
      const start = startIndex === -1 ? 0 : startIndex;
      const end = endIndex === -1 ? moonTrack.track.length : endIndex;
      const split = splitIndex === -1 ? end : Math.max(start, Math.min(end, splitIndex));
      const pastPositions = positions.slice(0, split * 3);
      const futurePositions = positions.slice(split * 3, end * 3);
      const pastGeom = new THREE.BufferGeometry();
      pastGeom.setAttribute("position", new THREE.BufferAttribute(pastPositions, 3));
      const futureGeom = new THREE.BufferGeometry();
      futureGeom.setAttribute("position", new THREE.BufferAttribute(futurePositions, 3));
      moonPast.geometry.dispose();
      moonFuture.geometry.dispose();
      moonPast.geometry = pastGeom;
      moonFuture.geometry = futureGeom;
      moonPast.geometry.setDrawRange(0, split - start);
      moonFuture.geometry.setDrawRange(0, end - split);
    }
    // Move the Moon dot and its pulsing ring with the scrubbed time.
    const moonNow = moonSubPoint(now);
    const moonVector = latLonToVector3(moonNow.lat, moonNow.lon, 0.01);
    moonDot.position.copy(moonVector);
    moonDot.visible = true;
    moonRing.position.copy(moonVector);
    moonRing.quaternion.copy(camera.quaternion);
    const pulse = 1 + 0.35 * Math.sin(now.getTime() / 400);
    moonRing.scale.set(pulse, pulse, pulse);
    moonRing.visible = true;

    for (const sat of sats) {
      const point = currentGroundPoint(sat.tle.line1, sat.tle.line2, now);
      if (point) {
        sat.dot.position.copy(latLonToVector3(point.lat, point.lon, point.altitudeKm));
        sat.dot.visible = true;
      } else {
        sat.dot.visible = false;
      }
    }

    // Camera swing: follow the selected satellite, unless the user dragged.
    if (hooked && selectedId) {
      const sat = sats.find((item) => item.tle.noradId === selectedId);
      if (sat && sat.dot.visible) {
        const target = sat.dot.position.clone();
        if (target.length() > 0) {
          target.normalize();
          cameraDir.lerp(target, 0.06).normalize();
          placeCamera();
        }
      }
    }

    // Telemetry, throttled so the phone UI does not re-render every frame.
    if (Date.now() - lastTelemetryAt > TELEMETRY_INTERVAL_MS) {
      lastTelemetryAt = Date.now();
      if (selectedId) {
        const sat = sats.find((item) => item.tle.noradId === selectedId);
        if (sat) {
          const point = currentGroundPoint(sat.tle.line1, sat.tle.line2, now);
          const telemetry = currentSatelliteTelemetry(sat.tle.line1, sat.tle.line2, now);
          if (point && telemetry) {
            onTelemetry({
              noradId: sat.tle.noradId,
              name: sat.tle.name,
              lat: point.lat,
              lon: point.lon,
              altitudeKm: point.altitudeKm,
              speedKmS: telemetry.speedKmS,
            });
          }
        }
      } else {
        onTelemetry(null);
      }
    }

    renderer.render(scene, camera);
    gl.endFrameEXP();
  };

  const start = () => {
    if (frame === null) {
      draw();
    }
  };
  const stop = () => {
    if (frame !== null) {
      cancelAnimationFrame(frame);
      frame = null;
    }
  };

  handle.setObserver(observer.lat, observer.lon);
  draw();
  return handle;
}


export function SkyGlobe({
  place,
  tles,
  size,
  focused,
  simOffsetMs,
  onFailed,
  onTelemetry,
  onSelected,
}: {
  place: { lat: number; lon: number };
  tles: RadarTle[];
  size: number;
  focused: boolean;
  simOffsetMs: number;
  onFailed: (message: string) => void;
  onTelemetry: (telemetry: GlobeTelemetry | null) => void;
  onSelected: (id: string | null) => void;
}) {
  const handle = useRef<GlobeHandle | null>(null);
  const [starting, setStarting] = useState(true);
  const start = useRef({ x: 0, y: 0 });

  const moved = useRef({ x: 0, y: 0 });
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (event) => {
        start.current = {
          x: event.nativeEvent.pageX,
          y: event.nativeEvent.pageY,
        };
        moved.current = { x: 0, y: 0 };
      },
      onPanResponderMove: (event) => {
        const { pageX, pageY } = event.nativeEvent;
        const dx = pageX - start.current.x;
        const dy = pageY - start.current.y;
        moved.current = { x: moved.current.x + dx, y: moved.current.y + dy };
        handle.current?.rotate(dx, dy);
        start.current = { x: pageX, y: pageY };
      },
      onPanResponderRelease: (event) => {
        if (Math.hypot(moved.current.x, moved.current.y) < 8) {
          const x = event.nativeEvent.locationX ?? start.current.x;
          const y = event.nativeEvent.locationY ?? start.current.y;
          handle.current?.tap(x, y);
        }
      },
    }),
  ).current;

  const onContextCreate = async (gl: ExpoWebGLRenderingContext) => {
    try {
      handle.current = await createGlobe(gl, size, onTelemetry, onSelected);
      handle.current.setObserver(place.lat, place.lon);
      handle.current.setTles(tles);
      handle.current.setSimOffset(simOffsetMs);
      handle.current.setRunning(focused);
      setStarting(false);
    } catch (problem) {
      onFailed(
        problem instanceof Error ? problem.message : "The 3D globe could not start.",
      );
    }
  };

  useEffect(() => {
    handle.current?.setTles(tles);
  }, [tles]);

  useEffect(() => {
    handle.current?.setObserver(place.lat, place.lon);
  }, [place.lat, place.lon]);

  useEffect(() => {
    handle.current?.setSize(size);
  }, [size]);

  useEffect(() => {
    handle.current?.setRunning(focused);
  }, [focused]);

  useEffect(() => {
    handle.current?.setSimOffset(simOffsetMs);
  }, [simOffsetMs]);

  useEffect(
    () => () => {
      handle.current?.dispose();
      handle.current = null;
    },
    [],
  );

  return (
    <View style={[styles.frame, { width: size, height: size }]} {...pan.panHandlers}>
      <GLView style={styles.gl} onContextCreate={onContextCreate} />
      {starting ? (
        <View pointerEvents="none" style={styles.note}>
          <View style={styles.noteDot} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    backgroundColor: "transparent",
    overflow: "hidden",
  },
  gl: {
    flex: 1,
  },
  note: {
    alignItems: "center",
    bottom: 8,
    left: 0,
    position: "absolute",
    right: 0,
  },
  noteDot: {
    backgroundColor: palette.accent,
    borderRadius: 3,
    height: 6,
    width: 6,
  },
});
