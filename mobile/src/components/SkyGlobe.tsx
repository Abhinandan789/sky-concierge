import { GLView, type ExpoWebGLRenderingContext } from "expo-gl";
import { Asset } from "expo-asset";
import { useEffect, useRef, useState } from "react";
import { PanResponder, StyleSheet, View } from "react-native";
import * as THREE from "three";

import {
  computeGroundTrack,
  currentGroundPoint,
} from "@sky/core/satellite-map";

import { RADAR_COLORS, type RadarTle } from "./SkyRadar";
import { palette } from "../theme";

const EARTH_RADIUS_KM = 6371;
/** Lift applied to ground tracks so they do not fight the surface. */
const TRACK_LIFT_KM = 10;
/** Rebuild the ground tracks on the minute; the dots move every frame. */
const TRACK_REFRESH_MS = 60_000;
const TEXTURE_WIDTH = 1024;
const TEXTURE_HEIGHT = 512;

/**
 * How far the Earth has turned, in radians — the same value as
 * satellite.js `gstime`, so the ECEF markers sit over the right continents.
 */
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

/** Lat/lon to a point on the unit globe, in Earth-fixed coordinates. */
function latLonToVector3(
  lat: number,
  lon: number,
  altitudeKm = 0,
): THREE.Vector3 {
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
  dispose: () => void;
}

/** A canvas-shaped object, so three.js accepts the Expo GL context. */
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

async function createGlobe(
  gl: ExpoWebGLRenderingContext,
  size: number,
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
  const placeCamera = () => {
    const c = Math.cos(rig.elevation);
    camera.position.set(
      rig.distance * c * Math.sin(rig.azimuth),
      rig.distance * Math.sin(rig.elevation),
      rig.distance * c * Math.cos(rig.azimuth),
    );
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
  starGeometry.setAttribute(
    "position",
    new THREE.BufferAttribute(starPositions, 3),
  );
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

  // Everything Earth-fixed lives in this group: it turns with the planet, so
  // continents, tracks and dots stay together.
  const earthGroup = new THREE.Group();
  scene.add(earthGroup);

  const earthMaterial = new THREE.MeshBasicMaterial({ color: 0x0e1626 });
  try {
    const asset = Asset.fromModule(
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require("../../assets/earth-night.jpg") as number,
    );
    await asset.downloadAsync();
    const texture = new THREE.Texture({
      localUri: asset.localUri ?? asset.uri,
      width: asset.width ?? TEXTURE_WIDTH,
      height: asset.height ?? TEXTURE_HEIGHT,
    } as unknown as HTMLImageElement);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    earthMaterial.map = texture;
    earthMaterial.color.set(0xffffff);
    earthMaterial.needsUpdate = true;
  } catch {
    // A missing texture keeps the globe usable: a dark disc still shows the
    // tracks and the live dots.
  }
  earthGroup.add(
    new THREE.Mesh(new THREE.SphereGeometry(1, 48, 48), earthMaterial),
  );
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
  const observerDot = new THREE.Mesh(
    dotGeometry,
    new THREE.MeshBasicMaterial({ color: 0x67e8f9 }),
  );
  earthGroup.add(observerDot);

  interface SatObject {
    tle: RadarTle;
    past: THREE.Line;
    future: THREE.Line;
    dot: THREE.Mesh;
    builtAt: number;
    times: number[];
    pastPositions: Float32Array;
    futurePositions: Float32Array;
  }
  let sats: SatObject[] = [];
  const now = new Date();
  let observer = { lat: 0, lon: 0 };

  /** Ground track for one satellite: dim behind, bright ahead. */
  const buildSatellite = (tle: RadarTle, index: number): SatObject => {
    const track = computeGroundTrack(tle.line1, tle.line2, {
      now,
      stepSeconds: 45,
    });
    const times = track.map((point) => point.time);
    const split = Math.max(
      1,
      times.findIndex((time) => time > now.getTime()),
    );
    const pastPositions = new Float32Array(split * 3);
    const futurePositions = new Float32Array((times.length - split) * 3);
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
      geometry.setAttribute(
        "position",
        new THREE.BufferAttribute(positions, 3),
      );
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
    const dot = new THREE.Mesh(
      dotGeometry,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color) }),
    );
    earthGroup.add(past, future, dot);
    return {
      tle,
      past,
      future,
      dot,
      builtAt: Date.now(),
      times,
      pastPositions,
      futurePositions,
    };
  };

  const clearSats = () => {
    for (const sat of sats) {
      earthGroup.remove(sat.past, sat.future, sat.dot);
      sat.past.geometry.dispose();
      sat.future.geometry.dispose();
      (sat.past.material as THREE.Material).dispose();
      (sat.future.material as THREE.Material).dispose();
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
      rig.elevation = Math.max(
        -1.15,
        Math.min(1.15, rig.elevation + dy * 0.007),
      );
      placeCamera();
    },
    setRunning: (running) => {
      if (running) {
        start();
      } else {
        stop();
      }
    },
    dispose: () => {
      stop();
      clearSats();
      starGeometry.dispose();
      dotGeometry.dispose();
      earthMaterial.map?.dispose();
      earthMaterial.dispose();
      renderer.dispose();
    },
  };

  let frame: number | null = null;
  const draw = () => {
    frame = requestAnimationFrame(draw);
    const date = new Date();
    earthGroup.rotation.y = earthRotation(date);
    // Rebuild the tracks once a minute so they follow the satellite; the
    // dots are re-propagated every frame.
    if (sats.length > 0 && Date.now() - sats[0].builtAt > TRACK_REFRESH_MS) {
      const tles = sats.map((sat) => sat.tle);
      clearSats();
      sats = tles.map((tle, index) => buildSatellite(tle, index));
    }
    for (const sat of sats) {
      const point = currentGroundPoint(sat.tle.line1, sat.tle.line2, date);
      if (point) {
        sat.dot.position.copy(
          latLonToVector3(point.lat, point.lon, point.altitudeKm),
        );
        sat.dot.visible = true;
      } else {
        sat.dot.visible = false;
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

/**
 * The website's 3D globe, on the phone: the night-lights Earth turning at the
 * real rate, each tracked satellite's ground track (past dim, future bright)
 * and a live dot above its sub-point. Drag to turn the camera.
 *
 * The flat radar stays the default; this mounts only when it is chosen, and
 * stops its render loop whenever the tab is not in front.
 */
export function SkyGlobe({
  place,
  tles,
  size,
  focused,
  onFailed,
}: {
  place: { lat: number; lon: number };
  tles: RadarTle[];
  size: number;
  focused: boolean;
  onFailed: (message: string) => void;
}) {
  const handle = useRef<GlobeHandle | null>(null);
  const [starting, setStarting] = useState(true);
  const start = useRef({ x: 0, y: 0 });

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (event) => {
        start.current = {
          x: event.nativeEvent.pageX,
          y: event.nativeEvent.pageY,
        };
      },
      onPanResponderMove: (event) => {
        const { pageX, pageY } = event.nativeEvent;
        handle.current?.rotate(pageX - start.current.x, pageY - start.current.y);
        start.current = { x: pageX, y: pageY };
      },
    }),
  ).current;

  const onContextCreate = async (gl: ExpoWebGLRenderingContext) => {
    try {
      handle.current = await createGlobe(gl, size);
      handle.current.setObserver(place.lat, place.lon);
      handle.current.setTles(tles);
      handle.current.setRunning(focused);
      setStarting(false);
    } catch (problem) {
      onFailed(
        problem instanceof Error
          ? problem.message
          : "The 3D globe could not start.",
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

  useEffect(
    () => () => {
      handle.current?.dispose();
      handle.current = null;
    },
    [],
  );

  return (
    <View
      style={[styles.frame, { width: size, height: size }]}
      {...pan.panHandlers}
    >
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
