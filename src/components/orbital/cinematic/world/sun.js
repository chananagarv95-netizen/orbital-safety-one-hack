/**
 * Orbital Safety — the Sun.
 *
 * A real body rather than a sprite: a shaded sphere with convective
 * granulation and limb darkening, a chromospheric rim, a corona shell, and
 * two soft falloff sprites for the outer glow. It emits well above 1.0 in
 * linear space, so the bloom pass — not the geometry — is what makes it read
 * as blinding.
 *
 * Deliberately restrained: no lens flare, no starburst. It is a stellar
 * object lighting a scene, not a decorative orange disc.
 */

import * as THREE from 'three';

const SURFACE_VERT = /* glsl */ `
  varying vec3 vNormalV;
  varying vec3 vObj;
  void main() {
    vNormalV = normalize(normalMatrix * normal);
    vObj = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Granulation is evaluated in 3D on the object-space direction rather than in
 * UV, which avoids the pinching and seam that a 2D noise field shows at the
 * poles of a sphere.
 */
const SURFACE_FRAG = /* glsl */ `
  uniform float uTime;
  varying vec3 vNormalV;
  varying vec3 vObj;

  vec3 hash3(vec3 p) {
    p = vec3(dot(p, vec3(127.1, 311.7, 74.7)),
             dot(p, vec3(269.5, 183.3, 246.1)),
             dot(p, vec3(113.5, 271.9, 124.6)));
    return fract(sin(p) * 43758.5453123) * 2.0 - 1.0;
  }
  float gnoise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    vec3 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(dot(hash3(i + vec3(0,0,0)), f - vec3(0,0,0)),
                       dot(hash3(i + vec3(1,0,0)), f - vec3(1,0,0)), u.x),
                   mix(dot(hash3(i + vec3(0,1,0)), f - vec3(0,1,0)),
                       dot(hash3(i + vec3(1,1,0)), f - vec3(1,1,0)), u.x), u.y),
               mix(mix(dot(hash3(i + vec3(0,0,1)), f - vec3(0,0,1)),
                       dot(hash3(i + vec3(1,0,1)), f - vec3(1,0,1)), u.x),
                   mix(dot(hash3(i + vec3(0,1,1)), f - vec3(0,1,1)),
                       dot(hash3(i + vec3(1,1,1)), f - vec3(1,1,1)), u.x), u.y), u.z);
  }
  float fbm(vec3 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { v += a * gnoise(p); p *= 2.07; a *= 0.5; }
    return v * 0.5 + 0.5;
  }

  void main() {
    vec3 p = vObj * 7.0;
    float t = uTime * 0.035;
    // Two fields at different rates: the cells churn while the supergranular
    // pattern beneath them drifts more slowly.
    float n = fbm(p + vec3(0.0, t, 0.0));
    float m = fbm(p * 2.9 - vec3(t * 0.6, 0.0, t * 0.35));
    float g = n * 0.68 + m * 0.32;

    vec3 deep = vec3(0.75, 0.145, 0.020);
    vec3 mid  = vec3(1.30, 0.520, 0.075);
    vec3 hot  = vec3(1.85, 1.180, 0.560);
    vec3 col = mix(deep, mid, smoothstep(0.30, 0.60, g));
    col = mix(col, hot, smoothstep(0.56, 0.88, g));

    // Limb darkening — the edge of a star is dimmer and redder because you
    // are seeing higher, cooler photosphere.
    float mu = max(dot(normalize(vNormalV), vec3(0.0, 0.0, 1.0)), 0.0);
    float limb = 0.36 + 0.64 * pow(mu, 0.55);
    col *= limb;
    col = mix(col * vec3(1.0, 0.72, 0.46), col, smoothstep(0.0, 0.45, mu));

    gl_FragColor = vec4(col * 2.7, 1.0);
  }
`;

const CORONA_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
  uniform float uPower;
  uniform float uGain;
  varying vec3 vNormalV;
  varying vec3 vObj;
  void main() {
    float rim = pow(1.0 - abs(normalize(vNormalV).z), uPower);
    // Very slow azimuthal variation, so the corona is not a perfect annulus.
    float wob = 0.86 + 0.14 * sin(atan(vObj.y, vObj.x) * 4.0 + uTime * 0.16);
    gl_FragColor = vec4(uColor * rim * uGain * wob, rim * wob);
  }
`;

const GLOW_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const GLOW_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uPower;
  uniform float uGain;
  uniform float uCore;
  varying vec2 vUv;
  void main() {
    float r = length(vUv - 0.5) * 2.0;
    if (r >= 1.0) discard;
    float t = 1.0 - r;
    float f = pow(t, uPower) + uCore * pow(t, uPower * 7.0);
    gl_FragColor = vec4(uColor * f * uGain, f * uGain);
  }
`;

/**
 * Billboarded radial falloff, evaluated analytically.
 *
 * Deliberately not a canvas gradient on a sprite. The outer glow spans most of
 * the viewport, and at that magnification the dithering a browser applies to
 * a canvas gradient stops being invisible noise and resolves into a fine mesh
 * pattern across the whole background.
 */
function glowPlane(color, { power, gain, core = 0, size }) {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({
      vertexShader: GLOW_VERT,
      fragmentShader: GLOW_FRAG,
      uniforms: {
        uColor: { value: new THREE.Color(color) },
        uPower: { value: power },
        uGain: { value: gain },
        uCore: { value: core },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      // Depth-tested, so the corona and glare are occluded by the planet
      // instead of bleeding across its unlit face.
      depthTest: true,
    }),
  );
  mesh.scale.setScalar(size);
  mesh.renderOrder = -5;
  return mesh;
}

export function createSun({ radius, position }) {
  const group = new THREE.Group();
  group.position.copy(position);

  const uTime = { value: 0 };

  const photosphere = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 96, 64),
    new THREE.ShaderMaterial({
      vertexShader: SURFACE_VERT,
      fragmentShader: SURFACE_FRAG,
      uniforms: { uTime },
    }),
  );
  group.add(photosphere);

  // Chromosphere: a tight, hot rim hugging the disc.
  const chromosphere = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.035, 64, 40),
    new THREE.ShaderMaterial({
      vertexShader: SURFACE_VERT,
      fragmentShader: CORONA_FRAG,
      uniforms: {
        uTime,
        uColor: { value: new THREE.Color(1.0, 0.52, 0.16) },
        uPower: { value: 2.2 },
        uGain: { value: 2.6 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.BackSide,
    }),
  );
  group.add(chromosphere);

  // Corona: broad, faint, and cooler in colour toward the outside.
  const corona = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.9, 48, 32),
    new THREE.ShaderMaterial({
      vertexShader: SURFACE_VERT,
      fragmentShader: CORONA_FRAG,
      uniforms: {
        uTime,
        uColor: { value: new THREE.Color(1.0, 0.42, 0.12) },
        uPower: { value: 3.1 },
        uGain: { value: 0.55 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.BackSide,
    }),
  );
  group.add(corona);

  // Outer falloff. Three nested layers with long, low tails — this is the part
  // that reads as "a star lighting the frame" rather than a hot disc.
  const inner = glowPlane(0xffd9a0, { power: 2.9, gain: 1.05, core: 1.6, size: radius * 6.5 });
  group.add(inner);

  const outer = glowPlane(0xff9a44, { power: 3.0, gain: 0.34, core: 0.5, size: radius * 26 });
  group.add(outer);

  // Glare wash. Reaches into the upper right of the default frame while the
  // disc itself is still outside it. Very low amplitude by design: any more
  // and it stops reading as glare and starts reading as haze.
  const wash = glowPlane(0xffa257, { power: 2.8, gain: 0.055, core: 0.30, size: radius * 56 });
  group.add(wash);
  const glowLayers = [inner, outer, wash];

  // The Sun sits outside the default frustum, and its glow legitimately
  // reaches into frame from there. Without this every part of it is culled by
  // its own centre point and the corner goes black.
  group.traverse((o) => { o.frustumCulled = false; });

  const light = new THREE.DirectionalLight(0xfff0dc, 3.9);
  light.position.copy(position);

  return {
    group,
    light,
    update(elapsed, camera) {
      uTime.value = elapsed;
      photosphere.rotation.y = elapsed * 0.012;
      // The glow layers are flat quads, so they have to be turned to face the
      // camera every frame.
      if (camera) glowLayers.forEach((g) => g.quaternion.copy(camera.quaternion));
      // Barely-there breathing on the mid falloff. Any more and it pulses.
      outer.material.uniforms.uGain.value = 0.34 * (1 + Math.sin(elapsed * 0.31) * 0.06);
    },
  };
}
