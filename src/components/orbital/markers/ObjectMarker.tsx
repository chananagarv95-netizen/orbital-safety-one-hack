"use client";

/**
 * The body of a tracked object, drawn at a point the backend supplied.
 *
 * Silhouette encodes class (see semantics.ts): a regular octahedron for the
 * tracked spacecraft, an irregular tetrahedron for debris, a ring for the
 * post-maneuver state. Size is a VISUAL scale passed in by the viewport — an
 * object a few metres across is far below one pixel at orbital range, so the
 * marker is a symbol, and the viewport says so in its caption.
 */

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { RoleStyle } from "../semantics";

export default function ObjectMarker({
  position,
  style,
  sizeKm,
  spin = true,
}: {
  position: THREE.Vector3;
  style: RoleStyle;
  sizeKm: number;
  spin?: boolean;
}) {
  const ref = useRef<THREE.Mesh>(null);

  useFrame((_, delta) => {
    if (!spin || !ref.current) return;
    ref.current.rotation.y += delta * 0.6;
    ref.current.rotation.x += delta * 0.25;
  });

  return (
    <group position={[position.x, position.y, position.z]}>
      <mesh ref={ref}>
        {style.marker === "octahedron" && <octahedronGeometry args={[sizeKm, 0]} />}
        {style.marker === "tetrahedron" && <tetrahedronGeometry args={[sizeKm * 1.15, 0]} />}
        {style.marker === "ring" && <torusGeometry args={[sizeKm, sizeKm * 0.28, 8, 20]} />}
        <meshStandardMaterial
          color={style.color}
          emissive={style.color}
          emissiveIntensity={1.6}
          roughness={0.35}
          metalness={0.1}
        />
      </mesh>
      {/* Faint halo so the marker stays findable against the Earth's day side */}
      <mesh scale={2.6}>
        <sphereGeometry args={[sizeKm, 12, 12]} />
        <meshBasicMaterial
          color={style.color}
          transparent
          opacity={0.1}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
    </group>
  );
}
