"use client";

/**
 * A single orbital trajectory: a thin 3D curve in world space with an
 * optional dashed pattern and a marker travelling along it.
 *
 * These are genuine 3D curves (not screen-space lines), so they foreshorten
 * correctly, pass behind Earth, and read as planes in space when the camera
 * orbits — the behaviour identified as essential in the NASA Eyes analysis
 * (§I). Kept deliberately thin and low-opacity: the reference uses hairline
 * trajectories, never glowing tubes.
 *
 * Visualisation geometry only — see the header note in `missionScene.ts`.
 */

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import * as THREE from "three";
import SpatialLabel from "@/components/three/SpatialLabel";
import {
  OrbitConfig,
  orbitCurvePoints,
  orbitPoint,
} from "@/components/three/missionConfig";

export default function OrbitCurve({
  orbit,
  visible = true,
  emphasised = false,
  showLabel = true,
  reduceMotion = false,
}: {
  orbit: OrbitConfig;
  visible?: boolean;
  emphasised?: boolean;
  showLabel?: boolean;
  reduceMotion?: boolean;
}) {
  const markerRef = useRef<THREE.Mesh>(null);
  const points = useMemo(() => orbitCurvePoints(orbit), [orbit]);
  const tmp = useMemo(() => new THREE.Vector3(), []);

  // Anchor the orbit's own label at a fixed point on the curve.
  const labelAnchor = useMemo(
    () => orbitPoint(orbit, Math.PI * 0.78),
    [orbit],
  );

  useFrame((state) => {
    if (!markerRef.current) return;
    const t = reduceMotion ? 1.2 : state.clock.getElapsedTime() * orbit.rate * 1.6 + 1.2;
    orbitPoint(orbit, t, tmp);
    markerRef.current.position.copy(tmp);
  });

  if (!visible) return null;

  return (
    <group>
      <Line
        points={points}
        color={orbit.color}
        transparent
        opacity={emphasised ? Math.min(1, orbit.opacity * 1.8) : orbit.opacity}
        lineWidth={1}
        dashed={orbit.dashed}
        dashSize={orbit.dashed ? 0.7 : undefined}
        gapSize={orbit.dashed ? 0.45 : undefined}
      />

      {/* Marker travelling the track */}
      <mesh ref={markerRef}>
        <sphereGeometry args={[0.09, 12, 12]} />
        <meshBasicMaterial color={orbit.color} transparent opacity={0.9} />
      </mesh>

      {showLabel && (
        <group position={labelAnchor}>
          <SpatialLabel text={orbit.label} color={orbit.color} dim={!emphasised} />
        </group>
      )}
    </group>
  );
}
