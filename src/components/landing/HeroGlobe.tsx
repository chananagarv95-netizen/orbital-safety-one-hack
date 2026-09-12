"use client";

/**
 * Landing hero — the Orbital Safety world, in one frame.
 *
 * ILLUSTRATION, NOT AN ANALYSIS. Every orbit here comes from fixed parameters
 * in this file. No backend call is made, no result is implied, and the page
 * states this beneath the copy. Real trajectories appear only in Mission
 * Control, where they come from the backend scene payload.
 *
 * The composition is chosen so the problem reads in about five seconds: a
 * tracked spacecraft on one orbit, a debris object on a crossing orbit, the
 * region where the two paths converge marked as a conjunction, and an
 * avoidance track peeling away from the nominal one. The scene uses the same
 * Earth, star and label primitives as Mission Control so the two feel like one
 * product.
 */

import { Suspense, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Line, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import PlanetEarth from "@/components/three/PlanetEarth";
import StarField from "@/components/three/StarField";
import StarSun from "@/components/three/StarSun";
import SpatialLabel from "@/components/three/SpatialLabel";
import GlowSprite from "@/components/three/GlowSprite";

useGLTF.setDecoderPath("/draco/");

const EARTH_R = 1;
const SUN_DIR = new THREE.Vector3(1, 0.36, -0.5).normalize();
const SUN_POS = SUN_DIR.clone().multiplyScalar(70);

const TRACKED_COLOR = "#35e0ff";
const DEBRIS_COLOR = "#ff8c42";
const AVOID_COLOR = "#00ff88";
const EVENT_COLOR = "#ff2d55";

/** Illustrative orbits — fixed geometry, not a computed result. */
const TRACKED = { radius: 1.42, inclination: 0.36, phase: 0.0 };
const DEBRIS = { radius: 1.44, inclination: -0.72, phase: 0.62 };
/** The avoidance track: same orbit, slightly raised — an illustration of intent. */
const AVOIDED = { radius: 1.5, inclination: 0.36, phase: 0.0 };

function ringPoints(radius: number, inclination: number, phase: number, n = 220) {
  const m = new THREE.Matrix4()
    .makeRotationZ(inclination)
    .multiply(new THREE.Matrix4().makeRotationY(phase));
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius).applyMatrix4(m));
  }
  return pts;
}

/** A body that rides its orbit, carrying a model when one is available. */
function OrbitingBody({
  points,
  color,
  label,
  sub,
  speed,
  startAt,
  model,
  size,
  labelOffset,
}: {
  points: THREE.Vector3[];
  color: string;
  label: string;
  sub: string;
  speed: number;
  startAt: number;
  model?: string;
  size: number;
  /** Kept explicit so the two bodies and the event marker never collide. */
  labelOffset: number;
}) {
  const group = useRef<THREE.Group>(null);
  const spin = useRef<THREE.Group>(null);
  const t = useRef(startAt);

  useFrame((_, delta) => {
    t.current = (t.current + delta * speed) % 1;
    const f = t.current * (points.length - 1);
    const i = Math.floor(f);
    group.current?.position.lerpVectors(points[i], points[Math.min(i + 1, points.length - 1)], f - i);
    if (spin.current) spin.current.rotation.y += delta * 0.4;
  });

  return (
    <group ref={group}>
      <group ref={spin}>
        {model ? (
          <Suspense fallback={<Fallback color={color} size={size} />}>
            <HeroModel url={model} size={size} />
          </Suspense>
        ) : (
          <Fallback color={color} size={size} />
        )}
      </group>
      <GlowSprite color={color} size={size * 3.4} opacity={0.5} />
      <group position={[0, labelOffset, 0]}>
        <SpatialLabel text={label} sub={sub} color={color} />
      </group>
    </group>
  );
}

function HeroModel({ url, size }: { url: string; size: number }) {
  const { scene } = useGLTF(url);
  const normalised = useMemo(() => {
    const clone = scene.clone(true);
    const box = new THREE.Box3().setFromObject(clone);
    const span = Math.max(...box.getSize(new THREE.Vector3()).toArray()) || 1;
    const centre = box.getCenter(new THREE.Vector3());
    // Earth is radius 1 — the body must stay clearly subordinate to it.
    return { clone, scale: (size * 2.4) / span, centre };
  }, [scene, size]);
  return (
    <group
      scale={normalised.scale}
      position={[
        -normalised.centre.x * normalised.scale,
        -normalised.centre.y * normalised.scale,
        -normalised.centre.z * normalised.scale,
      ]}
    >
      <primitive object={normalised.clone} />
    </group>
  );
}

function Fallback({ color, size }: { color: string; size: number }) {
  return (
    <mesh>
      <octahedronGeometry args={[size, 0]} />
      <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.4} />
    </mesh>
  );
}

/** The conjunction: a pulsing ring where the two illustrative paths converge. */
function ConjunctionRegion({ at }: { at: THREE.Vector3 }) {
  const ring = useRef<THREE.Mesh>(null);
  useFrame((state) => {
    if (!ring.current) return;
    const p = 1 + 0.22 * Math.sin(state.clock.getElapsedTime() * 2);
    ring.current.scale.setScalar(p);
    (ring.current.material as THREE.MeshBasicMaterial).opacity = 0.3 + 0.2 * (2 - p);
  });
  return (
    <group position={[at.x, at.y, at.z]}>
      <mesh ref={ring}>
        <ringGeometry args={[0.075, 0.09, 48]} />
        <meshBasicMaterial
          color={EVENT_COLOR}
          transparent
          opacity={0.4}
          side={THREE.DoubleSide}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
      <GlowSprite color={EVENT_COLOR} size={0.34} opacity={0.55} />
      <group position={[0, 0.29, 0]}>
        <SpatialLabel text="CONJUNCTION" sub="closest approach" color={EVENT_COLOR} />
      </group>
    </group>
  );
}

function Scene() {
  const world = useRef<THREE.Group>(null);

  const tracked = useMemo(() => ringPoints(TRACKED.radius, TRACKED.inclination, TRACKED.phase), []);
  const debris = useMemo(() => ringPoints(DEBRIS.radius, DEBRIS.inclination, DEBRIS.phase), []);
  const avoided = useMemo(() => ringPoints(AVOIDED.radius, AVOIDED.inclination, AVOIDED.phase), []);

  // Where the two illustrative paths visually converge — found geometrically
  // from the drawn curves, so the marker always sits on the crossing.
  const crossing = useMemo(() => {
    let best = tracked[0];
    let bestD = Infinity;
    for (const a of tracked) {
      for (const b of debris) {
        const d = a.distanceToSquared(b);
        if (d < bestD) {
          bestD = d;
          best = a;
        }
      }
    }
    return best.clone();
  }, [tracked, debris]);

  useFrame((_, delta) => {
    if (world.current) world.current.rotation.y += delta * 0.03;
  });

  return (
    <>
      <ambientLight intensity={0.17} color="#8ea6c8" />
      <hemisphereLight args={["#5b8fd6", "#0a0f1c", 0.24]} />
      <directionalLight position={[SUN_POS.x, SUN_POS.y, SUN_POS.z]} intensity={2.4} color="#fff2dc" />

      <StarField count={5200} innerRadius={28} outerRadius={95} />
      <group position={[SUN_POS.x, SUN_POS.y, SUN_POS.z]}>
        <StarSun radius={2.1} />
      </group>

      {/* Composition is anchored right of centre: the copy occupies the left
          third, and an orbiting body must never drift under it. */}
      <group position={[0.34, 0, 0]}>
      <group ref={world}>
        <PlanetEarth radius={EARTH_R} sunPosition={SUN_POS} />

        <Line points={tracked} color={TRACKED_COLOR} lineWidth={2} transparent opacity={0.75} />
        <Line
          points={debris}
          color={DEBRIS_COLOR}
          lineWidth={1.2}
          transparent
          opacity={0.6}
          dashed
          dashScale={26}
        />
        <Line
          points={avoided}
          color={AVOID_COLOR}
          lineWidth={1.8}
          transparent
          opacity={0.55}
          dashed
          dashScale={9}
        />

        <ConjunctionRegion at={crossing} />

        <OrbitingBody
          points={tracked}
          color={TRACKED_COLOR}
          label="TRACKED SPACECRAFT"
          sub="under analysis"
          speed={0.035}
          startAt={0.42}
          model="/models/hubble.glb"
          size={0.05}
          labelOffset={0.17}
        />
        <OrbitingBody
          points={debris}
          color={DEBRIS_COLOR}
          label="SECONDARY OBJECT"
          sub="conjuncting"
          speed={0.042}
          startAt={0.08}
          model="/models/asteroid_bennu.glb"
          size={0.038}
          labelOffset={0.13}
        />
      </group>
      </group>
    </>
  );
}

export default function HeroGlobe() {
  return (
    <Canvas
      camera={{ position: [0, 1.0, 3.75], fov: 40, near: 0.1, far: 400 }}
      dpr={[1, 1.75]}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.16;
      }}
    >
      <Suspense fallback={null}>
        <Scene />
      </Suspense>
    </Canvas>
  );
}

useGLTF.preload("/models/hubble.glb");
useGLTF.preload("/models/asteroid_bennu.glb");
