import { GLView, type ExpoWebGLRenderingContext } from "expo-gl";
import { Asset } from "expo-asset";
import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import { PanResponder, PixelRatio, Platform, StyleSheet, View } from "react-native";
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
const CAMERA_DISTANCE = 3.6;
const TRACK_LIFT_KM = 10;
const TRACK_REFRESH_MS = 60_000;
const TELEMETRY_INTERVAL_MS = 500;

function errorMessage(problem: unknown, fallback: string): string {
  return problem instanceof Error && problem.message ? problem.message : fallback;
}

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

/**
 * expo-gl 57/58 marks its WebGL 2 context as `instanceof WebGLRenderingContext`.
 * three r163+ throws "WebGL 1 is not supported" for such a context. Forward the
 * context through a plain object so that check is false, while every WebGL
 * call still reaches the real expo-gl context.
 */
function threeCompatibleContext(
  gl: ExpoWebGLRenderingContext,
): WebGL2RenderingContext {
  return new Proxy({} as WebGL2RenderingContext, {
    get(_target, property) {
      const value = (gl as unknown as Record<PropertyKey, unknown>)[property];
      return typeof value === "function"
        ? (value as (...args: unknown[]) => unknown).bind(gl)
        : value;
    },
  });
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
}

async function createGlobe(
  gl: ExpoWebGLRenderingContext,
  size: number,
  onTelemetry: (telemetry: GlobeTelemetry | null) => void,
  onSelected: (id: string | null) => void,
  onFailed: (message: string) => void,
): Promise<GlobeHandle> {
  const canvas = fakeCanvas(gl);
  const renderer = new THREE.WebGLRenderer({
    canvas: canvas as unknown as HTMLCanvasElement,
    context: threeCompatibleContext(gl),
    antialias: true,
    alpha: true,
  });
  renderer.setPixelRatio(1);
  renderer.setClearAlpha(0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
  // The GL surface is measured in phone pixels, not layout units. Draw into the
  // whole surface so the globe fills the frame on every screen density.
  const applySize = (layoutSize: number) => {
    const pixels = Math.max(1, Math.round(layoutSize * PixelRatio.get()));
    renderer.setSize(pixels, pixels, false);
    camera.aspect = 1;
    camera.updateProjectionMatrix();
  };
  applySize(size);
  const rig = { azimuth: 0.35, elevation: 0.32 };
  const cameraDir = new THREE.Vector3();
  const placeCamera = () => {
    camera.position.copy(cameraDir).multiplyScalar(CAMERA_DISTANCE);
    camera.lookAt(0, 0, 0);
  };
  const updateCamera = () => {
    cameraDir.set(
      Math.cos(rig.elevation) * Math.sin(rig.azimuth),
      Math.sin(rig.elevation),
      Math.cos(rig.elevation) * Math.cos(rig.azimuth),
    );
    placeCamera();
  };
  updateCamera();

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
    let texture: THREE.Texture;
    if (Platform.OS === "web") {
      const uri = asset.localUri ?? asset.uri;
      if (!uri) throw new Error("The Earth picture has no address.");
      texture = await new Promise<THREE.Texture>((resolve, reject) => {
        new THREE.TextureLoader().load(uri, resolve, undefined, reject);
      });
    } else {
      // On the phone the browser image loader does not exist. expo-gl reads the
      // asset file itself when the texture image is the downloaded asset.
      texture = new THREE.Texture(asset as unknown as HTMLImageElement);
      texture.needsUpdate = true;
    }
    texture.colorSpace = THREE.SRGBColorSpace;
    earthMaterial.map = texture;
    earthMaterial.color.set(0xffffff);
    earthMaterial.needsUpdate = true;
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
  let lastRefresh = 0;
  let simOffsetMs = 0;
  let lastSimOffsetMs = 0;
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
    return { tle, past, future, visible, dot };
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

  let frame: number | null = null;
  let failed = false;

  const stop = () => {
    if (frame !== null) {
      cancelAnimationFrame(frame);
      frame = null;
    }
  };

  const fail = (problem: unknown) => {
    if (failed) {
      return;
    }
    failed = true;
    stop();
    onFailed(errorMessage(problem, "The 3D globe could not draw."));
  };

  const attempt = (work: () => void) => {
    try {
      work();
    } catch (problem) {
      fail(problem);
    }
  };

  const handle: GlobeHandle = {
    setTles: (tles) =>
      attempt(() => {
        clearSats();
        sats = tles.map((tle, index) => buildSatellite(tle, index));
      }),
    setObserver: (lat, lon) =>
      attempt(() => {
        observer = { lat, lon };
        observerDot.position.copy(latLonToVector3(lat, lon, 5));
      }),
    setSize: (next) =>
      attempt(() => {
        applySize(next);
      }),
    rotate: (dx, dy) =>
      attempt(() => {
        rig.azimuth -= dx * 0.007;
        rig.elevation = Math.max(-1.15, Math.min(1.15, rig.elevation + dy * 0.007));
        updateCamera();
        selectedId = null;
        onSelected(null);
      }),
    setRunning: (running) =>
      attempt(() => {
        if (running) {
          start();
        } else {
          stop();
        }
      }),
    setSimOffset: (offsetMs) => {
      simOffsetMs = offsetMs;
    },
    tap: (x, y) =>
      attempt(() => {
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
        onSelected(hit);
      }),
    dispose: () => {
      failed = true;
      stop();
      try {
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
      } catch {
        // The view is going away; there is nothing left to clean.
      }
    },
  };

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  const drawFrame = () => {
    const now = new Date(Date.now() + simOffsetMs);
    earthGroup.rotation.y = earthRotation(now);

    // Rebuild tracks when the scrubber moves, or once a minute on the live clock.
    const scrubbed = simOffsetMs !== lastSimOffsetMs;
    const stale = Date.now() - lastRefresh > TRACK_REFRESH_MS;
    if (scrubbed || stale) {
      if (sats.length > 0) {
        const tles = sats.map((sat) => sat.tle);
        clearSats();
        sats = tles.map((tle, index) => buildSatellite(tle, index));
      }
      const moonTrack = computeMoonTrack(now);
      const positions = new Float32Array(moonTrack.track.length * 3);
      moonTrack.track.forEach((point, i) => {
        const vector = latLonToVector3(point.lat, point.lon, 0);
        positions[i * 3] = vector.x;
        positions[i * 3 + 1] = vector.y;
        positions[i * 3 + 2] = vector.z;
      });
      const split = Math.max(
        1,
        moonTrack.track.findIndex((point) => point.time > now.getTime()),
      );
      const makeMoonLine = (data: Float32Array) => {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(data, 3));
        return geometry;
      };
      moonPast.geometry.dispose();
      moonFuture.geometry.dispose();
      moonPast.geometry = makeMoonLine(positions.slice(0, split * 3));
      moonFuture.geometry = makeMoonLine(positions.slice(split * 3));
      lastSimOffsetMs = simOffsetMs;
      lastRefresh = Date.now();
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
    if (selectedId) {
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

  const tick = () => {
    frame = null;
    if (failed) {
      return;
    }
    try {
      drawFrame();
    } catch (problem) {
      fail(problem);
      return;
    }
    if (!failed) {
      frame = requestAnimationFrame(tick);
    }
  };

  const start = () => {
    if (frame === null && !failed) {
      frame = requestAnimationFrame(tick);
    }
  };

  handle.setObserver(observer.lat, observer.lon);
  if (!failed) {
    drawFrame();
  }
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
  const alive = useRef(true);
  const failed = useRef(false);
  const [starting, setStarting] = useState(true);
  const start = useRef({ x: 0, y: 0 });

  const fail = (message: string) => {
    if (failed.current) {
      return;
    }
    failed.current = true;
    onFailed(message);
  };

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
      const globe = await createGlobe(
        gl,
        size,
        onTelemetry,
        onSelected,
        fail,
      );
      if (!alive.current) {
        globe.dispose();
        return;
      }
      handle.current = globe;
      globe.setObserver(place.lat, place.lon);
      globe.setTles(tles);
      globe.setSimOffset(simOffsetMs);
      globe.setRunning(focused);
      setStarting(false);
    } catch (problem) {
      fail(errorMessage(problem, "The 3D globe could not start."));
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
      alive.current = false;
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

/** Catches render errors in the globe and hands control back to the radar. */
export class GlobeBoundary extends Component<
  { onFailed: (message: string) => void; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(problem: unknown) {
    this.props.onFailed(errorMessage(problem, "The 3D globe could not start."));
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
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
