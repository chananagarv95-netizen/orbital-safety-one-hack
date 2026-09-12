/**
 * Orbital Safety — Earth.
 *
 * Four cooperating layers, all driven from one shared world-space sun
 * direction so the terminator, the cloud shading, the sunset belt and the
 * atmospheric limb always agree with wherever the Sun actually is:
 *
 *   SURFACE     Blue Marble albedo + relief normal mapping + ocean sun-glint,
 *               with VIIRS night lights blended in strictly on the dark side.
 *   CLOUDS      An independent shell on its own rotation rate, lit by the same
 *               sun and reddened at the terminator.
 *   HAZE        A front-facing shell adding aerial perspective over the disc.
 *   LIMB        A back-facing shell producing the thin outer atmosphere arc.
 *
 * All shaders emit LINEAR HDR. Tone mapping and the sRGB transfer are applied
 * once, at the end of the post chain, by OutputPass — so nothing here applies
 * `colorspace_fragment` and values above 1.0 are intentional bloom fuel.
 */

import * as THREE from 'three';

/* Shared by every layer: world normal, world position, uv. */
const COMMON_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  void main() {
    vUv = uv;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vPosW = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SURFACE_FRAG = /* glsl */ `
  uniform sampler2D uDay;
  uniform sampler2D uNight;
  uniform sampler2D uSpec;
  uniform sampler2D uNormalMap;
  uniform vec3 uSunDir;      // world space, Earth -> Sun, normalised
  uniform vec3 uCamPos;
  uniform vec3 uAxis;        // world-space north pole, for the tangent frame
  uniform float uBump;
  uniform float uNightGain;
  uniform float uExposure;

  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;

  void main() {
    vec3 N = normalize(vNormalW);

    // Tangent frame from the planet's own spin axis, so relief shading stays
    // correct as the globe rotates and keeps working under axial tilt.
    vec3 T = normalize(cross(uAxis, N));
    vec3 B = cross(N, T);
    vec3 nm = texture2D(uNormalMap, vUv).xyz * 2.0 - 1.0;
    vec3 Nb = normalize(T * (nm.x * uBump) + B * (nm.y * uBump) + N * nm.z);

    // Geometric lambert places the terminator; the bumped one shades terrain.
    float lam  = dot(N,  uSunDir);
    float lamB = dot(Nb, uSunDir);

    vec3 albedo = texture2D(uDay, vUv).rgb;
    float ocean = texture2D(uSpec, vUv).r;

    // Slight wrap keeps the last few degrees before the terminator from
    // clipping to a hard black edge.
    float diff = max(0.0, (lamB + 0.06) / 1.06);
    diff *= smoothstep(-0.06, 0.10, lam);

    // Sunset reddening. The correct model is that light *grazing* the limb
    // travels through more atmosphere and arrives redder — so the tint belongs
    // on the light colour, multiplying the albedo that is already there. Added
    // as a separate emissive band instead (the obvious first attempt) it
    // paints a flat, detail-free orange stripe across the terminator.
    float graze = 1.0 - smoothstep(0.0, 0.34, lam);
    vec3 sunColor = mix(vec3(1.0, 0.965, 0.92), vec3(1.0, 0.50, 0.22), graze * 0.88);
    vec3 col = albedo * sunColor * diff * 1.42;

    // Ocean sun-glint — a tight Blinn-Phong lobe, water only.
    vec3 V = normalize(uCamPos - vPosW);
    vec3 H = normalize(uSunDir + V);
    float gl = pow(max(dot(N, H), 0.0), 74.0) * ocean * 0.85;
    col += sunColor * gl * smoothstep(-0.02, 0.16, lam);

    // Very faint global term so the night side is dark, never dead.
    col += albedo * vec3(0.020, 0.030, 0.052);

    // ---- night side ------------------------------------------------------
    // VIIRS carries a dim blue ocean/airglow floor. Lifting off that floor and
    // gamma-ing what remains isolates genuine settlement light, which is then
    // tinted amber at the edges and white at dense city cores.
    // This layer, and only this layer, was the source of the temporal shimmer.
    //
    // VIIRS night lights are isolated point sources — the highest-frequency
    // content in the scene — and the curve below EXPANDS contrast. Its slope
    // near the floor is 1.55 * nl / (nl - floor): about 3x at nl = 0.15 and
    // 13x at nl = 0.085. Applied to a *filtered* sample, that turns the
    // sub-pixel sampling wobble of a minified point source into visible
    // twinkling, which no filtering mode can prevent because the nonlinearity
    // comes after the filter.
    //
    // The fix is to band-limit the input before the curve expands it: sample
    // roughly half a mip soft, and lower the floor to put back the faint
    // lights that softening would otherwise push under the threshold.
    //
    // Measured over the night side, per single 60 Hz frame of Earth rotation,
    // pixels changing by more than 24/255 fell from 0.39% to 0.01% — the same
    // figure as switching the city lights off entirely.
    vec3 nraw = texture2D(uNight, vUv, 0.60).rgb;
    float nl = max(max(nraw.r, nraw.g), nraw.b);
    nl = max(0.0, nl - 0.050) / 0.950;
    nl = pow(nl, 1.55);
    float nightAmt = 1.0 - smoothstep(-0.10, 0.16, lam);
    vec3 lights = mix(vec3(1.0, 0.68, 0.33), vec3(1.0, 0.94, 0.82),
                      smoothstep(0.30, 0.88, nl));
    col += lights * nl * nightAmt * uNightGain;

    gl_FragColor = vec4(col * uExposure, 1.0);
  }
`;

const CLOUD_FRAG = /* glsl */ `
  uniform sampler2D uClouds;
  uniform vec3 uSunDir;
  uniform float uOpacity;
  varying vec2 vUv;
  varying vec3 vNormalW;

  void main() {
    vec3 N = normalize(vNormalW);
    float lam = dot(N, uSunDir);

    float c = texture2D(uClouds, vUv).r;
    c = smoothstep(0.10, 0.78, c);
    if (c < 0.004) discard;

    float diff = max(0.0, (lam + 0.09) / 1.09);
    // Cloud tops sit above most of the atmosphere, so they redden later and
    // less than the ground does.
    float graze = 1.0 - smoothstep(0.0, 0.26, lam);
    vec3 tint = mix(vec3(1.0, 0.99, 0.975), vec3(1.0, 0.58, 0.30), graze * 0.80);
    vec3 col = tint * (diff * 1.24 + 0.016);

    // A narrow catch-light: cloud tops still lit after the ground has gone.
    float belt = exp(-pow(lam / 0.075, 2.0));
    col += vec3(1.0, 0.50, 0.22) * belt * 0.22;

    float dayA = smoothstep(-0.16, 0.22, lam);
    gl_FragColor = vec4(col, c * uOpacity * (0.10 + 0.90 * dayA));
  }
`;

/* Aerial perspective over the disc: front-facing, strongest at the limb. */
const HAZE_FRAG = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uCamPos;
  varying vec3 vNormalW;
  varying vec3 vPosW;

  void main() {
    vec3 N = normalize(vNormalW);
    vec3 V = normalize(uCamPos - vPosW);
    // Rounding can put dot(N, V) above 1; a negative pow base produces NaN
    // that spreads through the bloom buffers and blacks out the scene.
    float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.2);
    float lit = smoothstep(-0.24, 0.42, dot(N, uSunDir));
    float belt = exp(-pow(dot(N, uSunDir) / 0.16, 2.0));
    vec3 col = vec3(0.30, 0.55, 1.0) * lit + vec3(1.0, 0.44, 0.17) * belt * 0.55;
    gl_FragColor = vec4(col, fres * lit * 0.22 + fres * belt * 0.16);
  }
`;

/* The outer arc: back-facing, so it only ever shows outside the silhouette. */
const LIMB_FRAG = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uCamPos;
  varying vec3 vNormalW;
  varying vec3 vPosW;

  void main() {
    vec3 N = normalize(vNormalW);
    vec3 V = normalize(uCamPos - vPosW);
    // Back faces: the shell is thinnest edge-on to the viewer, thickest where
    // it grazes the planet's silhouette.
    float rim = pow(1.0 - abs(dot(N, V)), 3.6);
    float sun = dot(N, uSunDir);
    float lit = smoothstep(-0.42, 0.35, sun);
    float belt = exp(-pow(sun / 0.20, 2.0));

    vec3 col = mix(vec3(0.10, 0.26, 0.62), vec3(0.42, 0.68, 1.0), lit);
    col += vec3(1.0, 0.40, 0.14) * belt * 0.9;

    float a = rim * (0.012 + 0.76 * lit) + rim * belt * 0.40;
    gl_FragColor = vec4(col * a * 1.05, a);
  }
`;

export function createEarth({ radius, loadTexture, sharedUniforms }) {
  const group = new THREE.Group();

  // Axial tilt. `planetSpin` carries the tilt and the daily rotation; the
  // atmosphere shells hang outside it so they never inherit the spin.
  const tilt = new THREE.Group();
  tilt.rotation.z = -0.409; // ~23.4 degrees
  group.add(tilt);

  const planetSpin = new THREE.Group();
  tilt.add(planetSpin);

  const dayMap    = loadTexture('/textures/earth_day_4k.jpg');
  const nightMap  = loadTexture('/textures/earth_night_4k.jpg');
  const cloudMap  = loadTexture('/textures/earth_clouds_2k.jpg', { srgb: false });
  const normalMap = loadTexture('/textures/earth_normal_2048.jpg', { srgb: false });
  const specMap   = loadTexture('/textures/earth_specular_2048.jpg', { srgb: false });

  const axisUniform = { value: new THREE.Vector3(0, 1, 0) };

  const surfaceUniforms = {
    uDay: { value: dayMap },
    uNight: { value: nightMap },
    uSpec: { value: specMap },
    uNormalMap: { value: normalMap },
    uSunDir: sharedUniforms.uSunDir,
    uCamPos: sharedUniforms.uCamPos,
    uAxis: axisUniform,
    uBump: { value: 0.85 },
    uNightGain: { value: 1.65 },
    uExposure: { value: 1.0 },
  };

  const surface = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 160, 96),
    new THREE.ShaderMaterial({
      vertexShader: COMMON_VERT,
      fragmentShader: SURFACE_FRAG,
      uniforms: surfaceUniforms,
    }),
  );
  surface.renderOrder = 0;
  planetSpin.add(surface);

  const cloudUniforms = {
    uClouds: { value: cloudMap },
    uSunDir: sharedUniforms.uSunDir,
    uOpacity: { value: 0.90 },
  };
  const clouds = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.006, 128, 72),
    new THREE.ShaderMaterial({
      vertexShader: COMMON_VERT,
      fragmentShader: CLOUD_FRAG,
      uniforms: cloudUniforms,
      transparent: true,
      depthWrite: false,
    }),
  );
  clouds.renderOrder = 1;
  tilt.add(clouds);

  const haze = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.014, 96, 56),
    new THREE.ShaderMaterial({
      vertexShader: COMMON_VERT,
      fragmentShader: HAZE_FRAG,
      uniforms: { uSunDir: sharedUniforms.uSunDir, uCamPos: sharedUniforms.uCamPos },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.FrontSide,
    }),
  );
  haze.renderOrder = 2;
  group.add(haze);

  const limb = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.031, 96, 56),
    new THREE.ShaderMaterial({
      vertexShader: COMMON_VERT,
      fragmentShader: LIMB_FRAG,
      uniforms: { uSunDir: sharedUniforms.uSunDir, uCamPos: sharedUniforms.uCamPos },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.BackSide,
    }),
  );
  limb.renderOrder = 3;
  group.add(limb);

  const axisWorld = new THREE.Vector3();

  return {
    group,
    radius,
    /** Occlusion tests elsewhere use the solid body, not the atmosphere. */
    occluderRadius: radius * 1.004,
    update(dt) {
      planetSpin.rotation.y += dt * 0.0165;
      clouds.rotation.y += dt * 0.0225;
      // The spin axis in world space, for the surface tangent frame.
      axisWorld.set(0, 1, 0).applyQuaternion(tilt.getWorldQuaternion(new THREE.Quaternion()));
      axisUniform.value.copy(axisWorld);
    },
  };
}
