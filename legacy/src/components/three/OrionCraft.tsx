"use client";

/**
 * Artemis II crew vehicle — an Orion-like craft built from real geometry:
 * conical crew module, cylindrical service module, four radiating solar
 * array wings, and a high-gain antenna.
 *
 * Why procedural rather than a NASA GLB: the NASA 3D Resources catalogue
 * was searched during the asset investigation (see
 * ~/Downloads/OptiTrack_NASA_Eyes_References/ASSET_STRATEGY.md) and has no
 * suitable Orion — its "ESAS Crew Module" is a 7 KB stub and "Gateway Core"
 * is a 66 MB archive, neither usable for a web hero. This is therefore a
 * *representative* vehicle built to the right silhouette, not a claim to be
 * a flight-accurate NASA model.
 */

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

export default function OrionCraft({
  scale = 1,
  reduceMotion = false,
}: {
  scale?: number;
  reduceMotion?: boolean;
}) {
  const panelsRef = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    // Solar arrays track slowly, as they would to hold sun angle.
    if (!reduceMotion && panelsRef.current) {
      panelsRef.current.rotation.z += delta * 0.05;
    }
  });

  return (
    <group scale={scale}>
      {/* Crew module — truncated cone, blunt end forward */}
      <mesh position={[0, 0, 0.62]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.2, 0.46, 0.5, 24]} />
        <meshStandardMaterial color="#d8dde5" metalness={0.55} roughness={0.42} />
      </mesh>
      {/* Heat shield cap */}
      <mesh position={[0, 0, 0.9]} rotation={[-Math.PI / 2, 0, 0]}>
        <sphereGeometry args={[0.21, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color="#4b5563" metalness={0.3} roughness={0.75} />
      </mesh>

      {/* Service module — main cylinder */}
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.44, 0.44, 0.78, 24]} />
        <meshStandardMaterial color="#9aa4b2" metalness={0.72} roughness={0.34} />
      </mesh>
      {/* Service module aft ring + engine bell */}
      <mesh position={[0, 0, -0.44]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.3, 0.44, 0.12, 24]} />
        <meshStandardMaterial color="#6b7280" metalness={0.8} roughness={0.3} />
      </mesh>
      <mesh position={[0, 0, -0.66]} rotation={[-Math.PI / 2, 0, 0]}>
        <coneGeometry args={[0.17, 0.3, 20, 1, true]} />
        <meshStandardMaterial
          color="#3f3f46"
          metalness={0.85}
          roughness={0.25}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Four solar array wings */}
      <group ref={panelsRef}>
        {[0, 1, 2, 3].map((i) => {
          const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
          const cx = Math.cos(a);
          const cy = Math.sin(a);
          return (
            <group key={i} position={[cx * 0.52, cy * 0.52, -0.12]} rotation={[0, 0, a]}>
              {/* boom */}
              <mesh position={[0.18, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.032, 0.032, 0.36, 8]} />
                <meshStandardMaterial color="#94a3b8" metalness={0.7} roughness={0.4} />
              </mesh>
              {/* panel */}
              <mesh position={[0.78, 0, 0]}>
                <boxGeometry args={[0.92, 0.34, 0.022]} />
                <meshStandardMaterial
                  color="#16305e"
                  metalness={0.62}
                  roughness={0.32}
                  emissive="#0b1c3a"
                  emissiveIntensity={0.35}
                />
              </mesh>
            </group>
          );
        })}
      </group>

      {/* High-gain antenna */}
      <mesh position={[0.3, 0.34, -0.2]} rotation={[Math.PI / 3, 0.4, 0]}>
        <sphereGeometry args={[0.13, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial
          color="#e5e7eb"
          metalness={0.55}
          roughness={0.35}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
}
