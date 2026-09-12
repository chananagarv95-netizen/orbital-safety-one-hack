"use client";

/**
 * The Sun as an actual 3D body: a shaded sphere with a slowly churning
 * granulation surface, a corona shell, and additive glow falloff — plus the
 * scene's key light emitted from its real position.
 *
 * Deliberately kept small in angular size and placed far away, so it reads
 * as a distant star lighting the scene rather than a decorative orange
 * disc in the corner.
 */

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import GlowSprite from "@/components/three/GlowSprite";

const vertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  void main() {
    vUv = uv;
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Cheap fbm granulation — enough to break up a flat disc at the small
// on-screen size this body actually occupies.
const fragment = /* glsl */ `
  uniform float time;
  varying vec2 vUv;
  varying vec3 vNormal;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.0; a *= 0.5; }
    return v;
  }

  void main() {
    vec2 p = vUv * 8.0;
    p.x += time * 0.03;
    float n = fbm(p);

    vec3 core = vec3(1.0, 0.93, 0.72);
    vec3 mid  = vec3(1.0, 0.62, 0.18);
    vec3 deep = vec3(0.85, 0.28, 0.05);

    vec3 col = mix(deep, mid, smoothstep(0.25, 0.62, n));
    col = mix(col, core, smoothstep(0.58, 0.9, n));

    // Limb darkening, so the sphere reads as a body rather than a sticker.
    float limb = pow(max(dot(vNormal, vec3(0.0, 0.0, 1.0)), 0.0), 0.42);
    col *= 0.55 + 0.65 * limb;

    gl_FragColor = vec4(col, 1.0);
  }
`;

export default function StarSun({
  radius = 1,
  reduceMotion = false,
}: {
  radius?: number;
  reduceMotion?: boolean;
}) {
  const uniforms = useMemo(() => ({ time: { value: 0 } }), []);
  const coronaRef = useRef<THREE.Mesh>(null);

  useFrame((state) => {
    if (reduceMotion) return;
    const t = state.clock.getElapsedTime();
    uniforms.time.value = t;
    if (coronaRef.current) {
      const pulse = 1 + Math.sin(t * 0.35) * 0.015;
      coronaRef.current.scale.setScalar(pulse);
    }
  });

  return (
    <group>
      <mesh>
        <sphereGeometry args={[radius, 48, 48]} />
        <shaderMaterial vertexShader={vertex} fragmentShader={fragment} uniforms={uniforms} />
      </mesh>

      {/* Inner corona shell */}
      <mesh ref={coronaRef}>
        <sphereGeometry args={[radius * 1.35, 32, 32]} />
        <meshBasicMaterial
          color="#ff8a2b"
          transparent
          opacity={0.2}
          blending={THREE.AdditiveBlending}
          side={THREE.BackSide}
          depthWrite={false}
        />
      </mesh>

      {/* Broad, soft falloff — the part that actually sells "distant star" */}
      <GlowSprite color="#ffb055" size={radius * 9} opacity={0.42} />
      <GlowSprite color="#fff0d0" size={radius * 3.4} opacity={0.7} />

      {/* Key light for the whole scene, emitted from the Sun's real position */}
      <pointLight color="#fff1dd" intensity={2.6} distance={0} decay={0} />
    </group>
  );
}
