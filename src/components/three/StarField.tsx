"use client";

/**
 * Deep-space star field: one `THREE.Points` draw call, per-star size,
 * colour and twinkle phase baked into attributes.
 *
 * Distribution notes (why it doesn't look like sprinkled white dots):
 *  - Brightness follows a steep power law, so the overwhelming majority are
 *    faint pinpricks and only a handful are bright — the actual magnitude
 *    distribution of a real sky, rather than a uniform scatter.
 *  - Colour is drawn from a rough stellar-temperature spread (cool amber →
 *    white → hot blue-white), weighted toward white.
 *  - A subset is biased toward a great-circle band to suggest the galactic
 *    plane, giving the sky a density gradient instead of even coverage.
 *  - Stars sit at randomised radii, so camera movement produces real
 *    parallax between near and far stars.
 *  - Twinkle is per-star, slow, and shallow — it modulates a minority of
 *    stars at any moment rather than making the whole field sparkle.
 */

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

const vertex = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute float aTwinkle;
  attribute vec3 aColor;
  uniform float time;
  uniform float pixelRatio;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vColor = aColor;
    // Shallow, slow, per-star brightness modulation. aTwinkle is mostly ~0,
    // so only a minority of stars visibly vary.
    float tw = 1.0 - aTwinkle * 0.45 * (0.5 + 0.5 * sin(time * 0.8 + aPhase));
    vAlpha = tw;

    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    // Perspective-correct point size, clamped so distant stars stay sub-pixel
    // crisp and near ones never balloon.
    gl_PointSize = clamp(aSize * pixelRatio * (260.0 / -mv.z), 0.6, 5.5);
    gl_Position = projectionMatrix * mv;
  }
`;

const fragment = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    // Round, soft-edged point with a slight core hotspot.
    vec2 d = gl_PointCoord - vec2(0.5);
    float r = length(d) * 2.0;
    float disc = 1.0 - smoothstep(0.35, 1.0, r);
    float core = 1.0 - smoothstep(0.0, 0.45, r);
    float a = (disc * 0.75 + core * 0.6) * vAlpha;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor, a);
  }
`;

export default function StarField({
  count = 9000,
  innerRadius = 140,
  outerRadius = 520,
  reduceMotion = false,
}: {
  count?: number;
  innerRadius?: number;
  outerRadius?: number;
  reduceMotion?: boolean;
}) {
  const matRef = useRef<THREE.ShaderMaterial>(null);

  const { positions, colors, sizes, phases, twinkles } = useMemo(() => {
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const twinkles = new Float32Array(count);

    // Galactic-plane normal — an arbitrary but fixed tilt so the band reads
    // as a plane crossing the sky rather than aligning with the scene axes.
    const bandNormal = new THREE.Vector3(0.32, 0.86, -0.4).normalize();
    const tmp = new THREE.Vector3();

    for (let i = 0; i < count; i++) {
      // ~38% of stars cluster toward the galactic band.
      const inBand = Math.random() < 0.38;

      // Uniform direction on the sphere.
      let u = Math.random() * 2 - 1;
      const theta = Math.random() * Math.PI * 2;

      if (inBand) {
        // Pull the latitude toward the band plane (u ≈ 0 relative to the
        // band normal) with a soft, randomised falloff.
        u = (Math.random() - 0.5) * 0.34 * (0.4 + Math.random());
      }

      const s = Math.sqrt(Math.max(0, 1 - u * u));
      tmp.set(s * Math.cos(theta), u, s * Math.sin(theta));

      if (inBand) {
        // Rotate the band-local vector so its pole matches bandNormal.
        const q = new THREE.Quaternion().setFromUnitVectors(
          new THREE.Vector3(0, 1, 0),
          bandNormal,
        );
        tmp.applyQuaternion(q);
      }

      const radius = innerRadius + Math.random() * (outerRadius - innerRadius);
      positions[i * 3] = tmp.x * radius;
      positions[i * 3 + 1] = tmp.y * radius;
      positions[i * 3 + 2] = tmp.z * radius;

      // Steep power law: most stars faint, a few notably bright.
      const m = Math.pow(Math.random(), 5.0);
      const size = 0.55 + m * 3.4;
      sizes[i] = size;

      // Stellar colour spread, weighted toward white.
      const t = Math.random();
      let r: number, g: number, b: number;
      if (t < 0.12) {
        r = 1.0; g = 0.78; b = 0.58;          // cool amber
      } else if (t < 0.24) {
        r = 1.0; g = 0.9; b = 0.76;           // warm white
      } else if (t < 0.82) {
        r = 0.95; g = 0.96; b = 1.0;          // white
      } else {
        r = 0.74; g = 0.83; b = 1.0;          // blue-white
      }
      // Faint stars also read slightly dimmer in colour.
      const dim = 0.55 + 0.45 * m;
      colors[i * 3] = r * dim;
      colors[i * 3 + 1] = g * dim;
      colors[i * 3 + 2] = b * dim;

      phases[i] = Math.random() * Math.PI * 2;
      // Only ~18% of stars twinkle at all, and then only slightly.
      twinkles[i] = Math.random() < 0.18 ? Math.random() : 0;
    }

    return { positions, colors, sizes, phases, twinkles };
  }, [count, innerRadius, outerRadius]);

  const uniforms = useMemo(
    () => ({
      time: { value: 0 },
      pixelRatio: {
        value: typeof window !== "undefined" ? Math.min(window.devicePixelRatio, 2) : 1,
      },
    }),
    [],
  );

  useFrame((state) => {
    if (reduceMotion) return;
    uniforms.time.value = state.clock.getElapsedTime();
  });

  return (
    <points frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-aColor" args={[colors, 3]} />
        <bufferAttribute attach="attributes-aSize" args={[sizes, 1]} />
        <bufferAttribute attach="attributes-aPhase" args={[phases, 1]} />
        <bufferAttribute attach="attributes-aTwinkle" args={[twinkles, 1]} />
      </bufferGeometry>
      <shaderMaterial
        ref={matRef}
        vertexShader={vertex}
        fragmentShader={fragment}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}
