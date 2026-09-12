"use client";

/**
 * The physical body of an orbital object.
 *
 * Real geometry rather than a primitive: the tracked spacecraft uses the
 * Hubble model (a recognisable operational spacecraft silhouette — bus, solar
 * arrays, aperture), and the secondary object uses the Bennu model, whose
 * irregular rock silhouette reads immediately as a debris/uncontrolled target.
 * Both ship with this repository and are Draco-compressed; the loader
 * normalises each model by its bounding box so the two are scaled from one
 * number regardless of their source units.
 *
 * SCALE HONESTY: real objects are metres across and would be far below one
 * pixel at any usable orbital camera distance. These models are SYMBOLS, sized
 * from the camera distance so they stay legible, and the viewport caption says
 * so. Their POSITIONS are the backend's, exactly.
 *
 * Falls back to a procedural silhouette if a model cannot be loaded, so the
 * scene degrades rather than disappearing.
 */

import { Suspense, useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import type { RoleStyle } from "../semantics";
import type { TrackRole } from "../useSceneGeometry";

useGLTF.setDecoderPath("/draco/");

/** Which shipped model represents each orbital-safety role. */
const MODEL_FOR_ROLE: Partial<Record<TrackRole, string>> = {
  tracked: "/models/hubble.glb",
  secondary: "/models/asteroid_bennu.glb",
};

export default function OrbitalBody({
  position,
  style,
  role,
  sizeKm,
  reduceMotion = false,
  emphasised = false,
}: {
  position: THREE.Vector3;
  style: RoleStyle;
  role: TrackRole;
  sizeKm: number;
  reduceMotion?: boolean;
  emphasised?: boolean;
}) {
  const url = MODEL_FOR_ROLE[role];
  return (
    <group position={[position.x, position.y, position.z]}>
      {/* Rim glow keeps the body findable against Earth's lit side without a
          postprocessing bloom pass. */}
      <mesh scale={emphasised ? 3.4 : 2.6}>
        <sphereGeometry args={[sizeKm, 12, 12]} />
        <meshBasicMaterial
          color={style.color}
          transparent
          opacity={emphasised ? 0.16 : 0.1}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {url ? (
        <Suspense fallback={<Procedural style={style} role={role} sizeKm={sizeKm} />}>
          <LoadedModel url={url} sizeKm={sizeKm} reduceMotion={reduceMotion} tint={style.color} />
        </Suspense>
      ) : (
        <Procedural style={style} role={role} sizeKm={sizeKm} />
      )}
    </group>
  );
}

/* ---- GLB path ---- */

function LoadedModel({
  url,
  sizeKm,
  reduceMotion,
  tint,
}: {
  url: string;
  sizeKm: number;
  reduceMotion: boolean;
  tint: string;
}) {
  const { scene } = useGLTF(url);
  const spin = useRef<THREE.Group>(null);

  // Normalise by bounding box so one number controls apparent size, whatever
  // units the source model was authored in.
  const normalised = useMemo(() => {
    const clone = scene.clone(true);
    const box = new THREE.Box3().setFromObject(clone);
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    const span = Math.max(size.x, size.y, size.z) || 1;
    clone.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = false;
        obj.receiveShadow = false;
      }
    });
    // Target span is a multiple of the symbol size so models and the fallback
    // read at the same visual weight.
    return { clone, scale: (sizeKm * 4.2) / span, centre };
  }, [scene, sizeKm]);

  useEffect(() => {
    const { clone } = normalised;
    return () => {
      clone.traverse((obj) => {
        if (obj instanceof THREE.Mesh) obj.geometry?.dispose?.();
      });
    };
  }, [normalised]);

  useFrame((_, delta) => {
    if (reduceMotion || !spin.current) return;
    spin.current.rotation.y += delta * 0.18;
  });

  return (
    <group ref={spin} rotation={[0.3, 0.8, 0.08]}>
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
      {/* A small emissive accent in the object's own class colour, so class is
          still readable when the model is only a few pixels across. */}
      <mesh>
        <sphereGeometry args={[sizeKm * 0.34, 10, 10]} />
        <meshBasicMaterial color={tint} transparent opacity={0.85} />
      </mesh>
    </group>
  );
}

/* ---- procedural fallback ---- */

function Procedural({
  style,
  role,
  sizeKm,
}: {
  style: RoleStyle;
  role: TrackRole;
  sizeKm: number;
}) {
  const spin = useRef<THREE.Mesh>(null);
  useFrame((_, delta) => {
    if (!spin.current) return;
    spin.current.rotation.y += delta * 0.5;
    spin.current.rotation.x += delta * 0.2;
  });
  return (
    <mesh ref={spin}>
      {role === "secondary" ? (
        <dodecahedronGeometry args={[sizeKm, 0]} />
      ) : role === "post-maneuver" ? (
        <torusGeometry args={[sizeKm, sizeKm * 0.28, 8, 20]} />
      ) : (
        <octahedronGeometry args={[sizeKm, 0]} />
      )}
      <meshStandardMaterial
        color={style.color}
        emissive={style.color}
        emissiveIntensity={1.5}
        roughness={0.4}
        metalness={0.15}
      />
    </mesh>
  );
}

useGLTF.preload("/models/hubble.glb");
useGLTF.preload("/models/asteroid_bennu.glb");
