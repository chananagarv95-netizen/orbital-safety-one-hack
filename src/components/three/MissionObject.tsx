"use client";

/**
 * One selectable object in the mission scene.
 *
 * Loads a GLB (or renders supplied children for procedural craft),
 * auto-normalises it from its own bounding box so assets authored at wildly
 * different scales all land at a predictable size, rides its configured
 * orbit, and reports its live world position upward each frame so the
 * optical link and camera focus can track it.
 */

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import SpatialLabel from "@/components/three/SpatialLabel";
import {
  MissionObjectConfig,
  ORBITS,
  orbitPoint,
} from "@/components/three/missionConfig";

useGLTF.setDecoderPath("/draco/");

function GlbBody({ url, span }: { url: string; span: number }) {
  const { scene } = useGLTF(url);

  const { object, scale, center } = useMemo(() => {
    const clone = scene.clone(true);
    const box = new THREE.Box3().setFromObject(clone);
    const size = box.getSize(new THREE.Vector3());
    const c = box.getCenter(new THREE.Vector3());
    const longest = Math.max(size.x, size.y, size.z);
    return { object: clone, scale: longest > 0 ? span / longest : 1, center: c };
  }, [scene, span]);

  return (
    <group scale={scale} position={[-center.x * scale, -center.y * scale, -center.z * scale]}>
      <primitive object={object} />
    </group>
  );
}

export default function MissionObject({
  config,
  selected,
  hovered,
  onSelect,
  onHover,
  onPosition,
  showLabel = true,
  reduceMotion = false,
  children,
}: {
  config: MissionObjectConfig;
  selected: boolean;
  hovered: boolean;
  onSelect: (id: MissionObjectConfig["id"]) => void;
  onHover: (id: MissionObjectConfig["id"] | null) => void;
  onPosition?: (id: MissionObjectConfig["id"], pos: THREE.Vector3) => void;
  showLabel?: boolean;
  reduceMotion?: boolean;
  children?: React.ReactNode;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const spinRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const orbit = useMemo(
    () => ORBITS.find((o) => o.id === config.orbit) ?? null,
    [config.orbit],
  );
  const tmp = useMemo(() => new THREE.Vector3(), []);
  const world = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    if (!orbit && config.fixed && groupRef.current) {
      groupRef.current.position.set(...config.fixed);
    }
  }, [orbit, config.fixed]);

  useFrame((state, delta) => {
    const g = groupRef.current;
    if (!g) return;

    if (orbit) {
      const t = reduceMotion
        ? config.phase
        : state.clock.getElapsedTime() * orbit.rate + config.phase;
      orbitPoint(orbit, t, tmp);
      g.position.copy(tmp);

      // Face along the direction of travel — a craft on a track should not
      // be flying sideways.
      if (!reduceMotion) {
        orbitPoint(orbit, t + 0.02, world);
        g.lookAt(world);
      }
    }

    if (!reduceMotion && spinRef.current) {
      spinRef.current.rotation.y += delta * 0.12;
    }

    if (ringRef.current) {
      ringRef.current.lookAt(state.camera.position);
    }

    if (onPosition) {
      g.getWorldPosition(world);
      onPosition(config.id, world);
    }
  });

  const emphasised = selected || hovered;

  return (
    <group ref={groupRef}>
      <group
        onClick={(e) => {
          e.stopPropagation();
          onSelect(config.id);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          onHover(config.id);
        }}
        onPointerOut={() => onHover(null)}
      >
        {/* Invisible, generous hit target — the craft themselves are small
            on screen and fiddly to click directly. */}
        <mesh visible={false}>
          <sphereGeometry args={[config.span * 0.9, 8, 8]} />
          <meshBasicMaterial />
        </mesh>

        <group ref={spinRef}>
          {config.model ? (
            <GlbBody url={config.model} span={config.span} />
          ) : (
            children
          )}
        </group>
      </group>

      {/* Selection reticle — billboarded ring, only when relevant */}
      {emphasised && (
        <mesh ref={ringRef}>
          <ringGeometry args={[config.span * 0.85, config.span * 0.9, 48]} />
          <meshBasicMaterial
            color={config.accent}
            transparent
            opacity={selected ? 0.85 : 0.4}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
      )}

      {showLabel && (
        <group position={[0, config.span * 0.75, 0]}>
          <SpatialLabel
            text={config.name}
            sub={config.subtitle}
            color={config.accent}
            dim={!emphasised}
            onClick={() => onSelect(config.id)}
          />
        </group>
      )}
    </group>
  );
}
