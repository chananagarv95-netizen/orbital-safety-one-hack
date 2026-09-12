"use client";

/**
 * A thin elliptical trajectory line with a marker moving along it — the
 * "orbital context" visual identified as missing against NASA Eyes
 * (`ASSET_STRATEGY.md` §6/§9: pure geometry, no asset needed).
 *
 * This is explicitly presentation-only spatial context, not simulation
 * output — it does not read from, and is not derived from,
 * `src/sim/` or `useTrackingSim()`. It never claims to be measured data.
 */

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import * as THREE from "three";

export default function OrbitPath({
  center,
  radiusX,
  radiusZ,
  tilt = 0.12,
  speed = 0.03,
  phase = 0,
  color = "#00d4ff",
  opacity = 0.16,
  reduceMotion = false,
}: {
  center: [number, number, number];
  radiusX: number;
  radiusZ: number;
  tilt?: number;
  speed?: number;
  phase?: number;
  color?: string;
  opacity?: number;
  reduceMotion?: boolean;
}) {
  const markerRef = useRef<THREE.Group>(null);

  const points = useMemo(() => {
    const pts: [number, number, number][] = [];
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * Math.PI * 2;
      pts.push([
        center[0] + Math.cos(a) * radiusX,
        center[1] + Math.sin(a) * radiusX * tilt,
        center[2] + Math.sin(a) * radiusZ,
      ]);
    }
    return pts;
  }, [center, radiusX, radiusZ, tilt]);

  useFrame((state) => {
    const marker = markerRef.current;
    if (!marker) return;
    const t = reduceMotion ? phase : state.clock.getElapsedTime() * speed + phase;
    marker.position.set(
      center[0] + Math.cos(t) * radiusX,
      center[1] + Math.sin(t) * radiusX * tilt,
      center[2] + Math.sin(t) * radiusZ,
    );
  });

  return (
    <group>
      <Line points={points} color={color} transparent opacity={opacity} lineWidth={1} />
      <group ref={markerRef}>
        <mesh>
          <sphereGeometry args={[0.045, 12, 12]} />
          <meshBasicMaterial color={color} transparent opacity={0.85} />
        </mesh>
      </group>
    </group>
  );
}
