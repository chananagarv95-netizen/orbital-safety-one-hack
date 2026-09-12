"use client";

/**
 * The OptiTrack mission environment — a full-viewport, interactive 3D world.
 *
 * Composition follows the mission reference: Earth large and left, a distant
 * warm Sun upper-right, the OptiTrack optical terminal and its target craft
 * on crossing trajectories, a ground beacon and a survey asset further out,
 * with a precise optical link between terminal and target.
 *
 * Everything here is presentation. It does not read from or write to
 * `src/sim/` — the validated tracking simulation drives Mission Control,
 * not this scene.
 */

import { Suspense, useCallback, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import PlanetEarth from "@/components/three/PlanetEarth";
import StarSun from "@/components/three/StarSun";
import StarField from "@/components/three/StarField";
import MissionObject from "@/components/three/MissionObject";
import OrionCraft from "@/components/three/OrionCraft";
import OrbitCurve from "@/components/three/OrbitCurve";
import OpticalLink from "@/components/three/OpticalLink";
import MissionCamera from "@/components/three/MissionCamera";
import {
  EARTH_RADIUS,
  LINK_SOURCE,
  LINK_TARGET,
  MISSION_OBJECTS,
  ObjectId,
  OBJECTS_BY_ID,
  ORBITS,
  OVERVIEW_DISTANCE,
  OVERVIEW_FOCUS,
  SUN_POSITION,
  SUN_RADIUS,
} from "@/components/three/missionConfig";

export interface SceneLayers {
  labels: boolean;
  orbits: boolean;
  link: boolean;
}

/**
 * Reports the selected object's live distance from Earth's centre upward at
 * ~5 Hz. Throttled deliberately: this crosses into React state, and doing it
 * per-frame would re-render the overlay 60 times a second for a readout that
 * only needs to look live.
 */
function SceneRangeReporter({
  positions,
  selectedId,
  onRange,
}: {
  positions: React.RefObject<Map<ObjectId, THREE.Vector3>>;
  selectedId: ObjectId | null;
  onRange?: (r: number | null) => void;
}) {
  const last = useRef(0);
  useFrame((state) => {
    if (!onRange) return;
    const t = state.clock.getElapsedTime();
    if (t - last.current < 0.2) return;
    last.current = t;
    if (!selectedId || selectedId === "earth") {
      onRange(selectedId === "earth" ? 0 : null);
      return;
    }
    const p = positions.current?.get(selectedId);
    onRange(p ? p.length() : null);
  });
  return null;
}

export default function MissionScene({
  selectedId,
  hoveredId,
  onSelect,
  onHover,
  focusNonce,
  zoomSignal,
  layers,
  onSceneRange,
  reduceMotion = false,
}: {
  selectedId: ObjectId | null;
  hoveredId: ObjectId | null;
  onSelect: (id: ObjectId) => void;
  onHover: (id: ObjectId | null) => void;
  focusNonce: number;
  zoomSignal: number;
  layers: SceneLayers;
  onSceneRange?: (r: number | null) => void;
  reduceMotion?: boolean;
}) {
  // Live world positions, written by each object every frame. Refs rather
  // than state: these update at 60Hz and must never trigger React renders.
  const positions = useRef<Map<ObjectId, THREE.Vector3>>(new Map());
  const focusTarget = useRef<THREE.Vector3>(new THREE.Vector3(0, 0, 0));
  const linkFrom = useRef<THREE.Vector3>(new THREE.Vector3());
  const linkTo = useRef<THREE.Vector3>(new THREE.Vector3());

  const handlePosition = useCallback(
    (id: ObjectId, pos: THREE.Vector3) => {
      let v = positions.current.get(id);
      if (!v) {
        v = new THREE.Vector3();
        positions.current.set(id, v);
      }
      v.copy(pos);

      if (id === LINK_SOURCE) linkFrom.current.copy(pos);
      if (id === LINK_TARGET) linkTo.current.copy(pos);
      // Keep the camera's focus point glued to the selected object even as
      // it travels its orbit.
      if (id === selectedId) focusTarget.current.copy(pos);
    },
    [selectedId],
  );

  // Earth is not a MissionObject (it has its own renderer), so it gets an
  // explicit focus point. With nothing selected we aim off to Earth's +x
  // side, which pushes the planet left in frame and opens the right of the
  // composition for the spacecraft and Sun.
  if (selectedId === null) {
    focusTarget.current.copy(OVERVIEW_FOCUS);
  } else if (selectedId === "earth") {
    focusTarget.current.set(0, 0, 0);
  }

  const focusDistance = useMemo(
    () => (selectedId ? OBJECTS_BY_ID[selectedId].focusDistance : OVERVIEW_DISTANCE),
    [selectedId],
  );

  const sunPos = useMemo(() => SUN_POSITION.clone(), []);

  return (
    <Canvas
      camera={{ position: [26, 14, 34], fov: 42, near: 0.1, far: 4000 }}
      gl={{ antialias: true, alpha: false, powerPreference: "high-performance" }}
      dpr={[1, 1.75]}
      onCreated={({ gl, scene }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.05;
        scene.background = new THREE.Color("#01030a");
      }}
      onPointerMissed={() => onHover(null)}
      style={{ width: "100%", height: "100%" }}
    >
      {/* Faint fill so unlit sides never go fully black — the reference
          keeps shadowed hardware readable rather than silhouetted. */}
      <ambientLight intensity={0.16} color="#8ea6c8" />
      {/* Earthshine bounce */}
      <hemisphereLight args={["#5b8fd6", "#0a0f1c", 0.22]} />
      {/* Key light travelling from the Sun's actual position */}
      <directionalLight position={sunPos} intensity={2.5} color="#fff2dc" />

      <StarField reduceMotion={reduceMotion} />

      <group position={sunPos}>
        <StarSun radius={SUN_RADIUS} reduceMotion={reduceMotion} />
      </group>

      <Suspense fallback={null}>
        <PlanetEarth
          radius={EARTH_RADIUS}
          sunPosition={sunPos}
          reduceMotion={reduceMotion}
        />
      </Suspense>

      {layers.orbits &&
        ORBITS.map((o) => (
          <OrbitCurve
            key={o.id}
            orbit={o}
            showLabel={layers.labels}
            emphasised={
              !!selectedId && OBJECTS_BY_ID[selectedId]?.orbit === o.id
            }
            reduceMotion={reduceMotion}
          />
        ))}

      <Suspense fallback={null}>
        {MISSION_OBJECTS.filter((o) => o.id !== "earth").map((cfg) => (
          <MissionObject
            key={cfg.id}
            config={cfg}
            selected={selectedId === cfg.id}
            hovered={hoveredId === cfg.id}
            onSelect={onSelect}
            onHover={onHover}
            onPosition={handlePosition}
            showLabel={layers.labels}
            reduceMotion={reduceMotion}
          >
            {cfg.id === "artemis" ? (
              <OrionCraft scale={1.1} reduceMotion={reduceMotion} />
            ) : null}
          </MissionObject>
        ))}
      </Suspense>

      {layers.link && (
        <OpticalLink
          from={linkFrom}
          to={linkTo}
          active
          reduceMotion={reduceMotion}
        />
      )}

      <SceneRangeReporter
        positions={positions}
        selectedId={selectedId}
        onRange={onSceneRange}
      />

      <MissionCamera
        focusTarget={focusTarget}
        focusDistance={focusDistance}
        focusNonce={focusNonce}
        zoomSignal={zoomSignal}
        reduceMotion={reduceMotion}
      />
    </Canvas>
  );
}
