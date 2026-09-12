/**
 * Ambient types for the plain-JavaScript cinematic world factories.
 * These modules are inherited verbatim from the scene engine and are
 * deliberately not rewritten in TypeScript; this declares the surface the
 * React wrappers actually use.
 */
declare module "*/cinematic/world/earth.js" {
  import type * as THREE from "three";
  export function createEarth(opts: {
    radius: number;
    loadTexture: (path: string, options?: { srgb?: boolean }) => THREE.Texture;
    sharedUniforms: {
      uSunDir: { value: THREE.Vector3 };
      uCamPos: { value: THREE.Vector3 };
    };
  }): {
    group: THREE.Group;
    radius: number;
    occluderRadius: number;
    update: (dt: number) => void;
  };
}

declare module "*/cinematic/world/sky.js" {
  import type * as THREE from "three";
  export function createSky(opts: {
    rand: () => number;
    radius: number;
    pixelRatio: number;
  }): { group: THREE.Group; update: (elapsed: number) => void };
}
