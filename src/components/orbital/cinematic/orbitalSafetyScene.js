/**
 * Orbital Safety cinematic scene — a conjunction about to happen, rendered as
 * an aerospace digital twin.
 *
 * ADAPTED, NOT REWRITTEN. The rendering is inherited wholesale from this
 * project's existing cinematic scene engine: the four-layer Earth shader, the
 * procedurally painted Milky Way and star shader, the PMREM environment, the
 * tuned bloom chain, the damped camera rig and the DOM label layer are all
 * unchanged. What changed is what the world is ABOUT — the objects, the
 * orbits, the labels and the story they tell.
 *
 *   optical terminal  ->  primary tracked spacecraft
 *   asteroid          ->  orbital debris (secondary object)
 *   optical link      ->  relative-motion cue at closest approach
 *   LEO track         ->  primary orbit
 *   GEO track         ->  debris orbit
 *   transfer track    ->  post-maneuver avoidance trajectory
 *
 * ILLUSTRATIVE. Orbit radii, periods and phases here are chosen for spatial
 * legibility at screen scale — they are scene units, not kilometres, and
 * nothing here is surfaced as measured data. Real conjunction geometry comes
 * from the backend and is rendered in Mission Control.
 *
 * This module owns its renderer, camera, post chain and rAF loop, and exposes
 * the same imperative surface React has always driven it through:
 *
 *   createOrbitalSafetyScene(container, { onSelect, onHover })
 *     -> { setPerspective, setSimRate, zoomBy, getZoom, getSelection, dispose }
 *
 * Composition note. The Sun sits outside the default frame by construction,
 * not by oversight: a camera that sees the Sun is by definition looking at a
 * back-lit Earth, which would cost the continental detail, terminator and
 * city lights that are the planet's whole reason for being the hero. The
 * default view is therefore pitched at roughly ninety degrees of solar phase
 * — a cleanly half-lit Earth — with the Sun's glare washing the upper-right
 * corner. A short orbit right brings the star itself into frame.
 */

import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import { createEarth } from './world/earth.js';
import { createSky, createEnvironment } from './world/sky.js';
import { createSun } from './world/sun.js';
import { createOrbit, orbitPoint } from './world/orbits.js';
import { createOpticalLink } from './world/link.js';
import { createLabelLayer } from './world/labels.js';
// Only the two builders this scene needs. The crew vehicle, relay and ground
// receiver remain available in ./world/craft.js but belong to a different
// mission; instantiating them here would only dilute the hierarchy.
import { createTrackedSpacecraft, createSmallBody } from './world/craft.js';

/* ------------------------------------------------------------------ */
/* Composition constants                                               */
/* ------------------------------------------------------------------ */

const EARTH_RADIUS = 252;
const SKY_RADIUS = 9600;
const SUN_RADIUS = 300;
const SUN_DISTANCE = 9000;

/**
 * Default framing. `right`/`up` offset the look-at point inside the camera's
 * own frame. This product puts its copy down the LEFT third, so the offset is
 * negative — pushing Earth and the encounter into the clear right-hand side
 * rather than under the text. The slightly longer radius keeps the spacecraft,
 * the debris and the conjunction all inside that clear area at once.
 */
/**
 * Reference framing, restored verbatim. HOME is not merely the default camera:
 * `homeBasis` is derived from it, and SUN_DIR is derived from `homeBasis`, so
 * the solar geometry is expressed relative to THIS framing. Biasing HOME for
 * the copy column moved the Sun with it and carried it out of frame. The panel
 * offset now lives in the composition bias below, where it belongs.
 */
const HOME = { theta: 0.62, phi: 1.16, radius: 1200, right: 0.325, up: -0.035 };

/**
 * Solar geometry, expressed relative to the default camera rather than as raw
 * world coordinates, because what matters visually is the *phase*: how much of
 * the disc the viewer sees lit.
 *
 *   SOLAR_PHASE  angle Sun-Earth-camera. 90 degrees is exactly half lit.
 *   SOLAR_AZIMUTH  where the Sun sits around the disc, measured from camera
 *                  right toward camera up.
 *
 * These two are not independent, and the constraint is geometric rather than
 * artistic: a camera that can see the Sun is by definition looking at a
 * back-lit Earth. Concretely, the Sun's angle off the view axis works out to
 * about (180 - phase) minus however far Earth is pushed off-centre, so every
 * degree of phase spent on a fuller-lit planet drives the star further out of
 * frame. Half-lit Earth puts the Sun some sixty-five degrees off axis, well
 * outside a forty-two degree field.
 *
 * 120 degrees is where the two stop fighting. Earth reads as a crescent, but
 * a crescent carrying the whole grammar the planet is here for — continents
 * along the daylight edge, a warm terminator, city lights across the night
 * side and a lit atmospheric limb — while the Sun clears the frame edge as an
 * actual body rather than an off-screen light source.
 */
const SOLAR_PHASE = THREE.MathUtils.degToRad(126);
const SOLAR_AZIMUTH = THREE.MathUtils.degToRad(14);

const ZOOM_MIN = 80;
const ZOOM_MAX = 3200;

export function createOrbitalSafetyScene(container, handlers = {}) {
  if (!container) return null;
  const onSelect = typeof handlers.onSelect === 'function' ? handlers.onSelect : null;
  const onHover = typeof handlers.onHover === 'function' ? handlers.onHover : null;

  const reduceMotion = typeof window !== 'undefined'
    && window.matchMedia
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let width = container.clientWidth || window.innerWidth;
  let height = container.clientHeight || window.innerHeight;

  /* ---------------- renderer, scene, post chain ---------------- */

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000104);

  const camera = new THREE.PerspectiveCamera(42, width / height, 1, 40000);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.75);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(width, height);
  renderer.setClearColor(0x000104, 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);
  container.style.position = container.style.position || 'relative';
  renderer.domElement.style.display = 'block';

  // Every material in this scene emits LINEAR HDR; OutputPass performs tone
  // mapping and the sRGB transfer once, at the end. Doing it per-material
  // would double-encode and flatten the bloom.
  //
  // The stencil request is load-bearing: without it three allocates
  // DEPTH_COMPONENT16 for the composer's target, which across a 1..40000
  // frustum leaves roughly 20 units of depth resolution at Earth's distance.
  // Earth's surface, cloud and haze shells are separated by 1.5 units, so at
  // 16 bits they z-fight and the planet visibly crawls. Asking for a stencil
  // moves three to DEPTH24_STENCIL8 and the fighting stops.
  //
  // Do NOT add `samples` here. Multisampling the composer's target does not
  // just cost the scene pass — every subsequent pass that reads the buffer
  // forces a full multisample resolve of a half-float target at device
  // resolution, and the bloom chain reads it repeatedly. Measured on an M2 at
  // 2560x1260: 0.38 ms/frame without, 10.44 ms/frame with. MSAA belongs on the
  // default framebuffer, which a post-processed pipeline never draws to.
  //
  const composerTarget = new THREE.WebGLRenderTarget(width, height, {
    type: THREE.HalfFloatType,
    depthBuffer: true,
    stencilBuffer: true,
  });
  const composer = new EffectComposer(renderer, composerTarget);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(width, height);
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  // Tight bloom. A wide radius on a source as bright as the Sun smears a warm
  // veil over most of the frame, which reads as haze rather than as glare and
  // takes the black of space with it.
  const bloom = new UnrealBloomPass(
    new THREE.Vector2(width, height),
    0.46,  // strength — enough to make the Sun and the beam glow, no more
    0.40,  // radius
    0.90,  // threshold — only genuinely bright pixels bloom
  );
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  /* ---------------- shared uniforms ---------------- */

  const sharedUniforms = {
    uSunDir: { value: new THREE.Vector3() },
    uCamPos: { value: new THREE.Vector3() },
  };

  const rand = seededRandom(20260913);

  // Home camera basis, needed before anything else because the Sun is placed
  // relative to it.
  const homeBasis = (() => {
    const d = new THREE.Vector3(
      Math.sin(HOME.phi) * Math.cos(HOME.theta),
      Math.cos(HOME.phi),
      Math.sin(HOME.phi) * Math.sin(HOME.theta),
    );
    const x = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), d).normalize();
    const y = new THREE.Vector3().crossVectors(d, x).normalize();
    const at = new THREE.Vector3()
      .addScaledVector(x, HOME.right * HOME.radius)
      .addScaledVector(y, HOME.up * HOME.radius);
    return { d, x, y, at, pos: at.clone().addScaledVector(d, HOME.radius) };
  })();

  const SUN_DIR = (() => {
    const toCam = homeBasis.pos.clone().normalize();
    // The disc-plane direction the Sun should sit toward, made perpendicular
    // to the view so SOLAR_PHASE means exactly what it says.
    const w = homeBasis.x.clone().multiplyScalar(Math.cos(SOLAR_AZIMUTH))
      .addScaledVector(homeBasis.y, Math.sin(SOLAR_AZIMUTH));
    w.addScaledVector(toCam, -w.dot(toCam)).normalize();
    return toCam.multiplyScalar(Math.cos(SOLAR_PHASE))
      .addScaledVector(w, Math.sin(SOLAR_PHASE))
      .normalize();
  })();

  sharedUniforms.uSunDir.value.copy(SUN_DIR);
  const sunPosition = SUN_DIR.clone().multiplyScalar(SUN_DISTANCE);

  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const textureLoader = new THREE.TextureLoader();
  const textures = [];
  function loadTexture(path, options = {}) {
    const tex = textureLoader.load(path);
    tex.anisotropy = maxAniso;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    if (options.srgb !== false) tex.colorSpace = THREE.SRGBColorSpace;
    textures.push(tex);
    return tex;
  }

  /* ---------------- environment ---------------- */

  const envMap = createEnvironment(
    renderer,
    SUN_DIR,
    new THREE.Vector3(-0.2, -0.3, 0.4), // roughly Earthward from the craft
  );

  /* ---------------- sky ---------------- */

  const sky = createSky({ rand, radius: SKY_RADIUS, pixelRatio });
  scene.add(sky.group);

  /* ---------------- lighting ---------------- */

  const sun = createSun({ radius: SUN_RADIUS, position: sunPosition });
  scene.add(sun.group);
  scene.add(sun.light);

  // Fill only. Enough to keep shadowed hardware legible without flattening
  // the contrast that carries the depth.
  scene.add(new THREE.AmbientLight(0x27354c, 0.80));
  const earthBounce = new THREE.DirectionalLight(0x5a8cd0, 0.60);
  earthBounce.position.set(-0.6, -0.35, 0.5);
  scene.add(earthBounce);

  /* ---------------- Earth ---------------- */

  const earth = createEarth({ radius: EARTH_RADIUS, loadTexture, sharedUniforms });
  scene.add(earth.group);
  const earthCenter = new THREE.Vector3(0, 0, 0);

  /* ---------------- orbital geometry ---------------- */

/**
   * Orbital geometry. `primary` and `debris` are deliberately given similar
   * semi-major axes and strongly different inclinations, because that is the
   * geometry that actually produces a high relative-velocity crossing — the
   * encounter class this system exists to catch. `avoidance` is the primary
   * orbit raised slightly: a small delta-v, drawn honestly small.
   *
   * The two faint tracks are background orbital traffic. They carry no label
   * and exist only to say "this shell is crowded".
   */
  const orbitConfigs = {
    primary:   { a: 372, b: 372, y: 66,  color: 0x35e0ff, opacity: 0.82, dash: false, euler: [0.30, 0.10, 0.16] },
    debris:    { a: 388, b: 366, y: 58,  color: 0xff8c42, opacity: 0.70, dash: true, dashSize: 15, gapSize: 11, euler: [-0.52, 0.92, 0.24] },
    avoidance: { a: 392, b: 392, y: 78,  color: 0x00ff88, opacity: 0.62, dash: true, dashSize: 20, gapSize: 14, euler: [0.30, 0.10, 0.16] },
    traffic_a: { a: 596, b: 560, y: 44,  color: 0x8fa0b6, opacity: 0.16, dash: false, euler: [0.05, 0.0, 0.07] },
    traffic_b: { a: 812, b: 690, y: -232, color: 0x8fa0b6, opacity: 0.12, dash: true, dashSize: 22, gapSize: 16, euler: [0.36, -0.20, -0.44] },
  };

  const orbits = {};
  Object.keys(orbitConfigs).forEach((key) => {
    const o = createOrbit(orbitConfigs[key]);
    orbits[key] = o;
    scene.add(o.object);
  });

  /* ---------------- flight hardware ---------------- */

  // The protected asset. Same hardware build as before — a real bus with
  // solar arrays — now standing for the spacecraft whose orbit is at risk.
  const spacecraft = createTrackedSpacecraft({ scale: 1.55, envMap });
  scene.add(spacecraft.group);

  // The threat. The dark carbonaceous regolith and broken silhouette are what
  // make this read as an uncontrolled object rather than as a moon.
  const debris = createSmallBody({ scale: 0.85, envMap });
  scene.add(debris.group);

  // Crew vehicle, optical relay and ground receiver belong to the previous
  // mission and are not instantiated: an orbital-safety frame has no use for
  // them, and the scene's hierarchy is better without them.

  /* ---------------- relative-motion cue ---------------- */

  // The same beam primitive, re-meant: instead of a data link between two
  // cooperating terminals, it is the line of sight between the protected
  // spacecraft and the object closing on it.
  const encounterCue = createOpticalLink({ camPosUniform: sharedUniforms.uCamPos });
  scene.add(encounterCue.group);

  /* ---------------- the conjunction ---------------- */

  /**
   * Where the two orbits actually come closest, found by sampling the same
   * curves that are drawn. Computed from the scene's own geometry rather than
   * placed by hand, so the marker can never drift off the crossing.
   */
  const conjunctionPoint = (() => {
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const best = new THREE.Vector3();
    let bestD = Infinity;
    for (let i = 0; i < 512; i++) {
      orbitPoint((i / 512) * Math.PI * 2, orbitConfigs.primary, a);
      for (let j = 0; j < 512; j++) {
        orbitPoint((j / 512) * Math.PI * 2, orbitConfigs.debris, b);
        const d = a.distanceToSquared(b);
        if (d < bestD) { bestD = d; best.copy(a); }
      }
    }
    return best;
  })();

  /** Phase along each orbit at which its body sits on the conjunction. */
  function angleAt(key, target) {
    const p = new THREE.Vector3();
    let bestA = 0, bestD = Infinity;
    for (let i = 0; i < 1024; i++) {
      const ang = (i / 1024) * Math.PI * 2;
      orbitPoint(ang, orbitConfigs[key], p);
      const d = p.distanceToSquared(target);
      if (d < bestD) { bestD = d; bestA = ang; }
    }
    return bestA;
  }
  const primaryConjAngle = angleAt('primary', conjunctionPoint);
  const debrisConjAngle = angleAt('debris', conjunctionPoint);

  // A restrained engineering marker: two thin rings, no glow ball. Bloom does
  // the rest, because the rings are emissive against a dark frame.
  const conjunctionGroup = new THREE.Group();
  conjunctionGroup.position.copy(conjunctionPoint);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xff2d55, transparent: true, opacity: 0.85,
    side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const ringOuter = new THREE.Mesh(new THREE.RingGeometry(26, 28.5, 64), ringMat);
  const ringInner = new THREE.Mesh(new THREE.RingGeometry(13, 14.2, 48), ringMat);
  conjunctionGroup.add(ringOuter, ringInner);
  scene.add(conjunctionGroup);

  /* ---------------- labels ---------------- */

  const labels = createLabelLayer(container);
  const emitWorld = new THREE.Vector3();

  labels.add({
    getPosition: () => earthCenter,
    title: 'EARTH', sub: 'ANALYSIS FRAME',
    color: 'rgba(186,214,255,.92)', kind: 'secondary', offset: [16, -8], key: 'orbit',
  });
  labels.add({
    getPosition: () => spacecraft.group.position,
    title: 'PRIMARY SPACECRAFT', sub: 'UNDER ANALYSIS',
    // Pushed well above the body, and kept 'primary' so it is never culled:
    // the protected asset must always be identifiable.
    color: '#35e0ff', kind: 'primary', offset: [20, -42], key: 'spacecraft',
  });
  labels.add({
    getPosition: () => debris.group.position,
    title: 'DEBRIS', sub: 'SECONDARY OBJECT',
    // 'secondary', deliberately. All three of these objects converge on the
    // same point by construction, and the label layer only culls overlaps for
    // priority < 2 — marking every one of them 'primary' exempted them all and
    // piled them on top of each other. The debris body is the one that can
    // yield: it stays adjacent to a marker the viewer is already looking at.
    color: 'rgba(255,140,66,.92)', kind: 'secondary', offset: [18, 12], key: 'asteroid',
  });
  labels.add({
    getPosition: () => conjunctionPoint,
    title: 'CONJUNCTION', sub: 'CLOSE APPROACH',
    color: 'rgba(255,45,85,.95)', kind: 'primary', offset: [20, 40], key: 'beacon',
  });

  // Track labels sit on the curve itself, so a line reads as a named orbit
  // rather than as decoration.
  const trackAnchor = (key, at) => {
    const p = orbitPoint(at, orbitConfigs[key]);
    return () => p;
  };
  labels.add({ getPosition: trackAnchor('primary', 2.15), title: 'PRIMARY ORBIT', color: 'rgba(53,224,255,.75)', kind: 'track', offset: [10, -6] });
  labels.add({ getPosition: trackAnchor('debris', 3.35), title: 'DEBRIS ORBIT', color: 'rgba(255,140,66,.72)', kind: 'track', offset: [10, -6] });
  labels.add({ getPosition: trackAnchor('avoidance', 1.30), title: 'AVOIDANCE TRAJECTORY', color: 'rgba(0,255,136,.75)', kind: 'track', offset: [10, -6] });

  /* ---------------- picking ---------------- */

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2(99, 99);
  const pickables = [];

  const pickMeta = {};
  function addPickTarget(parent, mode, label, sublabel, radius) {
    pickMeta[mode] = { parent, radius };
    const target = new THREE.Mesh(
      new THREE.SphereGeometry(radius, 12, 8),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
    );
    target.visible = true;
    target.userData.pick = { mode, label, sublabel };
    parent.add(target);
    pickables.push(target);
    return target;
  }

  addPickTarget(earth.group, 'orbit', 'EARTH', 'ANALYSIS FRAME', EARTH_RADIUS * 1.02);
  addPickTarget(spacecraft.group, 'spacecraft', 'PRIMARY SPACECRAFT', 'UNDER ANALYSIS', 95);
  addPickTarget(debris.group, 'asteroid', 'DEBRIS', 'SECONDARY OBJECT', 46);
  addPickTarget(conjunctionGroup, 'beacon', 'CONJUNCTION', 'CLOSE APPROACH', 60);

  /**
   * Selection reticle: a thin billboarded ring with four ticks, parked on
   * whichever object is current. This is the whole of the selection feedback
   * in the viewport — deliberately quiet, because the object is already
   * carrying an emphasised label and, usually, the optical link.
   */
  function buildReticle(color, opacity) {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({
      color, transparent: true, opacity, side: THREE.DoubleSide,
      depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.97, 1.0, 72), mat);
    g.add(ring);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const tick = new THREE.Mesh(new THREE.PlaneGeometry(0.008, 0.16), mat);
      tick.position.set(Math.cos(a) * 1.09, Math.sin(a) * 1.09, 0);
      tick.rotation.z = a - Math.PI / 2;
      g.add(tick);
    }
    g.visible = false;
    g.renderOrder = 20;
    return g;
  }
  const selectReticle = buildReticle(0x5fe4ff, 0.62);
  const hoverReticle = buildReticle(0xbcd4e8, 0.32);
  scene.add(selectReticle, hoverReticle);

  function placeReticle(reticle, mode) {
    // Earth is the reference frame, not a tracked object: ringing the planet
    // reads as an error state rather than as a selection.
    const meta = mode && mode !== 'orbit' ? pickMeta[mode] : null;
    if (!meta) { reticle.visible = false; return; }
    meta.parent.getWorldPosition(tmpA);
    reticle.position.copy(tmpA);
    reticle.quaternion.copy(camera.quaternion);
    // Constant on-screen size below a floor, so a distant craft still shows a
    // legible reticle instead of a dot.
    const dist = camera.position.distanceTo(tmpA);
    reticle.scale.setScalar(Math.max(meta.radius * 1.08, dist * 0.019));
    reticle.visible = true;
  }

  /* ---------------- camera rig ---------------- */

  const UP = new THREE.Vector3(0, 1, 0);
  const xAxis = new THREE.Vector3();
  const yAxis = new THREE.Vector3();
  const dirVec = new THREE.Vector3();

  function sphericalDir(theta, phi, out) {
    return out.set(
      Math.sin(phi) * Math.cos(theta),
      Math.cos(phi),
      Math.sin(phi) * Math.sin(theta),
    );
  }

  /**
   * Offset a look-at point sideways/up *in the camera's own frame*, so an
   * object can be deliberately placed off-centre without hand-solving world
   * coordinates for every preset.
   */
  function framedLookAt(centre, theta, phi, radius, right, up, out) {
    sphericalDir(theta, phi, dirVec);
    xAxis.crossVectors(UP, dirVec).normalize();
    yAxis.crossVectors(dirVec, xAxis).normalize();
    return out.copy(centre)
      .addScaledVector(xAxis, right * radius)
      .addScaledVector(yAxis, up * radius);
  }

  const view = { theta: HOME.theta, phi: HOME.phi, radius: HOME.radius };
  const lookAt = new THREE.Vector3();
  framedLookAt(earthCenter, HOME.theta, HOME.phi, HOME.radius, HOME.right, HOME.up, lookAt);

  // What the camera is settling toward when no flight is running.
  const desired = { theta: HOME.theta, phi: HOME.phi, radius: HOME.radius };
  const desiredLookAt = lookAt.clone();

  /** Set while a preset flight is in progress; cleared on arrival or on drag. */
  let flight = null;
  /** When focused on a moving body, keeps the look-at glued to it. */
  let follow = null;
  let followOffset = new THREE.Vector3();

  let selectedMode = 'orbit';

  // Composition bias. 1 = the copy column is showing, so every framing is
  // pushed off-centre to keep Earth clear of it. 0 = full-scene mode, where
  // the HUD is gone and the subject belongs in the middle of the frame.
  // The wide orbital framing also pulls in slightly when the HUD is hidden,
  // because the freed width should be spent on the planet, not on margin.
  let composition = 1;
  const lateral = (bias) => bias * composition;
  const wideRadius = () => HOME.radius * (1 - 0.12 * (1 - composition));

  /**
   * Lateral bias for the WIDE framing, which is the one the page opens on.
   *
   * These two numbers are the whole composition, and they are not symmetric:
   *
   *   panel showing  -> negative, pushing Earth RIGHT so the copy column on
   *                     the left has clear space to sit in;
   *   full scene     -> the reference framing, which puts the look-at point
   *                     right of centre and therefore Earth LEFT of centre,
   *                     opening the negative space on the right where the Sun
   *                     and the orbital geometry live.
   *
   * Centring Earth when the HUD is hidden was the wrong instinct: it throws
   * away the asymmetry the reference composition is built on.
   */
  const ORBIT_RIGHT_PANEL = -0.13;
  const ORBIT_RIGHT_FULL = HOME.right;
  const orbitRight = () =>
    ORBIT_RIGHT_FULL + (ORBIT_RIGHT_PANEL - ORBIT_RIGHT_FULL) * composition;

  const PRESETS = {
    orbit: () => ({
      theta: HOME.theta, phi: HOME.phi, radius: wideRadius(),
      centre: earthCenter, right: orbitRight(), up: HOME.up, follow: null,
    }),
    spacecraft: () => ({
      theta: 1.02, phi: 1.12, radius: 190,
      centre: spacecraft.group.position, right: lateral(0.16), up: 0.06,
      follow: () => spacecraft.group.position,
    }),
    asteroid: () => ({
      theta: 0.46, phi: 1.08, radius: 160,
      centre: debris.group.position, right: lateral(0.14), up: 0.04,
      follow: () => debris.group.position,
    }),
    // The encounter framing: parked on the crossing itself, close enough that
    // the two tracks separate visibly.
    beacon: () => ({
      theta: 0.72, phi: 1.06, radius: 260,
      centre: conjunctionPoint, right: lateral(0.12), up: 0.04,
      follow: null,
    }),
  };

  const flightFrom = { theta: 0, phi: 0, radius: 0, lookAt: new THREE.Vector3() };
  const flightTo = { theta: 0, phi: 0, radius: 0, lookAt: new THREE.Vector3() };

  function setPerspective(mode) {
    const build = PRESETS[mode];
    if (!build) return;
    if (mode !== selectedMode) {
      selectedMode = mode;
      if (onSelect) onSelect(mode);
    }

    const p = build();
    follow = p.follow;

    flightFrom.theta = view.theta;
    flightFrom.phi = view.phi;
    flightFrom.radius = view.radius;
    flightFrom.lookAt.copy(lookAt);

    flightTo.theta = nearestAngle(view.theta, p.theta);
    flightTo.phi = p.phi;
    flightTo.radius = p.radius;
    framedLookAt(p.centre, p.theta, p.phi, p.radius, p.right, p.up, flightTo.lookAt);

    if (follow) followOffset.copy(flightTo.lookAt).sub(p.centre);
    else followOffset.set(0, 0, 0);

    desired.theta = flightTo.theta;
    desired.phi = flightTo.phi;
    desired.radius = flightTo.radius;
    desiredLookAt.copy(flightTo.lookAt);

    if (reduceMotion) {
      // No spatial flight under reduced motion; arrive directly.
      flight = null;
      view.theta = flightTo.theta;
      view.phi = flightTo.phi;
      view.radius = flightTo.radius;
      lookAt.copy(flightTo.lookAt);
      return;
    }

    // Longer flights for longer journeys, so a small hop does not crawl and a
    // long one does not whip past.
    const travel = flightFrom.lookAt.distanceTo(flightTo.lookAt)
      + Math.abs(flightFrom.radius - flightTo.radius);
    flight = { t: 0, dur: THREE.MathUtils.clamp(0.85 + travel / 1400, 0.9, 2.3) };
  }

  /** Unwrap `to` to whichever revolution is nearest `from`. */
  function nearestAngle(from, to) {
    let d = (to - from) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return from + d;
  }

  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  const camTmp = new THREE.Vector3();
  function applyCamera() {
    sphericalDir(view.theta, view.phi, dirVec);
    camTmp.copy(lookAt).addScaledVector(dirVec, view.radius);
    camera.position.copy(camTmp);
    camera.lookAt(lookAt);
    sharedUniforms.uCamPos.value.copy(camera.position);
  }

  function updateCamera(dt) {
    if (flight) {
      flight.t += dt;
      const k = Math.min(1, flight.t / flight.dur);
      const e = easeInOut(k);
      view.theta = THREE.MathUtils.lerp(flightFrom.theta, flightTo.theta, e);
      view.phi = THREE.MathUtils.lerp(flightFrom.phi, flightTo.phi, e);
      // Pull back through the middle of the move, so the transition reads as
      // travelling through the volume rather than as a cut between two shots.
      const arc = Math.sin(k * Math.PI) * Math.min(0.42, 340 / Math.max(flightTo.radius, 1));
      view.radius = THREE.MathUtils.lerp(flightFrom.radius, flightTo.radius, e) * (1 + arc);
      lookAt.lerpVectors(flightFrom.lookAt, flightTo.lookAt, e);
      if (k >= 1) flight = null;
      applyCamera();
      return;
    }

    if (follow) {
      desiredLookAt.copy(follow()).add(followOffset);
    }

    const ease = 1 - Math.pow(0.0016, dt);
    view.theta += (desired.theta - view.theta) * ease;
    view.phi += (desired.phi - view.phi) * ease;
    view.radius += (desired.radius - view.radius) * ease;
    lookAt.lerp(desiredLookAt, ease);
    applyCamera();
  }

  /* ---------------- input ---------------- */

  const canvas = renderer.domElement;
  let isDragging = false;
  let pressedOnCanvas = false;
  let activePointerId = null;
  let dragDistance = 0;
  let downAt = { x: 0, y: 0 };
  let lastAt = { x: 0, y: 0 };
  let hoveredPick = null;
  let hoveredId = null;
  let idleSince = performance.now();

  function syncPointer(event) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  }

  function handlePointerDown(event) {
    isDragging = true;
    pressedOnCanvas = true;
    dragDistance = 0;
    downAt = { x: event.clientX, y: event.clientY };
    lastAt = { x: event.clientX, y: event.clientY };
    activePointerId = event.pointerId;
    idleSince = performance.now();
    syncPointer(event);
    canvas.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event) {
    syncPointer(event);
    if (!isDragging) return;
    const dx = event.clientX - lastAt.x;
    const dy = event.clientY - lastAt.y;
    dragDistance = Math.max(dragDistance, Math.hypot(event.clientX - downAt.x, event.clientY - downAt.y));
    lastAt = { x: event.clientX, y: event.clientY };
    // A drag always wins over an in-flight transition.
    if (dragDistance > 4) flight = null;
    desired.theta -= dx * 0.0042;
    desired.phi = Math.max(0.16, Math.min(Math.PI - 0.16, desired.phi - dy * 0.0042));
    idleSince = performance.now();
  }

  function handlePointerUp(event) {
    syncPointer(event);
    isDragging = false;
    if (activePointerId !== null) {
      // Release explicitly: a dangling capture routes later pointer events
      // here even while the user is working the HUD above the canvas, which
      // would let a stray release re-select whatever the ray last hit.
      try { canvas.releasePointerCapture(activePointerId); } catch { /* already released */ }
      activePointerId = null;
    }
    // Only a press that began on the canvas counts as a pick, so a click that
    // started on an overlay control can never move the selection.
    if (pressedOnCanvas && dragDistance < 7 && hoveredPick) {
      setPerspective(hoveredPick.userData.pick.mode);
    }
    pressedOnCanvas = false;
    idleSince = performance.now();
  }

  function handlePointerCancel() {
    isDragging = false;
    pressedOnCanvas = false;
    activePointerId = null;
  }

  function handlePointerLeave() {
    // Park the ray off-screen so nothing stays hovered once the cursor is
    // over the HUD.
    pointer.set(99, 99);
  }

  function handleWheel(event) {
    event.preventDefault();
    flight = null;
    // Distance-proportional, so zooming feels the same at planet scale and at
    // spacecraft scale.
    const factor = Math.exp(event.deltaY * 0.0011);
    desired.radius = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, desired.radius * factor));
    idleSince = performance.now();
  }

  canvas.addEventListener('pointerdown', handlePointerDown);
  canvas.addEventListener('pointerup', handlePointerUp);
  canvas.addEventListener('pointercancel', handlePointerCancel);
  canvas.addEventListener('pointermove', handlePointerMove);
  canvas.addEventListener('pointerleave', handlePointerLeave);
  canvas.addEventListener('wheel', handleWheel, { passive: false });

  function updateHover() {
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(pickables, false)[0];
    hoveredPick = hit ? hit.object : null;
    canvas.style.cursor = isDragging ? 'grabbing' : (hoveredPick ? 'pointer' : 'grab');

    if (!hoveredPick) {
      if (hoveredId !== null) {
        hoveredId = null;
        if (onHover) onHover(null);
      }
      return;
    }

    const data = hoveredPick.userData.pick;
    if (hoveredId !== data.mode) {
      hoveredId = data.mode;
      if (onHover) onHover({ mode: data.mode, label: data.label, sublabel: data.sublabel });
    }
  }

  /* ---------------- public controls ---------------- */

  let timeRate = 1.0;
  function setSimRate(rate) { timeRate = rate; }

  function zoomBy(delta) {
    flight = null;
    desired.radius = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, desired.radius + delta));
    idleSince = performance.now();
  }

  function getZoom() {
    return { radius: desired.radius, min: ZOOM_MIN, max: ZOOM_MAX };
  }

  function getSelection() { return selectedMode; }

  /* ---------------- animation ---------------- */

  const clock = new THREE.Clock();
  const tmpA = new THREE.Vector3();
  const occluder = { center: earthCenter, radius: earth.occluderRadius };

  // Chosen so that at t = 0 the terminal sits in front of Earth's sunlit limb,
  // the beam cuts a diagonal up to the beacon, and the crew vehicle and small
  // body occupy the open lower right — the composition the scene opens on.
  // Both bodies start a little short of the crossing and close on it, so the
  // scene opens on an approach rather than on an aftermath.
  const angles = {
    // Far enough back that both bodies open inside the frame with their labels
    // clear of the right edge, and close on the crossing from there.
    primary: primaryConjAngle - 1.42,
    debris: debrisConjAngle - 1.18,
    traffic_a: 3.85,
    traffic_b: 5.55,
  };
  let rafId = 0;

  function animate() {
    rafId = requestAnimationFrame(animate);
    const raw = Math.min(clock.getDelta(), 0.05);
    const dt = raw * timeRate;
    const elapsed = clock.getElapsedTime();

    const animTime = reduceMotion ? 0 : elapsed;
    sky.update(animTime);
    sun.update(animTime, camera);
    earth.update(reduceMotion ? 0 : dt);

    if (!reduceMotion) {
      // Matched rates: the two must arrive together, or there is no encounter
      // to watch. They loop back and re-approach rather than drifting apart.
      angles.primary += dt * 0.055;
      angles.debris += dt * 0.055;
      angles.traffic_a += dt * 0.032;
      angles.traffic_b += dt * 0.014;
    }

    orbitPoint(angles.primary, orbitConfigs.primary, spacecraft.group.position);
    orbitPoint(angles.debris, orbitConfigs.debris, debris.group.position);

    // Attitude: velocity-aligned for the controlled spacecraft, tumbling for
    // the debris — an uncontrolled object does not hold an attitude.
    orbitPoint(angles.primary + 0.02, orbitConfigs.primary, tmpA);
    spacecraft.group.lookAt(tmpA);
    if (!reduceMotion) {
      debris.group.rotation.x += dt * 0.06;
      debris.group.rotation.y += dt * 0.09;
    }

    // The conjunction ring breathes, and the relative-motion cue is drawn
    // between the two objects only while they are genuinely closing.
    const sep = spacecraft.group.position.distanceTo(debris.group.position);
    const closing = sep < 320;
    conjunctionGroup.quaternion.copy(camera.quaternion);
    const pulse = reduceMotion ? 1 : 1 + 0.14 * Math.sin(animTime * 2.0);
    conjunctionGroup.scale.setScalar(pulse);
    ringMat.opacity = closing ? 0.9 : 0.42;

    // Aim the spacecraft's steerable head at the object closing on it — the
    // same mechanism as before, now expressing awareness rather than a link.
    spacecraft.terminal.aim(debris.group.position);
    spacecraft.terminal.emitPoint.getWorldPosition(emitWorld);
    encounterCue.update(emitWorld, debris.group.position, animTime, closing);

    // Slow orbital drift once the user has been idle, so the scene keeps
    // breathing without ever fighting an active interaction.
    const idleFor = (performance.now() - idleSince) / 1000;
    // Bounded: the composition was tuned deliberately, so idle motion is a
    // slow breath around the home azimuth rather than an unbounded orbit that
    // eventually swings the Sun into frame and parks Earth behind the copy.
    const driftSpan = 0.13;
    const withinDrift = Math.abs(desired.theta - HOME.theta) < driftSpan;
    if (!reduceMotion && !isDragging && !flight && idleFor > 5 && withinDrift) {
      desired.theta += dt * 0.006 * Math.min(1, (idleFor - 5) / 3);
    }

    updateCamera(raw);

    // Depth fade on the tracks needs the live camera distance to Earth.
    const camDist = camera.position.distanceTo(earthCenter);
    Object.keys(orbits).forEach((key) => {
      const o = orbits[key];
      o.uniforms.uCamDist.value = camDist;
      o.uniforms.uEmphasis.value = emphasisFor(key);
      o.uniforms.uResolution.value.set(renderer.domElement.width, renderer.domElement.height);
    });

    updateHover();
    labels.setEmphasis(hoveredId, selectedMode);
    placeReticle(selectReticle, selectedMode);
    placeReticle(hoverReticle, hoveredId && hoveredId !== selectedMode ? hoveredId : null);
    labels.update(camera, { width, height }, occluder);
    composer.render();
  }

  /** Selected object's own track brightens; the rest recede. */
  function emphasisFor(key) {
    const map = {
      spacecraft: 'primary', asteroid: 'debris', beacon: 'avoidance',
    };
    const active = map[selectedMode];
    if (!active) return 1;
    return key === active ? 1.7 : 0.55;
  }

  animate();

  /* ---------------- resize ---------------- */

  function handleResize() {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    if (!w || !h || (w === width && h === height)) return;
    width = w;
    height = h;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    composer.setSize(w, h);
    bloom.setSize(w, h);
  }
  window.addEventListener('resize', handleResize);
  const resizeObserver = typeof ResizeObserver !== 'undefined'
    ? new ResizeObserver(handleResize) : null;
  if (resizeObserver) resizeObserver.observe(container);

  /* ---------------- teardown ---------------- */

  function dispose() {
    cancelAnimationFrame(rafId);
    window.removeEventListener('resize', handleResize);
    if (resizeObserver) resizeObserver.disconnect();
    canvas.removeEventListener('pointerdown', handlePointerDown);
    canvas.removeEventListener('pointerup', handlePointerUp);
    canvas.removeEventListener('pointercancel', handlePointerCancel);
    canvas.removeEventListener('pointermove', handlePointerMove);
    canvas.removeEventListener('pointerleave', handlePointerLeave);
    canvas.removeEventListener('wheel', handleWheel);

    labels.dispose();

    scene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      const mat = obj.material;
      if (Array.isArray(mat)) mat.forEach((m) => m && m.dispose && m.dispose());
      else if (mat && mat.dispose) mat.dispose();
    });
    textures.forEach((t) => t.dispose());
    if (envMap && envMap.dispose) envMap.dispose();
    composer.dispose();
    renderer.dispose();
    if (renderer.domElement.parentNode === container) {
      container.removeChild(renderer.domElement);
    }
  }

  function seededRandom(seed) {
    let value = seed >>> 0;
    return function next() {
      value += 0x6D2B79F5;
      let t = value;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * Re-compose for the available width. `bias` is 1 when the copy column is
   * visible and 0 when it is hidden. The camera flies to the new framing
   * through the ordinary preset path, so it eases rather than snapping, and
   * whichever object is currently focused stays focused.
   */
  function setComposition(bias) {
    const b = Math.max(0, Math.min(1, bias));
    if (Math.abs(b - composition) < 1e-3) return;
    composition = b;
    setPerspective(selectedMode);
  }

  return {
    setPerspective, setSimRate, zoomBy, getZoom, getSelection,
    setComposition, dispose,
  };
}
