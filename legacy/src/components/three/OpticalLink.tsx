"use client";

/**
 * The optical communication link: a precise, thin beam between the optical
 * terminal and its target, tracking both endpoints as they move.
 *
 * Built to read as *optical communications*, not a weapon:
 *  - a hairline core, not a thick tube
 *  - a very faint wider envelope for a hint of luminosity, at low opacity
 *  - small packets travelling the path, suggesting data rather than a
 *    continuous energy discharge
 *  - restrained cyan, never saturated white-hot
 *
 * Endpoints are read from live refs updated by the scene each frame, so the
 * beam stays attached to the actual moving craft.
 */

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

const PACKETS = 3;

export default function OpticalLink({
  from,
  to,
  color = "#22d3ee",
  active = true,
  reduceMotion = false,
}: {
  from: React.RefObject<THREE.Vector3>;
  to: React.RefObject<THREE.Vector3>;
  color?: string;
  active?: boolean;
  reduceMotion?: boolean;
}) {
  const coreRef = useRef<THREE.BufferGeometry>(null);
  const coreMatRef = useRef<THREE.LineBasicMaterial>(null);
  const envelopeRef = useRef<THREE.Mesh>(null);
  const packetsRef = useRef<THREE.Group>(null);

  const dir = useMemo(() => new THREE.Vector3(), []);
  const mid = useMemo(() => new THREE.Vector3(), []);
  const up = useMemo(() => new THREE.Vector3(0, 1, 0), []);

  useFrame((state) => {
    const a = from.current;
    const b = to.current;
    if (!a || !b) return;

    // Core hairline
    if (coreRef.current) {
      const arr = coreRef.current.attributes.position.array as Float32Array;
      arr[0] = a.x; arr[1] = a.y; arr[2] = a.z;
      arr[3] = b.x; arr[4] = b.y; arr[5] = b.z;
      coreRef.current.attributes.position.needsUpdate = true;
    }

    dir.subVectors(b, a);
    const length = dir.length();
    mid.addVectors(a, b).multiplyScalar(0.5);

    // Faint envelope: a very thin cylinder spanning the same segment.
    if (envelopeRef.current && length > 0.001) {
      envelopeRef.current.position.copy(mid);
      envelopeRef.current.scale.set(1, length, 1);
      envelopeRef.current.quaternion.setFromUnitVectors(
        up,
        dir.clone().normalize(),
      );
    }

    // Data packets sliding along the path.
    if (packetsRef.current) {
      const t = reduceMotion ? 0.5 : state.clock.getElapsedTime();
      packetsRef.current.children.forEach((child, i) => {
        const p = ((t * 0.28 + i / PACKETS) % 1);
        child.position.lerpVectors(a, b, p);
        const m = child as THREE.Mesh;
        const mat = m.material as THREE.MeshBasicMaterial;
        // Fade in/out at the ends so packets don't pop.
        mat.opacity = active ? Math.sin(p * Math.PI) * 0.9 : 0;
      });
    }

    // Very slow, shallow breathing on the core.
    if (coreMatRef.current) {
      const pulse = reduceMotion
        ? 0
        : Math.sin(state.clock.getElapsedTime() * 1.6) * 0.05;
      coreMatRef.current.opacity = active ? 0.5 + pulse : 0.12;
    }
  });

  return (
    <group>
      <line>
        <bufferGeometry ref={coreRef}>
          <bufferAttribute
            attach="attributes-position"
            args={[new Float32Array([0, 0, 0, 0, 0, 1]), 3]}
          />
        </bufferGeometry>
        <lineBasicMaterial
          ref={coreMatRef}
          color={color}
          transparent
          opacity={0.5}
          depthWrite={false}
        />
      </line>

      <mesh ref={envelopeRef}>
        <cylinderGeometry args={[0.035, 0.035, 1, 8, 1, true]} />
        <meshBasicMaterial
          color={color}
          transparent
          opacity={active ? 0.07 : 0.02}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      <group ref={packetsRef}>
        {Array.from({ length: PACKETS }).map((_, i) => (
          <mesh key={i}>
            <sphereGeometry args={[0.055, 8, 8]} />
            <meshBasicMaterial
              color={color}
              transparent
              opacity={0}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
        ))}
      </group>
    </group>
  );
}
