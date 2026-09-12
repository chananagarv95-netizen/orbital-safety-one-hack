/**
 * Orbital Safety — orbital trajectories.
 *
 * Genuine 3D curves, so they foreshorten, pass behind Earth and read as
 * planes in space when the camera moves. Two things separate these from the
 * usual glowing-tube treatment:
 *
 *   DEPTH FADE  The half of each track nearer the camera is drawn brighter
 *               than the half behind Earth. That single cue is most of what
 *               makes a tangle of ellipses resolve into distinct planes.
 *   DASHING     Done in the shader from a precomputed arc-length attribute,
 *               so dashes stay uniform without a second material type and
 *               without `computeLineDistances` fighting the depth fade.
 *
 * Geometry here is chosen for spatial legibility at screen scale. These are
 * scene units, not kilometres, and none of it is presented as measured data.
 */

import * as THREE from 'three';

const ORBIT_VERT = /* glsl */ `
  attribute float aDist;
  attribute float aSide;
  attribute vec3 aNext;
  uniform vec2 uResolution;
  uniform float uWidthPx;
  varying float vDist;
  varying float vSide;
  varying float vDepth;

  void main() {
    vDist = aDist;
    vSide = aSide;

    vec4 mvHere = modelViewMatrix * vec4(position, 1.0);
    vec4 mvNext = modelViewMatrix * vec4(aNext, 1.0);
    vDepth = -mvHere.z;

    vec4 clipHere = projectionMatrix * mvHere;
    vec4 clipNext = projectionMatrix * mvNext;

    // Expand the curve into a ribbon of constant PIXEL width, offsetting
    // perpendicular to its own screen-space direction. A gl.LINES primitive is
    // always exactly one target pixel wide with binary coverage, which is what
    // makes it crawl; a ribbon has real coverage the fragment shader can feather.
    vec2 screenHere = (clipHere.xy / clipHere.w) * uResolution;
    vec2 screenNext = (clipNext.xy / clipNext.w) * uResolution;
    vec2 dir = screenNext - screenHere;
    float len = length(dir);
    dir = len > 0.0001 ? dir / len : vec2(1.0, 0.0);
    vec2 normal = vec2(-dir.y, dir.x);

    clipHere.xy += (normal * aSide * uWidthPx * 0.5 / uResolution) * clipHere.w;
    gl_Position = clipHere;
  }
`;

const ORBIT_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uDashed;
  uniform float uDash;
  uniform float uGap;
  uniform float uCamDist;   // camera -> Earth centre
  uniform float uSpan;      // characteristic radius of this track
  uniform float uEmphasis;
  varying float vDist;
  varying float vSide;
  varying float vDepth;

  void main() {
    // Dash coverage, feathered rather than clipped. A hard discard at the
    // dash boundary is binary, so the end of every dash snaps from one pixel
    // to the next as the camera moves — the same crawl the ribbon fixes along
    // the track's width, but along its length. The feather is ~6% of a dash,
    // which is about one pixel at working distance and invisible.
    float dashCov = 1.0;
    if (uDashed > 0.5) {
      float m = mod(vDist, uDash + uGap);
      float fw = uDash * 0.06;
      dashCov = smoothstep(0.0, fw, m) * (1.0 - smoothstep(uDash - fw, uDash, m));
      if (dashCov < 0.004) discard;
    }
    // Near half bright, far half receding. uSpan normalises the fade so a
    // large track and a small one read with the same amount of depth.
    float f = clamp((uCamDist - vDepth) / max(uSpan, 1.0), -1.0, 1.0);
    float depthGain = mix(0.30, 1.0, f * 0.5 + 0.5);
    // Feather the ribbon edges. This is the coverage the hardware could not
    // give a one-pixel line, and it is what stops the track crawling as the
    // camera moves.
    float cov = 1.0 - smoothstep(0.30, 1.0, abs(vSide));
    gl_FragColor = vec4(uColor * depthGain * uEmphasis, uOpacity * depthGain * uEmphasis * cov * dashCov);
  }
`;

/** Position on a track. Elliptical in-plane, then tilted by its Euler set. */
export function orbitPoint(angle, config, out = new THREE.Vector3()) {
  out.set(
    Math.cos(angle) * config.a,
    Math.sin(angle) * (config.y || 0),
    Math.sin(angle) * config.b,
  );
  return out.applyEuler(new THREE.Euler(
    config.euler[0], config.euler[1], config.euler[2], 'XYZ',
  ));
}

export function createOrbit(config) {
  const start = config.start == null ? 0 : config.start;
  const end = config.end == null ? Math.PI * 2 : config.end;
  const closed = config.end == null;
  const segments = closed ? 360 : 220;

  const points = [];
  for (let i = 0; i <= segments; i++) {
    points.push(orbitPoint(start + (end - start) * (i / segments), config));
  }

  // Two vertices per curve point, offset to either side in the vertex shader.
  const n = segments + 1;
  const pos = new Float32Array(n * 2 * 3);
  const nxt = new Float32Array(n * 2 * 3);
  const side = new Float32Array(n * 2);
  const dist = new Float32Array(n * 2);
  let acc = 0;
  for (let i = 0; i < n; i++) {
    const p = points[i];
    // The neighbour used to derive the screen-space direction; the last point
    // of a closed track borrows the first so the seam stays continuous.
    const nb = points[i + 1] || (closed ? points[1] : points[i - 1]);
    if (i > 0) acc += p.distanceTo(points[i - 1]);
    for (let k = 0; k < 2; k++) {
      const v = i * 2 + k;
      pos[v * 3] = p.x; pos[v * 3 + 1] = p.y; pos[v * 3 + 2] = p.z;
      nxt[v * 3] = nb.x; nxt[v * 3 + 1] = nb.y; nxt[v * 3 + 2] = nb.z;
      side[v] = k === 0 ? -1 : 1;
      dist[v] = acc;
    }
  }
  const index = [];
  for (let i = 0; i < n - 1; i++) {
    const a = i * 2;
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aNext', new THREE.BufferAttribute(nxt, 3));
  geo.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
  geo.setAttribute('aDist', new THREE.BufferAttribute(dist, 1));
  geo.setIndex(index);

  const uniforms = {
    uColor: { value: new THREE.Color(config.color) },
    uOpacity: { value: config.opacity },
    uDashed: { value: config.dash ? 1 : 0 },
    uDash: { value: config.dashSize || 9 },
    uGap: { value: config.gapSize || 7 },
    uCamDist: { value: 1200 },
    uSpan: { value: Math.max(config.a, config.b) },
    uEmphasis: { value: 1 },
    uResolution: { value: new THREE.Vector2(1920, 1080) },
    uWidthPx: { value: 2.6 },
  };

  const line = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    vertexShader: ORBIT_VERT,
    fragmentShader: ORBIT_FRAG,
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  }));
  line.frustumCulled = false;

  return { object: line, uniforms, config, points };
}
