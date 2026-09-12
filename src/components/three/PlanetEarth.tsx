"use client";

/**
 * Photoreal-ish Earth for the mission scene.
 *
 * Replaces the older `EarthModel.tsx` (kept, still used by the small
 * operational-context panel) for the main scene. Three real improvements
 * over that one:
 *
 *  1. Night side shows city lights, day side shows surface — blended across
 *     a soft terminator, instead of a flat clamp to 0.25 ambient.
 *  2. A separate, slightly larger cloud shell rotating at its own rate.
 *  3. `sunDirection` is a UNIFORM driven from the scene's actual Sun
 *     position, not a hardcoded constant. The old model baked its light
 *     direction, which forced the whole composition to be arranged around
 *     it; this one can be lit from wherever the Sun actually is.
 *
 * Textures are the standard three.js example planet set (self-hosted under
 * /public/textures). Purely visual — no simulation coupling.
 */

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useTexture } from "@react-three/drei";
import * as THREE from "three";

const surfaceVertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  void main() {
    vUv = uv;
    vNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const surfaceFragment = /* glsl */ `
  uniform sampler2D dayMap;
  uniform sampler2D nightMap;
  uniform sampler2D specMap;
  uniform vec3 sunDirection;
  varying vec2 vUv;
  varying vec3 vNormal;

  void main() {
    vec3 n = normalize(vNormal);
    float lambert = dot(n, normalize(sunDirection));

    // Soft terminator: day fades to night across a few degrees rather than
    // a hard edge, which is what makes the day/night boundary read as a
    // planet rather than a lit hemisphere.
    float dayAmount = smoothstep(-0.12, 0.28, lambert);

    vec3 day = texture2D(dayMap, vUv).rgb;
    vec3 night = texture2D(nightMap, vUv).rgb;
    day = pow(day, vec3(0.92));
    float ocean = texture2D(specMap, vUv).r;

    // Slight specular sheen on water, only near the sub-solar point.
    float spec = pow(max(lambert, 0.0), 12.0) * ocean * 0.35;

    // Lift saturation slightly — raw albedo reads washed-out once tone
    // mapping is applied.
    float lum = dot(day, vec3(0.299, 0.587, 0.114));
    day = mix(vec3(lum), day, 1.25);

    vec3 lit = day * (0.05 + 1.85 * dayAmount) + vec3(spec);
    // City lights only where it is genuinely dark.
    vec3 lights = night * pow(1.0 - dayAmount, 2.0) * 1.7;

    gl_FragColor = vec4(lit + lights, 1.0);
    #include <colorspace_fragment>
  }
`;

const atmosphereVertex = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vWorld;
  void main() {
    vNormal = normalize(mat3(modelMatrix) * normal);
    vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const atmosphereFragment = /* glsl */ `
  uniform vec3 sunDirection;
  uniform vec3 cameraPos;
  varying vec3 vNormal;
  varying vec3 vWorld;

  void main() {
    vec3 n = normalize(vNormal);
    vec3 viewDir = normalize(cameraPos - vWorld);
    // Fresnel: thickest at the limb, invisible face-on.
    float rim = pow(1.0 - abs(dot(n, viewDir)), 3.0);
    // Only glow where the atmosphere is actually catching sunlight.
    float sunAmount = smoothstep(-0.45, 0.45, dot(n, normalize(sunDirection)));
    vec3 col = mix(vec3(0.12, 0.28, 0.7), vec3(0.42, 0.68, 1.0), sunAmount);
    gl_FragColor = vec4(col, rim * (0.28 + 0.85 * sunAmount));
  }
`;

export default function PlanetEarth({
  radius = 1,
  sunPosition,
  reduceMotion = false,
}: {
  radius?: number;
  sunPosition: THREE.Vector3;
  reduceMotion?: boolean;
}) {
  const [dayMap, nightMap, specMap, cloudMap] = useTexture([
    "/textures/earth_atmos_2048.jpg",
    "/textures/earth_lights_2048.png",
    "/textures/earth_specular_2048.jpg",
    "/textures/earth_clouds_1024.png",
  ]);

  const surfaceRef = useRef<THREE.Mesh>(null);
  const cloudRef = useRef<THREE.Mesh>(null);
  const atmoRef = useRef<THREE.Mesh>(null);

  const surfaceUniforms = useMemo(
    () => ({
      dayMap: { value: dayMap },
      nightMap: { value: nightMap },
      specMap: { value: specMap },
      sunDirection: { value: new THREE.Vector3(1, 0, 0) },
    }),
    [dayMap, nightMap, specMap],
  );

  const atmoUniforms = useMemo(
    () => ({
      sunDirection: { value: new THREE.Vector3(1, 0, 0) },
      cameraPos: { value: new THREE.Vector3() },
    }),
    [],
  );

  useFrame((state, delta) => {
    // Sun direction is recomputed from the Sun's real scene position each
    // frame, so the terminator always agrees with the actual lighting.
    const group = surfaceRef.current;
    if (group) {
      const world = group.getWorldPosition(new THREE.Vector3());
      const dir = sunPosition.clone().sub(world).normalize();
      surfaceUniforms.sunDirection.value.copy(dir);
      atmoUniforms.sunDirection.value.copy(dir);
    }
    atmoUniforms.cameraPos.value.copy(state.camera.position);

    if (!reduceMotion) {
      if (surfaceRef.current) surfaceRef.current.rotation.y += delta * 0.012;
      // Clouds drift slightly faster than the surface.
      if (cloudRef.current) cloudRef.current.rotation.y += delta * 0.016;
    }
  });

  return (
    <group>
      <mesh ref={surfaceRef}>
        <sphereGeometry args={[radius, 96, 96]} />
        <shaderMaterial
          vertexShader={surfaceVertex}
          fragmentShader={surfaceFragment}
          uniforms={surfaceUniforms}
        />
      </mesh>

      <mesh ref={cloudRef}>
        <sphereGeometry args={[radius * 1.012, 64, 64]} />
        <meshStandardMaterial
          map={cloudMap}
          alphaMap={cloudMap}
          transparent
          opacity={0.42}
          depthWrite={false}
        />
      </mesh>

      <mesh ref={atmoRef} scale={1.055}>
        <sphereGeometry args={[radius, 64, 64]} />
        <shaderMaterial
          vertexShader={atmosphereVertex}
          fragmentShader={atmosphereFragment}
          uniforms={atmoUniforms}
          blending={THREE.AdditiveBlending}
          side={THREE.BackSide}
          transparent
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}
