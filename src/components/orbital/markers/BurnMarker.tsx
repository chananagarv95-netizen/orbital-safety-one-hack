"use client";

/**
 * The simulated avoidance burn.
 *
 * SCALE HONESTY: a 0.17 m/s delta-v has no drawable length at orbital scale.
 * The arrow therefore shows DIRECTION ONLY, at a fixed visual length derived
 * from the camera distance, and the label carries the true magnitude in m/s.
 * The viewport caption states this. The burn POSITION is exact — it is the
 * backend's burn_position_teme_km.
 */

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import * as THREE from "three";
import SpatialLabel from "@/components/three/SpatialLabel";
import GlowSprite from "@/components/three/GlowSprite";
import { BURN_COLOR_SAFE, BURN_COLOR_UNVERIFIED } from "../semantics";
import type { ManeuverGeometry } from "../useSceneGeometry";

export default function BurnMarker({
  maneuver,
  symbolKm,
  animate = true,
}: {
  maneuver: ManeuverGeometry;
  symbolKm: number;
  animate?: boolean;
}) {
  const coneRef = useRef<THREE.Mesh>(null);
  const color = maneuver.safe ? BURN_COLOR_SAFE : BURN_COLOR_UNVERIFIED;

  // Arrow length is a VISUAL constant, never the delta-v magnitude.
  const arrowKm = symbolKm * 14;
  const tip = maneuver.burn.clone().add(maneuver.direction.clone().multiplyScalar(arrowKm));

  useFrame((state) => {
    if (!animate || !coneRef.current) return;
    const t = state.clock.getElapsedTime();
    coneRef.current.scale.setScalar(1 + 0.14 * Math.sin(t * 2.6));
  });

  // Orient the cone along the burn direction.
  const quat = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    maneuver.direction,
  );

  const burnTime = maneuver.burnTimeUtc.replace("T", " ").replace(/\.\d+Z?$/, "Z");

  return (
    <group>
      <group position={[maneuver.burn.x, maneuver.burn.y, maneuver.burn.z]}>
        <GlowSprite color={color} size={symbolKm * 5} opacity={0.65} />
      </group>

      <Line
        points={[maneuver.burn, tip]}
        color={color}
        lineWidth={2.6}
        transparent
        opacity={0.92}
      />

      {/* Arrowhead */}
      <group position={[tip.x, tip.y, tip.z]} quaternion={quat}>
        <mesh ref={coneRef}>
          <coneGeometry args={[symbolKm * 1.1, symbolKm * 3, 14]} />
          <meshStandardMaterial
            color={color}
            emissive={color}
            emissiveIntensity={1.7}
            roughness={0.4}
          />
        </mesh>
      </group>

      <group position={[tip.x, tip.y + symbolKm * 3.4, tip.z]}>
        <SpatialLabel
          text={`Δv ${maneuver.deltaVmS.toFixed(3)} m/s`}
          sub={`${maneuver.directionLabel.replace(/_/g, " ").toLowerCase()} · ${burnTime}`}
          color={color}
        />
      </group>
    </group>
  );
}
