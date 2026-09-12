"use client";

/**
 * R3F wrappers around the cinematic scene's Earth and sky.
 *
 * Mission Control is backend-driven and lives in React Three Fiber, while the
 * high-quality Earth and star field are plain Three.js factories. These two
 * components bridge that gap so Mission Control renders the SAME planet and
 * SAME sky as the landing scene — a four-layer Earth (surface with day/night,
 * normal and specular maps; clouds; haze; lit limb) and a procedurally painted
 * Milky Way with a custom star shader — instead of a lesser stand-in.
 *
 * No geometry decisions happen here. The Earth is a planet; the orbital data
 * it sits inside still comes from the backend.
 */

import { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { createEarth } from "./cinematic/world/earth.js";
import { createSky } from "./cinematic/world/sky.js";

/** Uniforms both layers share; the scene updates them every frame. */
export interface WorldUniforms {
  uSunDir: { value: THREE.Vector3 };
  uCamPos: { value: THREE.Vector3 };
}

export function useWorldUniforms(sunDirection: THREE.Vector3): WorldUniforms {
  return useMemo(
    () => ({
      uSunDir: { value: sunDirection.clone().normalize() },
      uCamPos: { value: new THREE.Vector3() },
    }),
    [sunDirection],
  );
}

/** Deterministic PRNG so the star field is identical between reloads. */
function seededRandom(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function CinematicEarth({
  radius,
  uniforms,
  reduceMotion = false,
}: {
  radius: number;
  uniforms: WorldUniforms;
  reduceMotion?: boolean;
}) {
  const gl = useThree((s) => s.gl);

  const earth = useMemo(() => {
    const maxAniso = gl.capabilities.getMaxAnisotropy();
    const loader = new THREE.TextureLoader();
    const textures: THREE.Texture[] = [];
    const loadTexture = (path: string, options: { srgb?: boolean } = {}) => {
      const tex = loader.load(path);
      tex.anisotropy = maxAniso;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      if (options.srgb !== false) tex.colorSpace = THREE.SRGBColorSpace;
      textures.push(tex);
      return tex;
    };
    return { ...createEarth({ radius, loadTexture, sharedUniforms: uniforms }), textures };
  }, [gl, radius, uniforms]);

  useEffect(() => {
    const { group, textures } = earth;
    return () => {
      textures.forEach((t: THREE.Texture) => t.dispose());
      group.traverse((o: THREE.Object3D) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose?.();
      });
    };
  }, [earth]);

  useFrame((state, delta) => {
    uniforms.uCamPos.value.copy(state.camera.position);
    earth.update(reduceMotion ? 0 : Math.min(delta, 0.05));
  });

  return <primitive object={earth.group} />;
}

export function CinematicSky({
  radius,
  reduceMotion = false,
}: {
  radius: number;
  reduceMotion?: boolean;
}) {
  const gl = useThree((s) => s.gl);

  const sky = useMemo(
    () =>
      createSky({
        rand: seededRandom(20260913),
        radius,
        pixelRatio: gl.getPixelRatio(),
      }),
    [gl, radius],
  );

  useEffect(() => {
    const { group } = sky;
    return () => {
      group.traverse((o: THREE.Object3D) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose?.();
      });
    };
  }, [sky]);

  useFrame((state) => {
    sky.update(reduceMotion ? 0 : state.clock.getElapsedTime());
  });

  return <primitive object={sky.group} />;
}
