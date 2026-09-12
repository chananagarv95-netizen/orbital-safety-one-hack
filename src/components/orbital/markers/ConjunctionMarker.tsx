"use client";

/**
 * Closest approach: both objects at TCA, plus a pulsing ring that draws the
 * eye to the encounter without moving anything.
 *
 * SCALE HONESTY: the two bodies are drawn at the exact positions the backend
 * reported, typically well under a kilometre apart. Nothing is pushed apart to
 * make the encounter legible — the viewport provides an encounter camera for
 * that. The pulse ring IS a symbol and is sized from the camera distance, not
 * from the miss distance, so it can never be mistaken for a separation.
 */

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import SpatialLabel from "@/components/three/SpatialLabel";
import { RISK_COLOR } from "../semantics";
import type { EncounterGeometry } from "../useSceneGeometry";

export default function ConjunctionMarker({
  encounter,
  symbolKm,
  labelOffsetKm,
  pulse = true,
}: {
  encounter: EncounterGeometry;
  /** Visual size of the symbol, in km, derived from camera distance. */
  symbolKm: number;
  /** How far to push the two labels apart so they never collide. */
  labelOffsetKm: number;
  pulse?: boolean;
}) {
  const ringRef = useRef<THREE.Mesh>(null);
  const color = RISK_COLOR[encounter.riskLevel] ?? "#ffd700";

  useFrame((state) => {
    if (!pulse || !ringRef.current) return;
    const t = state.clock.getElapsedTime();
    const s = 1 + 0.28 * Math.sin(t * 2.1);
    ringRef.current.scale.setScalar(s);
    const mat = ringRef.current.material as THREE.MeshBasicMaterial;
    mat.opacity = 0.32 + 0.22 * (1 - Math.abs(Math.sin(t * 2.1)));
  });

  const tca = encounter.tcaUtc.replace("T", " ").replace(/\.\d+Z?$/, "Z");
  const miss = Number.isFinite(encounter.missDistanceKm)
    ? `${encounter.missDistanceKm.toFixed(3)} km`
    : "—";

  return (
    <group>
      {/* Pulsing ring, billboarded at the encounter midpoint */}
      <group position={[encounter.focus.x, encounter.focus.y, encounter.focus.z]}>
        <mesh ref={ringRef}>
          <ringGeometry args={[symbolKm * 1.7, symbolKm * 2.0, 48]} />
          <meshBasicMaterial
            color={color}
            transparent
            opacity={0.4}
            side={THREE.DoubleSide}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      </group>

      {/* Primary at TCA */}
      <group position={[encounter.primary.x, encounter.primary.y, encounter.primary.z]}>
        <mesh>
          <sphereGeometry args={[symbolKm * 0.34, 14, 14]} />
          <meshBasicMaterial color={color} />
        </mesh>
        <group position={[0, labelOffsetKm, 0]}>
          <SpatialLabel text="TCA" sub={`${tca} · miss ${miss}`} color={color} />
        </group>
      </group>

      {/* Secondary at TCA — label pushed the opposite way so the two never overlap */}
      {encounter.secondary && (
        <group
          position={[encounter.secondary.x, encounter.secondary.y, encounter.secondary.z]}
        >
          <mesh>
            <sphereGeometry args={[symbolKm * 0.26, 12, 12]} />
            <meshBasicMaterial color="#ff8c42" />
          </mesh>
          <group position={[0, -labelOffsetKm, 0]}>
            <SpatialLabel text="SECONDARY" sub={`separation ${miss}`} color="#ff8c42" dim />
          </group>
        </group>
      )}
    </group>
  );
}
