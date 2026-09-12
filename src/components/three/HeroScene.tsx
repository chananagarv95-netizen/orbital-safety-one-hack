"use client";

/**
 * Cinematic hero background telling one visual story: Earth (context) →
 * spacecraft (the moving mobile platform) → its onboard optical beacon →
 * the link back to Earth. Nothing here reads from or drives the tracking
 * simulation — it is purely atmospheric.
 *
 * Layered at different speeds for parallax: stars (near-static), Sun
 * (near-static, distant), Earth (slow self-rotation, inherited from
 * EarthModel), spacecraft (slow orbital drift + rotation), optical beam
 * (instant, since light is instant).
 */

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Stars } from "@react-three/drei";
import * as THREE from "three";
import EarthModel from "@/components/three/EarthModel";
import SpacecraftModel from "@/components/three/SpacecraftModel";
import GlowSprite from "@/components/three/GlowSprite";
import SpatialLabel from "@/components/three/SpatialLabel";
import OrbitPath from "@/components/three/OrbitPath";

// EarthModel's shader bakes a fixed sunDirection of roughly (+X, +Y, +Z), so
// Earth must sit where the camera views that hemisphere (camera-to-Earth
// vector needs a positive-X component) or its lit side faces away from us.
const EARTH_POSITION: [number, number, number] = [-6.5, -6.2, -5];
const SUN_POSITION: [number, number, number] = [10.5, 4.2, -16];
// Right side, clear of the centred wordmark column, close enough to read
// its engineering detail.
const SPACECRAFT_POSITION: [number, number, number] = [5.9, 2.1, -3];
// A point on Earth's near limb (offset from EARTH_POSITION toward the
// camera/spacecraft, just outside the rendered sphere) — the receiving end
// of the optical link. Deliberately not Earth's exact center, so the beam
// terminates at a visible point on the planet's edge rather than
// disappearing into its middle.
const BEACON_POSITION: [number, number, number] = [-2.9, -2.6, 3.2];
const EARTH_LABEL_ANCHOR: [number, number, number] = [-4.4, -0.8, 1.8];

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return reduced;
}

function FallbackEarth() {
  return (
    <group position={EARTH_POSITION} scale={4.4}>
      <mesh>
        <sphereGeometry args={[2, 24, 24]} />
        <meshStandardMaterial color="#123a7a" />
      </mesh>
    </group>
  );
}

/**
 * Camera rig: a short, auto-completing "settle" from a slightly wider,
 * rotated establishing framing into the resting composition, then a slow,
 * BOUNDED oscillating orbit around the look-at point (not a continuous
 * revolution) plus pointer-driven parallax layered on top.
 *
 * The orbit is deliberately bounded (a sine sweep, not `t * speed`) rather
 * than a full continuous rotation: the spacecraft/Earth positions below were
 * tuned against real screenshots — the spacecraft clear of the wordmark,
 * Earth on the specific side of camera that `EarthModel`'s fixed light
 * direction requires (see the note above `EARTH_POSITION`). An unbounded
 * orbit would eventually rotate the camera across both of those
 * constraints; a small bounded sweep reads as cinematic drift without ever
 * leaving the composition that was actually verified to work.
 *
 * Entirely disabled (camera holds the resting pose) under reduced motion.
 */
function CameraRig({ reduceMotion }: { reduceMotion: boolean }) {
  const { camera, pointer } = useThree();
  const lookAt = useMemo(() => new THREE.Vector3(-0.4, 0, 0), []);
  const restPos = useMemo(() => new THREE.Vector3(0, 0.4, 10), []);
  const introFrom = useMemo(() => new THREE.Vector3(1.6, 1.6, 12.5), []);
  const introDuration = 2.2;
  const orbitMaxAngle = 0.16; // radians, ~9° either side — a sweep, not a revolution
  const orbitSpeed = 0.05;

  useEffect(() => {
    if (reduceMotion) {
      camera.position.copy(restPos);
    } else {
      camera.position.copy(introFrom);
    }
  }, [camera, reduceMotion, restPos, introFrom]);

  useFrame((state) => {
    const t = state.clock.getElapsedTime();
    const introP = reduceMotion ? 1 : Math.min(1, t / introDuration);
    const eased = 1 - Math.pow(1 - introP, 3);

    let orbited = restPos;
    if (!reduceMotion) {
      const angle = Math.sin(t * orbitSpeed) * orbitMaxAngle;
      const rel = restPos.clone().sub(lookAt);
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      orbited = new THREE.Vector3(
        rel.x * cosA - rel.z * sinA,
        rel.y,
        rel.x * sinA + rel.z * cosA,
      ).add(lookAt);
    }

    const base = introFrom.clone().lerp(orbited, eased);

    if (!reduceMotion) {
      const drift = Math.min(1, t / 1.5);
      base.y += Math.cos(t * 0.035) * 0.08 * drift;
      // Pointer parallax — subtle, capped, layered on top of drift.
      base.x += pointer.x * 0.3 * drift;
      base.y += pointer.y * 0.16 * drift;
    }

    camera.position.lerp(base, reduceMotion ? 1 : 0.06);
    camera.lookAt(lookAt);
  });

  return null;
}

export default function HeroScene() {
  const reduceMotion = useReducedMotion();
  const linkTarget = useMemo(() => new THREE.Vector3(...BEACON_POSITION), []);

  return (
    <Canvas
      camera={{ position: [0, 0.4, 10], fov: 50 }}
      gl={{ antialias: true, alpha: true }}
      dpr={[1, 1.75]}
      style={{ width: "100%", height: "100%" }}
    >
      <ambientLight intensity={0.2} />
      {/* Rim light, aligned with the Sun's screen position, backlighting
          Earth and the spacecraft for a cinematic edge highlight. */}
      <directionalLight
        position={SUN_POSITION}
        intensity={0.9}
        color="#fff3d6"
      />
      {/* Key/fill light roughly from the camera's side, so the spacecraft's
          camera-facing surfaces — its actual engineering detail — read
          clearly instead of silhouetting against the rim light alone. */}
      <directionalLight
        position={[2, 3, 12]}
        intensity={0.75}
        color="#e8effc"
      />
      <directionalLight
        position={[-8, 2, -4]}
        intensity={0.08}
        color="#3a6fff"
      />
      <Stars
        radius={110}
        depth={70}
        count={2600}
        factor={4}
        saturation={0}
        fade
        speed={reduceMotion ? 0 : 0.3}
      />

      {/* Sun — distant light source, upper-right, mostly off-scene. */}
      <group position={SUN_POSITION}>
        <GlowSprite color="#ffd9a0" size={7.5} opacity={0.55} />
        <GlowSprite color="#fff6e0" size={3} opacity={0.9} />
      </group>

      <SpacecraftModel
        position={SPACECRAFT_POSITION}
        reduceMotion={reduceMotion}
        linkTarget={linkTarget}
      />

      {/* Presentation-only spatial context around the spacecraft's own
          drift — not simulation output. */}
      <OrbitPath
        center={SPACECRAFT_POSITION}
        radiusX={2.6}
        radiusZ={1.4}
        tilt={0.1}
        speed={0.025}
        reduceMotion={reduceMotion}
      />

      {/* Earth — large, low, bleeding off the bottom edge. Isolated in its
          own Suspense so a slow texture fetch can never blank the rest of
          the scene. */}
      <Suspense fallback={<FallbackEarth />}>
        <group position={EARTH_POSITION} scale={4.4}>
          <EarthModel scale={1} />
        </group>
      </Suspense>

      <group position={EARTH_LABEL_ANCHOR}>
        <SpatialLabel text="EARTH" dim />
      </group>

      {/* Beacon — the receiving end of the optical link, on Earth's near
          limb. */}
      <group position={BEACON_POSITION}>
        <GlowSprite color="#00d4ff" size={0.35} opacity={0.85} />
        <SpatialLabel text="BEACON" color="#00d4ff" />
      </group>

      <CameraRig reduceMotion={reduceMotion} />
    </Canvas>
  );
}
