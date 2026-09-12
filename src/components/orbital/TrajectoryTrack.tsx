"use client";

/**
 * Renders a satellite trajectory from backend position_teme_km data.
 * Coordinates are TEME km and are used directly as scene coordinates — no transform.
 * Backend emits null for non-finite samples (failed propagation); those are filtered out.
 */

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import * as THREE from "three";
import SpatialLabel from "@/components/three/SpatialLabel";
import type { MaybeVec3 } from "@/api/client";

export function toVectors(points: MaybeVec3[] | undefined): THREE.Vector3[] {
  if (!points) return [];
  const out: THREE.Vector3[] = [];
  for (const p of points) {
    if (!p || p.length < 3) continue;
    const [x, y, z] = p;
    if (typeof x !== "number" || typeof y !== "number" || typeof z !== "number") continue;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    out.push(new THREE.Vector3(x, y, z));
  }
  return out;
}

interface Props {
  /** [x,y,z] positions in TEME km; nulls are filtered. */
  positions: MaybeVec3[];
  color?: string;
  label?: string;
  lineWidth?: number;
  showLabel?: boolean;
  dashed?: boolean;
  opacity?: number;
  /** Animate a marker along the track. */
  animate?: boolean;
  /** 1 in the orbit view; shrunk in the encounter view so the marker stays true to scale. */
  markerScale?: number;
}

export default function TrajectoryTrack({
  positions,
  color = "#00d4ff",
  label,
  lineWidth = 1.5,
  showLabel = true,
  dashed = false,
  opacity = 0.7,
  animate = true,
  markerScale = 1,
}: Props) {
  const markerRef = useRef<THREE.Mesh>(null);
  const progressRef = useRef(0);

  const points = useMemo(() => toVectors(positions), [positions]);

  useFrame((_, delta) => {
    if (!animate || points.length < 2 || !markerRef.current) return;
    progressRef.current = (progressRef.current + delta * 0.02) % 1;
    const idx = Math.floor(progressRef.current * (points.length - 1));
    const next = Math.min(idx + 1, points.length - 1);
    const t = progressRef.current * (points.length - 1) - idx;
    markerRef.current.position.lerpVectors(points[idx], points[next], t);
  });

  if (points.length < 2) return null;

  const midPos = points[Math.floor(points.length / 2)];

  return (
    <group>
      <Line
        points={points}
        color={color}
        lineWidth={lineWidth}
        transparent
        opacity={opacity}
        dashed={dashed}
        dashScale={dashed ? 0.004 : undefined}
      />

      {animate && (
        <mesh ref={markerRef}>
          <sphereGeometry args={[30 * markerScale, 8, 8]} />
          <meshBasicMaterial color={color} />
        </mesh>
      )}

      {showLabel && label && midPos && (
        <group position={[midPos.x, midPos.y + 80 * markerScale, midPos.z]}>
          <SpatialLabel text={label} color={color} />
        </group>
      )}
    </group>
  );
}
