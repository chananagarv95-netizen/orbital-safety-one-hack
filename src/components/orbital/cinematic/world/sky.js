/**
 * Orbital Safety — the celestial background and the scene's reflection environment.
 *
 * Three parts:
 *
 *   MILKY WAY   A procedurally painted equirectangular sky, mapped to an
 *               inverted sphere. This is what supplies large-scale structure
 *               and dust lanes; a point cloud alone reads as scattered dots,
 *               never as a galaxy. One texture, one draw call.
 *   STARS       A single `THREE.Points` with a magnitude distribution taken
 *               from a power law, so the sky is mostly faint pinpricks and
 *               only a handful of stars carry real weight. Bloom does the
 *               work of making those few look bright — the shader does not
 *               fake it by over-driving alpha.
 *   ENVIRONMENT A tiny PMREM-filtered probe: warm where the Sun is, dim blue
 *               where Earth is, black elsewhere. Without it every metal in
 *               the scene renders as a black solid.
 */

import * as THREE from 'three';

/** Equirectangular Milky Way. Band runs along v = 0.5; the sphere is tilted. */
function paintMilkyWay(rand) {
  const W = 2048;
  const H = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#000005';
  ctx.fillRect(0, 0, W, H);

  // Box-Muller, so the band's thickness falls off smoothly rather than
  // ending at a hard edge.
  const gauss = () => {
    const u = Math.max(1e-6, rand());
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
  };

  ctx.globalCompositeOperation = 'lighter';

  // Diffuse glow along the band. Density rises toward the galactic centre,
  // placed at u = 0.30, which gives the sky a bright lobe instead of an even
  // stripe.
  for (let i = 0; i < 2600; i++) {
    const skew = rand() < 0.45 ? 0.30 + gauss() * 0.10 : rand();
    const x = ((skew % 1) + 1) % 1 * W;
    const y = H * 0.5 + gauss() * H * 0.052;
    const centreBoost = Math.exp(-Math.pow((x / W - 0.30) / 0.17, 2));
    const r = 22 + rand() * 130 * (0.6 + centreBoost);
    const a = (0.009 + rand() * 0.022) * (0.55 + centreBoost * 0.9);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const warm = centreBoost > 0.55 && rand() < 0.5;
    g.addColorStop(0, warm ? `rgba(236,222,206,${a})` : `rgba(168,192,240,${a})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Unresolved star haze — the grain that keeps the band from looking like
  // airbrushed fog.
  //
  // Drawn as antialiased arcs, not as `fillRect(x, y, 1, 1)`. Single-pixel
  // rects snap to the texel grid, and once this texture is magnified across a
  // sky sphere those aligned pixels resolve into a visible lattice over the
  // whole background.
  for (let i = 0; i < 9000; i++) {
    const inBand = rand() < 0.72;
    const x = rand() * W;
    const y = inBand ? H * 0.5 + gauss() * H * 0.075 : rand() * H;
    if (y < 0 || y > H) continue;
    const a = Math.pow(rand(), 2.4) * 0.42;
    ctx.fillStyle = `rgba(222,232,255,${a})`;
    ctx.beginPath();
    ctx.arc(x, y, 0.7 + rand() * 1.6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Dark nebulae. Drawn opaquely over the glow, because interstellar dust
  // occludes — it does not subtract evenly.
  ctx.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 260; i++) {
    const x = rand() * W;
    const y = H * 0.5 + gauss() * H * 0.045;
    const rx = 24 + rand() * 190;
    const ry = 8 + rand() * 46;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rx);
    g.addColorStop(0, `rgba(0,0,4,${0.28 + rand() * 0.40})`);
    g.addColorStop(1, 'rgba(0,0,4,0)');
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((rand() - 0.5) * 0.7);
    ctx.scale(1, ry / rx);
    ctx.translate(-x, -y);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

const STAR_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute float aTwinkle;
  attribute vec3 aColor;
  uniform float uTime;
  uniform float uPixelRatio;
  varying vec3 vColor;
  varying float vGain;

  void main() {
    vColor = aColor;
    // Shallow scintillation on a minority of stars. aTwinkle is zero for most.
    vGain = 1.0 - aTwinkle * 0.34 * (0.5 + 0.5 * sin(uTime * 1.15 + aPhase));
    vec4 mv = modelViewMatrix * vec4(position, 1.0);

    // A point smaller than about two pixels covers a single fragment with
    // binary coverage, so under sub-pixel camera motion it snaps between
    // pixels instead of moving across them — the star field crawls.
    //
    // Hold a two-pixel floor and hand back exactly the brightness that the
    // extra area costs. Integrated output per star is unchanged, so the field
    // looks the same, but the fragment shader now has enough coverage to
    // render its falloff and the star translates smoothly.
    float want = clamp(aSize * uPixelRatio, 0.7, 6.5);
    float drawn = max(want, 2.0);
    vGain *= (want * want) / (drawn * drawn);

    gl_PointSize = drawn;
    gl_Position = projectionMatrix * mv;
  }
`;

const STAR_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vGain;
  void main() {
    vec2 d = gl_PointCoord - vec2(0.5);
    float r = length(d) * 2.0;
    float disc = 1.0 - smoothstep(0.30, 1.0, r);
    float core = 1.0 - smoothstep(0.0, 0.40, r);
    float a = (disc * 0.55 + core * 0.85) * vGain;
    if (a < 0.004) discard;
    gl_FragColor = vec4(vColor * vGain, a);
  }
`;

function buildStars(count, rand, shellRadius) {
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const size = new Float32Array(count);
  const phase = new Float32Array(count);
  const twinkle = new Float32Array(count);

  const bandNormal = new THREE.Vector3(0.36, 0.84, -0.41).normalize();
  const toBand = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0), bandNormal,
  );
  const v = new THREE.Vector3();

  for (let i = 0; i < count; i++) {
    // A third of the field concentrates toward the galactic plane, matching
    // the painted band, so point stars and sky texture agree.
    const inBand = rand() < 0.34;
    let u = rand() * 2 - 1;
    const theta = rand() * Math.PI * 2;
    if (inBand) u = (rand() - 0.5) * 0.30 * (0.35 + rand());

    const s = Math.sqrt(Math.max(0, 1 - u * u));
    v.set(s * Math.cos(theta), u, s * Math.sin(theta));
    if (inBand) v.applyQuaternion(toBand);

    // Randomised radii inside a thin shell give real parallax on camera moves
    // without letting any star fall inside the working volume.
    const r = shellRadius * (0.82 + rand() * 0.18);
    pos[i * 3] = v.x * r;
    pos[i * 3 + 1] = v.y * r;
    pos[i * 3 + 2] = v.z * r;

    // Steep power law: overwhelmingly faint, a rare few bright.
    const m = Math.pow(rand(), 4.2);
    size[i] = 0.85 + m * 4.6;

    const t = rand();
    let r0, g0, b0;
    if (t < 0.10)      { r0 = 1.00; g0 = 0.74; b0 = 0.52; } // K/M — amber
    else if (t < 0.24) { r0 = 1.00; g0 = 0.88; b0 = 0.72; } // G — warm white
    else if (t < 0.80) { r0 = 0.96; g0 = 0.97; b0 = 1.00; } // F/A — white
    else               { r0 = 0.72; g0 = 0.82; b0 = 1.00; } // B — blue-white

    const lum = 0.30 + 1.55 * m;
    col[i * 3] = r0 * lum;
    col[i * 3 + 1] = g0 * lum;
    col[i * 3 + 2] = b0 * lum;

    phase[i] = rand() * Math.PI * 2;
    twinkle[i] = rand() < 0.16 ? rand() : 0;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  geo.setAttribute('aTwinkle', new THREE.BufferAttribute(twinkle, 1));
  return geo;
}

export function createSky({ rand, radius, pixelRatio }) {
  const group = new THREE.Group();

  const milkyWay = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.16, 96, 48),
    new THREE.MeshBasicMaterial({
      map: paintMilkyWay(rand),
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    }),
  );
  milkyWay.material.color = new THREE.Color(0.20, 0.24, 0.34);
  milkyWay.rotation.set(0.42, 1.15, 0.58);
  milkyWay.renderOrder = -2;
  group.add(milkyWay);

  const starUniforms = {
    uTime: { value: 0 },
    uPixelRatio: { value: pixelRatio },
  };
  const stars = new THREE.Points(
    buildStars(13000, rand, radius),
    new THREE.ShaderMaterial({
      vertexShader: STAR_VERT,
      fragmentShader: STAR_FRAG,
      uniforms: starUniforms,
      transparent: true,
      depthWrite: false,
      // Depth-tested: stars sit 8000+ units out, so without this they draw
      // straight over the front of Earth in the transparent pass.
      depthTest: true,
      blending: THREE.AdditiveBlending,
    }),
  );
  stars.renderOrder = -1;
  stars.frustumCulled = false;
  group.add(stars);

  return {
    group,
    update(elapsed) {
      starUniforms.uTime.value = elapsed;
    },
  };
}

/**
 * A cheap reflection probe. Metals need *something* to reflect; with no
 * environment they resolve to black and every antenna and bus in the scene
 * looks like matte plastic.
 */
export function createEnvironment(renderer, sunDir, earthDir) {
  const scene = new THREE.Scene();
  const uniforms = {
    uSunDir: { value: sunDir.clone().normalize() },
    uEarthDir: { value: earthDir.clone().normalize() },
  };
  const probe = new THREE.Mesh(
    new THREE.SphereGeometry(100, 32, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunDir;
        uniform vec3 uEarthDir;
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          vec3 c = vec3(0.004, 0.006, 0.012);
          float sun = max(dot(d, uSunDir), 0.0);
          c += vec3(1.0, 0.86, 0.66) * pow(sun, 220.0) * 26.0;   // the disc
          c += vec3(1.0, 0.72, 0.44) * pow(sun, 4.0) * 0.85;     // corona wash
          float earth = max(dot(d, uEarthDir), 0.0);
          c += vec3(0.26, 0.44, 0.80) * pow(earth, 2.6) * 1.05;  // earthshine
          gl_FragColor = vec4(c, 1.0);
        }
      `,
    }),
  );
  scene.add(probe);

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const target = pmrem.fromScene(scene, 0, 1, 400);
  pmrem.dispose();
  probe.geometry.dispose();
  probe.material.dispose();
  return target.texture;
}
