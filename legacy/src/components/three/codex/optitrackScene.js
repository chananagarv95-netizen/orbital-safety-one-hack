/**
 * OptiTrack mission scene — an interactive aerospace digital twin for optical
 * tracking.
 *
 * Keep this original OptiTrack implementation independent. NASA Eyes is used
 * only as a quality benchmark for spatial behaviour, label treatment and UI
 * restraint; no NASA runtime bundle or source is copied into this project.
 *
 * This module owns its renderer, camera, post chain and rAF loop, and exposes
 * the same imperative surface React has always driven it through:
 *
 *   createOptiTrackScene(container, { onSelect, onHover })
 *     -> { setPerspective, setSimRate, zoomBy, getZoom, getSelection, dispose }
 *
 * VISUALISATION ONLY. Nothing here reads from or writes to `src/sim/`. Orbit
 * radii, periods and phases are chosen for spatial legibility at screen scale
 * — they are scene units, not kilometres, and none of it is surfaced as
 * measured data. The validated tracking simulation remains the sole authority
 * for anything numeric the product reports.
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
import {
  createOptiTrackCraft,
  createArtemisCraft,
  createBeaconStation,
  createSurveyRelay,
  createSmallBody,
} from './world/craft.js';

/* ------------------------------------------------------------------ */
/* Composition constants                                               */
/* ------------------------------------------------------------------ */

const EARTH_RADIUS = 252;
const SKY_RADIUS = 9600;
const SUN_RADIUS = 300;
const SUN_DISTANCE = 9000;

/**
 * Default framing. `right`/`up` offset the look-at point inside the camera's
 * own frame, which places Earth at roughly u = 0.34 of the viewport with its
 * left limb clear of the status panel — large enough to be the subject,
 * without being cropped into a wall.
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

export function createOptiTrackScene(container, handlers = {}) {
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

  const rand = seededRandom(26169);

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

  const orbitConfigs = {
    leo:      { a: 372, b: 372, y: 66,  color: 0x4fdcf5, opacity: 0.80, dash: false, euler: [0.30, 0.10, 0.16] },
    transfer: { a: 690, b: 512, y: 176, color: 0xff9036, opacity: 0.78, dash: true, dashSize: 17, gapSize: 13, euler: [0.20, -0.10, -0.30] },
    geo:      { a: 596, b: 560, y: 44,  color: 0xa585f5, opacity: 0.48, dash: false, euler: [0.05, 0.0, 0.07] },
    survey:   { a: 470, b: 470, y: 402, color: 0x8fa0b6, opacity: 0.20, dash: true, dashSize: 9, gapSize: 13, euler: [1.46, 0.10, 0.40] },
    body:     { a: 812, b: 690, y: -232, color: 0xc9a24a, opacity: 0.16, dash: true, dashSize: 22, gapSize: 16, euler: [0.36, -0.20, -0.44] },
  };

  const orbits = {};
  Object.keys(orbitConfigs).forEach((key) => {
    const o = createOrbit(orbitConfigs[key]);
    orbits[key] = o;
    scene.add(o.object);
  });

  /* ---------------- flight hardware ---------------- */

  const optitrack = createOptiTrackCraft({ scale: 1.55, envMap });
  scene.add(optitrack.group);

  const artemis = createArtemisCraft({ scale: 1.45, envMap });
  scene.add(artemis.group);

  const survey = createSurveyRelay({ scale: 1.25, envMap });
  scene.add(survey.group);

  const smallBody = createSmallBody({ scale: 0.85, envMap });
  scene.add(smallBody.group);

  // The receiving station: a fixed deep-space relay placed so the optical
  // link cuts a diagonal across the default frame.
  const beacon = createBeaconStation({ scale: 1.0, envMap });
  beacon.group.position.set(408, 259, -765);
  beacon.group.rotation.set(0.2, -1.15, 0.1);
  scene.add(beacon.group);

  /* ---------------- optical link ---------------- */

  const link = createOpticalLink({ camPosUniform: sharedUniforms.uCamPos });
  scene.add(link.group);

  /* ---------------- labels ---------------- */

  const labels = createLabelLayer(container);
  const beaconWorld = new THREE.Vector3();
  const emitWorld = new THREE.Vector3();

  labels.add({
    getPosition: () => earthCenter,
    title: 'EARTH', sub: 'MISSION FRAME',
    color: 'rgba(186,214,255,.92)', kind: 'secondary', offset: [16, -8], key: 'orbit',
  });
  labels.add({
    getPosition: () => optitrack.group.position,
    title: 'OPTITRACK LLCD', sub: 'OPTICAL TERMINAL',
    color: '#5fe4ff', kind: 'primary', offset: [18, -10], key: 'spacecraft',
  });
  labels.add({
    getPosition: () => artemis.group.position,
    title: 'ARTEMIS II', sub: 'CREW VEHICLE',
    color: 'rgba(224,232,244,.90)', kind: 'secondary', offset: [18, -10], key: 'boresight',
  });
  labels.add({
    getPosition: () => beacon.group.position,
    title: 'DSN BEACON', sub: 'RECEIVER NODE',
    color: '#ffc061', kind: 'primary', offset: [18, -10], key: 'beacon',
  });
  labels.add({
    getPosition: () => survey.group.position,
    title: 'SURVEY RELAY', sub: 'OPTICAL RELAY',
    color: 'rgba(203,216,235,.82)', kind: 'secondary', offset: [16, -8],
  });
  labels.add({
    getPosition: () => smallBody.group.position,
    title: 'ASTEROID', sub: 'TRACK CANDIDATE',
    color: 'rgba(214,203,178,.85)', kind: 'secondary', offset: [16, -8], key: 'asteroid',
  });

  // Track labels sit on the curve itself, so a line reads as a named orbit
  // rather than as decoration.
  const trackAnchor = (key, at) => {
    const p = orbitPoint(at, orbitConfigs[key]);
    return () => p;
  };
  labels.add({ getPosition: trackAnchor('leo', 2.15), title: 'LEO TRACK', color: 'rgba(63,211,240,.75)', kind: 'track', offset: [10, -6] });
  labels.add({ getPosition: trackAnchor('geo', 3.05), title: 'GEO TRACK', color: 'rgba(157,123,240,.72)', kind: 'track', offset: [10, -6] });
  labels.add({ getPosition: trackAnchor('transfer', 1.30), title: 'TRANSFER TRAJECTORY', color: 'rgba(255,144,54,.78)', kind: 'track', offset: [10, -6] });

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

  addPickTarget(earth.group, 'orbit', 'EARTH', 'MISSION FRAME', EARTH_RADIUS * 1.02);
  addPickTarget(optitrack.group, 'spacecraft', 'OPTITRACK LLCD', 'OPTICAL TERMINAL', 95);
  addPickTarget(artemis.group, 'boresight', 'ARTEMIS II', 'CREW VEHICLE', 78);
  addPickTarget(beacon.group, 'beacon', 'DSN BEACON', 'RECEIVER NODE', 72);
  addPickTarget(smallBody.group, 'asteroid', 'ASTEROID', 'TRACK CANDIDATE', 46);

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

  const PRESETS = {
    orbit: () => ({
      theta: HOME.theta, phi: HOME.phi, radius: HOME.radius,
      centre: earthCenter, right: HOME.right, up: HOME.up, follow: null,
    }),
    spacecraft: () => ({
      theta: 1.02, phi: 1.12, radius: 190,
      centre: optitrack.group.position, right: 0.16, up: 0.06,
      follow: () => optitrack.group.position,
    }),
    boresight: () => ({
      theta: 0.80, phi: 1.10, radius: 240,
      centre: artemis.group.position, right: 0.16, up: 0.05,
      follow: () => artemis.group.position,
    }),
    beacon: () => ({
      theta: 0.30, phi: 1.04, radius: 230,
      centre: beacon.group.position, right: 0.14, up: 0.04,
      follow: () => beacon.group.position,
    }),
    asteroid: () => ({
      theta: 0.46, phi: 1.08, radius: 160,
      centre: smallBody.group.position, right: 0.14, up: 0.04,
      follow: () => smallBody.group.position,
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
  const angles = { leo: 5.86, transfer: 5.10, survey: 3.85, body: 5.55 };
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
      angles.leo += dt * 0.055;
      angles.transfer += dt * 0.021;
      angles.survey += dt * 0.032;
      angles.body += dt * 0.014;
    }

    orbitPoint(angles.leo, orbitConfigs.leo, optitrack.group.position);
    orbitPoint(angles.transfer, orbitConfigs.transfer, artemis.group.position);
    orbitPoint(angles.survey, orbitConfigs.survey, survey.group.position);
    orbitPoint(angles.body, orbitConfigs.body, smallBody.group.position);

    // Craft attitude: velocity-aligned for the ones under way, Earth-pointing
    // for the relay, tumbling for the small body.
    orbitPoint(angles.leo + 0.02, orbitConfigs.leo, tmpA);
    optitrack.group.lookAt(tmpA);
    orbitPoint(angles.transfer + 0.02, orbitConfigs.transfer, tmpA);
    artemis.group.lookAt(tmpA);
    survey.group.lookAt(earthCenter);
    if (!reduceMotion) {
      smallBody.group.rotation.x += dt * 0.06;
      smallBody.group.rotation.y += dt * 0.09;
    }

    // The optical head tracks the receiver, and the beam leaves the aperture
    // it is actually pointing through.
    beacon.rxPoint.getWorldPosition(beaconWorld);
    optitrack.terminal.aim(beaconWorld);
    optitrack.terminal.emitPoint.getWorldPosition(emitWorld);
    link.update(emitWorld, beaconWorld, animTime, true);

    // Slow orbital drift once the user has been idle, so the scene keeps
    // breathing without ever fighting an active interaction.
    const idleFor = (performance.now() - idleSince) / 1000;
    if (!reduceMotion && !isDragging && !flight && idleFor > 5) {
      desired.theta += dt * 0.010 * Math.min(1, (idleFor - 5) / 3);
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
      spacecraft: 'leo', boresight: 'transfer', asteroid: 'body',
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

  return { setPerspective, setSimRate, zoomBy, getZoom, getSelection, dispose };
}
