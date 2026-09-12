"use client";

/**
 * Landing hero visual — DECORATIVE.
 *
 * This is an illustration of what the system analyses, not an analysis. The
 * orbits here are drawn from fixed parameters in this file; no backend call is
 * made and no result is implied. The page labels it as an illustration, and
 * the only numbers shown next to it are the ones the engine reports about
 * itself (version, loaded object count) — never an orbital result.
 *
 * Real analysis output appears exclusively in Mission Control, where it comes
 * from the backend scene payload.
 */

import { Suspense, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import * as THREE from "three";
import PlanetEarth from "@/components/three/PlanetEarth";
import StarField from "@/components/three/StarField";

const EARTH_R = 1;
const SUN_POS = new THREE.Vector3(1, 0.34, -0.55).normalize().multiplyScalar(60);

/** Illustrative orbits. Fixed geometry, not a computed result. */
const ORBITS = [
  { radius: 1.34, inclination: 0.92, phase: 0.0, color: "#35e0ff", width: 2.0, dashed: false },
  { radius: 1.41, inclination: -0.55, phase: 1.9, color: "#ff8c42", width: 1.2, dashed: true },
  { radius: 1.72, inclination: 0.38, phase: 3.1, color: "#4d7cff", width: 1.0, dashed: false },
];

function ringPoints(radius: number, inclination: number, phase: number) {
  const pts: THREE.Vector3[] = [];
  const m = new THREE.Matrix4()
    .makeRotationZ(inclination)
    .multiply(new THREE.Matrix4().makeRotationY(phase));
  for (let i = 0; i <= 180; i++) {
    const a = (i / 180) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius).applyMatrix4(m));
  }
  return pts;
}

function Orbit({
  radius,
  inclination,
  phase,
  color,
  width,
  dashed,
  speed,
  startAt,
}: (typeof ORBITS)[number] & { speed: number; startAt: number }) {
  const pts = useMemo(() => ringPoints(radius, inclination, phase), [radius, inclination, phase]);
  const dotRef = useRef<THREE.Mesh>(null);
  // Deterministic start offset — render must stay pure, and a fixed spread
  // separates the three markers just as well as randomness would.
  const t = useRef(startAt);

  useFrame((_, delta) => {
    if (!dotRef.current) return;
    t.current = (t.current + delta * speed) % 1;
    const f = t.current * (pts.length - 1);
    const i = Math.floor(f);
    dotRef.current.position.lerpVectors(pts[i], pts[Math.min(i + 1, pts.length - 1)], f - i);
  });

  return (
    <group>
      <Line
        points={pts}
        color={color}
        lineWidth={width}
        transparent
        opacity={0.55}
        dashed={dashed}
        dashScale={dashed ? 22 : undefined}
      />
      <mesh ref={dotRef}>
        <sphereGeometry args={[0.021, 10, 10]} />
        <meshBasicMaterial color={color} />
      </mesh>
    </group>
  );
}

function Scene() {
  const group = useRef<THREE.Group>(null);
  useFrame((_, delta) => {
    if (group.current) group.current.rotation.y += delta * 0.035;
  });

  return (
    <>
      <ambientLight intensity={0.16} color="#8ea6c8" />
      <directionalLight position={[SUN_POS.x, SUN_POS.y, SUN_POS.z]} intensity={2.2} color="#fff2dc" />
      <StarField count={2600} innerRadius={26} outerRadius={80} />
      <group ref={group}>
        <PlanetEarth radius={EARTH_R} sunPosition={SUN_POS} />
        {ORBITS.map((o, i) => (
          <Orbit key={i} {...o} speed={0.035 + i * 0.012} startAt={i * 0.37} />
        ))}
      </group>
    </>
  );
}

export default function HeroGlobe() {
  return (
    <Canvas
      camera={{ position: [0, 1.15, 3.5], fov: 42, near: 0.1, far: 400 }}
      dpr={[1, 1.75]}
      gl={{
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
        toneMapping: THREE.ACESFilmicToneMapping,
      }}
    >
      <Suspense fallback={null}>
        <Scene />
      </Suspense>
    </Canvas>
  );
}
