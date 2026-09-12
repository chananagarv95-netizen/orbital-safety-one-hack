"use client";

/**
 * The hero spacecraft: NASA's Lunar Laser Communications Demonstration
 * (LLCD) — an actual optical/laser space-communications terminal, which is
 * why it was chosen over a generic or fictional satellite. Self-hosted GLB,
 * Draco-compressed. Source, license, and evaluation are documented in
 * OPTITRACK_UI_SPEC.md.
 *
 * Purely a contextual visual — carries no simulation state.
 */

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import GlowSprite from "@/components/three/GlowSprite";
import SpatialLabel from "@/components/three/SpatialLabel";

useGLTF.setDecoderPath("/draco/");

const MODEL_URL = "/models/llcd.glb";
const TARGET_SPAN = 5.2; // world units for the model's longest bounding-box axis

export default function SpacecraftModel({
  position = [0, 0, 0] as [number, number, number],
  rotationSpeed = 0.02,
  driftSpeed = 0.015,
  reduceMotion = false,
  linkTarget,
}: {
  position?: [number, number, number];
  rotationSpeed?: number;
  driftSpeed?: number;
  reduceMotion?: boolean;
  linkTarget?: THREE.Vector3;
}) {
  const { scene } = useGLTF(MODEL_URL);
  const outerRef = useRef<THREE.Group>(null);
  const spinRef = useRef<THREE.Group>(null);
  const beamRef = useRef<THREE.BufferGeometry>(null);
  const beamMatRef = useRef<THREE.LineBasicMaterial>(null);
  const terminalRef = useRef<THREE.Group>(null);

  const normalized = useMemo(() => {
    const clone = scene.clone(true);
    const box = new THREE.Box3().setFromObject(clone);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const span = Math.max(size.x, size.y, size.z);
    const scale = span > 0 ? TARGET_SPAN / span : 1;
    clone.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = false;
        obj.receiveShadow = false;
      }
    });
    return { clone, scale, center };
  }, [scene]);

  useEffect(() => {
    return () => {
      normalized.clone.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose?.();
        }
      });
    };
  }, [normalized]);

  const tmpOuterWorld = useMemo(() => new THREE.Vector3(), []);
  const tmpBeaconWorld = useMemo(() => new THREE.Vector3(), []);

  useFrame((state) => {
    const spin = spinRef.current;
    if (spin && !reduceMotion) {
      spin.rotation.y += rotationSpeed * 0.016;
      spin.rotation.z = Math.sin(state.clock.getElapsedTime() * 0.05) * 0.06;
    }

    const outer = outerRef.current;
    if (outer) {
      const t = reduceMotion ? 0 : state.clock.getElapsedTime() * driftSpeed;
      outer.position.x = position[0] + Math.sin(t) * 0.6;
      outer.position.y = position[1] + Math.cos(t * 0.7) * 0.35;
      outer.position.z = position[2];
    }

    const beam = beamRef.current;
    const terminal = terminalRef.current;
    if (beam && terminal && outer && linkTarget) {
      // The line is a translation-only sibling of the rotating spacecraft
      // group, so both endpoints must be expressed in that shared local
      // space (world position minus outer's world position) rather than
      // relative to the terminal's own rotated local frame.
      outer.getWorldPosition(tmpOuterWorld);
      terminal.getWorldPosition(tmpBeaconWorld);
      const arr = beam.attributes.position.array as Float32Array;
      arr[0] = tmpBeaconWorld.x - tmpOuterWorld.x;
      arr[1] = tmpBeaconWorld.y - tmpOuterWorld.y;
      arr[2] = tmpBeaconWorld.z - tmpOuterWorld.z;
      arr[3] = linkTarget.x - tmpOuterWorld.x;
      arr[4] = linkTarget.y - tmpOuterWorld.y;
      arr[5] = linkTarget.z - tmpOuterWorld.z;
      beam.attributes.position.needsUpdate = true;
    }

    // Slow, subtle intensity modulation — reads as an active data link
    // rather than a static decorative line. Never bright or saturated
    // enough to look like a weapon beam.
    if (beamMatRef.current) {
      const pulse = reduceMotion
        ? 0
        : Math.sin(state.clock.getElapsedTime() * 2.4) * 0.06;
      beamMatRef.current.opacity = 0.24 + pulse;
    }
  });

  return (
    <group ref={outerRef} position={position}>
      <group ref={spinRef} rotation={[0.32, 2.4, 0.1]}>
        <group
          scale={normalized.scale}
          position={[
            -normalized.center.x * normalized.scale,
            -normalized.center.y * normalized.scale,
            -normalized.center.z * normalized.scale,
          ]}
        >
          <primitive object={normalized.clone} />
        </group>

        {/* The onboard optical terminal, at the tip of the bus opposite the
            solar arrays — this is the transmitting end of the link; the
            BEACON label belongs to the receiving end, near the link target
            (see HeroScene.tsx). Position tuned to the LLCD model's own local
            space (pre-normalization), then carried by the same normalized
            transform via the parent group. */}
        <group
          ref={terminalRef}
          position={[
            -normalized.center.x * normalized.scale,
            (18.7 - normalized.center.y) * normalized.scale,
            -normalized.center.z * normalized.scale,
          ]}
        >
          <GlowSprite color="#00d4ff" size={0.5} opacity={0.9} />
          <pointLight color="#00d4ff" intensity={0.4} distance={1.5} />
        </group>
      </group>

      {/* Label stays upright — a sibling of the rotating/wobbling spinRef,
          not a child of it, so it doesn't tumble with the model. */}
      <SpatialLabel text="OPTICAL TERMINAL" color="#00d4ff" />

      {linkTarget && (
        <line>
          <bufferGeometry ref={beamRef}>
            <bufferAttribute
              attach="attributes-position"
              args={[new Float32Array([0, 0, 0, 0, 0, -1]), 3]}
            />
          </bufferGeometry>
          <lineBasicMaterial
            ref={beamMatRef}
            color="#00d4ff"
            transparent
            opacity={0.28}
          />
        </line>
      )}
    </group>
  );
}

useGLTF.preload(MODEL_URL);
