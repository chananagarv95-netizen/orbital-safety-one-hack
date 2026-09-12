/**
 * Orbital Safety — flight hardware.
 *
 * The project already ships four self-hosted, Draco-compressed GLBs that the
 * previous scene never loaded, drawing everything from boxes and cones
 * instead. They are used here: LLCD (a real optical communications terminal)
 * for the tracked spacecraft, the DSN 70 m dish for the ground station,
 * Hubble for the survey relay, and Bennu for the tracked small body.
 *
 * Every loader call has a procedural fallback so a failed fetch degrades to
 * the old silhouette rather than to an empty sky.
 *
 * The tracked spacecraft is the one piece deliberately *not* left to an
 * off-the-shelf asset: a two-axis gimbal and a cyan optical aperture are
 * added on top of the LLCD bus and aimed at the link partner every frame.
 * That gimbal is the scene's identity — without it this is just another
 * solar-system viewer.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';

let sharedLoader = null;
function loader() {
  if (!sharedLoader) {
    const draco = new DRACOLoader();
    draco.setDecoderPath('/draco/');
    sharedLoader = new GLTFLoader();
    sharedLoader.setDRACOLoader(draco);
  }
  return sharedLoader;
}

/**
 * Normalise an arbitrary GLB to a known longest-axis size, recentre it, and
 * bring its materials into the scene's lighting model. Assets authored for
 * offline renderers routinely arrive fully rough or fully smooth; clamping
 * both keeps them from reading as plastic or as chrome.
 */
function normaliseModel(root, span, envMap) {
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const centre = box.getCenter(new THREE.Vector3());
  const longest = Math.max(size.x, size.y, size.z) || 1;
  const scale = span / longest;

  root.traverse((o) => {
    if (!o.isMesh) return;
    o.frustumCulled = true;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach((m) => {
      if (!m) return;
      if (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial) {
        m.envMap = envMap;
        m.envMapIntensity = 1.35;
        m.roughness = THREE.MathUtils.clamp(m.roughness, 0.18, 0.85);
        m.metalness = THREE.MathUtils.clamp(m.metalness, 0.05, 0.95);
      } else if (m.isMeshBasicMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial) {
        // Swap unlit/legacy materials for something that responds to the Sun.
        const std = new THREE.MeshStandardMaterial({
          color: m.color ? m.color.clone() : new THREE.Color(0xb9c2cf),
          map: m.map || null,
          roughness: 0.42,
          metalness: 0.62,
          envMap,
          envMapIntensity: 1.35,
        });
        o.material = std;
      }
    });
  });

  const holder = new THREE.Group();
  root.scale.setScalar(scale);
  root.position.set(-centre.x * scale, -centre.y * scale, -centre.z * scale);
  holder.add(root);
  return holder;
}

function loadModel(url, span, envMap, onLoad) {
  loader().load(
    url,
    (gltf) => onLoad(normaliseModel(gltf.scene, span, envMap), true),
    undefined,
    () => onLoad(null, false),
  );
}

/* ------------------------------------------------------------------ */
/* Procedural pieces                                                    */
/* ------------------------------------------------------------------ */

function solarArray(w, h, envMap) {
  const group = new THREE.Group();
  const cell = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, w * 0.012),
    new THREE.MeshStandardMaterial({
      color: 0x0a1b3d, roughness: 0.22, metalness: 0.55,
      envMap, envMapIntensity: 1.0,
      emissive: 0x05122c, emissiveIntensity: 0.30,
    }),
  );
  group.add(cell);

  // Cell dividers, as line segments rather than modelled ribs — a panel needs
  // the subdivision to read at all, but not the polygon count.
  const pts = [];
  const z = w * 0.008;
  for (let i = 1; i < 8; i++) {
    const x = -w / 2 + (w / 8) * i;
    pts.push(new THREE.Vector3(x, -h / 2, z), new THREE.Vector3(x, h / 2, z));
    pts.push(new THREE.Vector3(x, -h / 2, -z), new THREE.Vector3(x, h / 2, -z));
  }
  for (let i = 1; i < 3; i++) {
    const y = -h / 2 + (h / 3) * i;
    pts.push(new THREE.Vector3(-w / 2, y, z), new THREE.Vector3(w / 2, y, z));
  }
  group.add(new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(pts),
    new THREE.LineBasicMaterial({ color: 0x5aa0d8, transparent: true, opacity: 0.30 }),
  ));

  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(w * 1.02, h * 1.05, w * 0.006),
    new THREE.MeshStandardMaterial({ color: 0x8d97a6, roughness: 0.4, metalness: 0.8, envMap }),
  );
  frame.position.z = -w * 0.010;
  group.add(frame);
  return group;
}

/**
 * The tracked spacecraft bus: coarse azimuth ring, fine elevation yoke, and a
 * cyan-coated aperture. `aim()` drives it at the link partner, so the optical
 * head visibly tracks rather than sitting statically on the bus.
 */
function opticalTerminal(scale, envMap) {
  const root = new THREE.Group();

  const metal = new THREE.MeshStandardMaterial({
    color: 0xc3ccd9, roughness: 0.26, metalness: 0.88, envMap, envMapIntensity: 1.1,
  });
  const dark = new THREE.MeshStandardMaterial({
    color: 0x141c2b, roughness: 0.30, metalness: 0.70, envMap, envMapIntensity: 0.7,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(5.2 * scale, 6.0 * scale, 2.2 * scale, 36), dark);
  root.add(base);

  // Azimuth stage — everything above this yaws.
  const azimuth = new THREE.Group();
  azimuth.position.y = 1.6 * scale;
  root.add(azimuth);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(4.6 * scale, 0.55 * scale, 12, 40), metal);
  ring.rotation.x = Math.PI / 2;
  azimuth.add(ring);

  [-1, 1].forEach((s) => {
    const post = new THREE.Mesh(new THREE.BoxGeometry(1.1 * scale, 5.0 * scale, 1.5 * scale), metal);
    post.position.set(s * 4.2 * scale, 2.4 * scale, 0);
    azimuth.add(post);
  });

  // Elevation stage — the head pitches inside the yoke.
  const elevation = new THREE.Group();
  elevation.position.y = 4.4 * scale;
  azimuth.add(elevation);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(2.5 * scale, 2.9 * scale, 7.4 * scale, 32), dark);
  barrel.rotation.x = Math.PI / 2;
  elevation.add(barrel);

  const hood = new THREE.Mesh(new THREE.CylinderGeometry(3.1 * scale, 2.6 * scale, 1.6 * scale, 32, 1, true), metal);
  hood.rotation.x = Math.PI / 2;
  hood.position.z = 4.2 * scale;
  hood.material = metal.clone();
  hood.material.side = THREE.DoubleSide;
  elevation.add(hood);

  // The aperture itself: emissive, and the only cyan mass on the hardware.
  const aperture = new THREE.Mesh(
    new THREE.CircleGeometry(2.4 * scale, 36),
    new THREE.MeshStandardMaterial({
      color: 0x0a2b3d, roughness: 0.05, metalness: 1.0,
      emissive: 0x2fd8ff, emissiveIntensity: 1.5, envMap, envMapIntensity: 1.4,
    }),
  );
  aperture.position.z = 4.55 * scale;
  elevation.add(aperture);

  const trunnion = new THREE.Mesh(new THREE.CylinderGeometry(0.7 * scale, 0.7 * scale, 9.4 * scale, 16), metal);
  trunnion.rotation.z = Math.PI / 2;
  elevation.add(trunnion);

  // Coarse acquisition camera, offset from the optical axis.
  const cam = new THREE.Mesh(new THREE.BoxGeometry(1.9 * scale, 1.9 * scale, 3.4 * scale), dark);
  cam.position.set(3.3 * scale, 0.3 * scale, 1.6 * scale);
  elevation.add(cam);
  const lens = new THREE.Mesh(
    new THREE.CircleGeometry(0.72 * scale, 20),
    new THREE.MeshStandardMaterial({ color: 0x07121e, roughness: 0.04, metalness: 1.0, envMap, envMapIntensity: 1.6 }),
  );
  lens.position.set(3.3 * scale, 0.3 * scale, 3.35 * scale);
  elevation.add(lens);

  const emitPoint = new THREE.Object3D();
  emitPoint.position.z = 4.8 * scale;
  elevation.add(emitPoint);

  const localTarget = new THREE.Vector3();
  const worldTarget = new THREE.Vector3();

  return {
    root,
    emitPoint,
    /** Point the head at a world position, decomposed into az/el stages. */
    aim(target) {
      worldTarget.copy(target);
      root.worldToLocal(localTarget.copy(worldTarget));
      azimuth.rotation.y = Math.atan2(localTarget.x, localTarget.z);
      const horiz = Math.hypot(localTarget.x, localTarget.z);
      elevation.rotation.x = -Math.atan2(localTarget.y - 4.4 * scale, horiz);
    },
  };
}

/** Fallback bus, used only if the LLCD GLB fails to load. */
function fallbackBus(scale, envMap) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(
    new THREE.BoxGeometry(16 * scale, 14 * scale, 20 * scale),
    new THREE.MeshStandardMaterial({ color: 0xb08b3e, roughness: 0.3, metalness: 0.9, envMap }),
  ));
  return g;
}

export function createTrackedSpacecraft({ scale = 1, envMap }) {
  const group = new THREE.Group();
  const bus = new THREE.Group();
  group.add(bus);

  loadModel('/models/llcd.glb', 42 * scale, envMap, (model) => {
    bus.add(model || fallbackBus(scale, envMap));
  });

  [-1, 1].forEach((s) => {
    const boom = new THREE.Mesh(
      new THREE.CylinderGeometry(0.6 * scale, 0.6 * scale, 12 * scale, 10),
      new THREE.MeshStandardMaterial({ color: 0x9aa4b2, roughness: 0.35, metalness: 0.85, envMap }),
    );
    boom.rotation.z = Math.PI / 2;
    boom.position.x = s * 22 * scale;
    group.add(boom);

    const wing = solarArray(28 * scale, 11 * scale, envMap);
    wing.position.set(s * 42 * scale, 0, 0);
    group.add(wing);
  });

  // Sized against the bus deliberately: a real optical terminal is a head on
  // top of a spacecraft, not a structure the spacecraft hangs off. Roughly a
  // quarter of the bus span reads as hardware; much more and the silhouette
  // stops being a satellite.
  const terminal = opticalTerminal(0.72 * scale, envMap);
  terminal.root.position.set(0, 7.5 * scale, 0);
  group.add(terminal.root);

  return { group, terminal };
}

export function createArtemisCraft({ scale = 1, envMap }) {
  const group = new THREE.Group();
  const shell = new THREE.MeshStandardMaterial({ color: 0xe6ebf2, roughness: 0.38, metalness: 0.24, envMap, envMapIntensity: 0.8 });
  const metal = new THREE.MeshStandardMaterial({ color: 0xa9b3c1, roughness: 0.22, metalness: 0.9, envMap, envMapIntensity: 1.1 });
  const gold  = new THREE.MeshStandardMaterial({ color: 0xc7973a, roughness: 0.26, metalness: 0.92, envMap, envMapIntensity: 1.2 });
  const char  = new THREE.MeshStandardMaterial({ color: 0x2b313a, roughness: 0.55, metalness: 0.35, envMap, envMapIntensity: 0.5 });

  // Service module.
  const sm = new THREE.Mesh(new THREE.CylinderGeometry(9 * scale, 9 * scale, 24 * scale, 40), shell);
  sm.rotation.z = Math.PI / 2;
  group.add(sm);

  const smBand = new THREE.Mesh(new THREE.CylinderGeometry(9.4 * scale, 9.4 * scale, 2.4 * scale, 40), gold);
  smBand.rotation.z = Math.PI / 2;
  smBand.position.x = -8 * scale;
  group.add(smBand);

  // Crew module: blunt cone, heat shield forward.
  const cm = new THREE.Mesh(new THREE.CylinderGeometry(4.2 * scale, 10.4 * scale, 13 * scale, 40), shell);
  cm.rotation.z = -Math.PI / 2;
  cm.position.x = 18.5 * scale;
  group.add(cm);

  const shield = new THREE.Mesh(
    new THREE.SphereGeometry(10.6 * scale, 36, 18, 0, Math.PI * 2, 0, Math.PI * 0.36), char,
  );
  shield.rotation.z = -Math.PI / 2;
  shield.position.x = 11.5 * scale;
  group.add(shield);

  const dock = new THREE.Mesh(new THREE.TorusGeometry(3.6 * scale, 0.62 * scale, 12, 36), metal);
  dock.rotation.y = Math.PI / 2;
  dock.position.x = 25.6 * scale;
  group.add(dock);

  // Main engine.
  const bell = new THREE.Mesh(
    new THREE.CylinderGeometry(2.2 * scale, 4.6 * scale, 7 * scale, 28, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x4a5160, roughness: 0.28, metalness: 0.92, envMap, side: THREE.DoubleSide }),
  );
  bell.rotation.z = Math.PI / 2;
  bell.position.x = -15.5 * scale;
  group.add(bell);

  // Four arrays on radial booms, as on the ESM.
  [[0, 1], [0, -1], [1, 0], [-1, 0]].forEach(([cy, cz]) => {
    const boom = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5 * scale, 0.5 * scale, 12 * scale, 10), metal,
    );
    boom.position.set(-3 * scale, cy * 14 * scale, cz * 14 * scale);
    if (cy) boom.rotation.x = 0; else boom.rotation.x = Math.PI / 2;
    group.add(boom);

    const wing = solarArray(30 * scale, 9 * scale, envMap);
    wing.position.set(-3 * scale, cy * 30 * scale, cz * 30 * scale);
    if (cy) wing.rotation.z = Math.PI / 2;
    else { wing.rotation.y = Math.PI / 2; wing.rotation.z = Math.PI / 2; }
    group.add(wing);
  });

  const hga = new THREE.Mesh(
    new THREE.SphereGeometry(3.4 * scale, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5),
    new THREE.MeshStandardMaterial({ color: 0xdfe5ec, roughness: 0.3, metalness: 0.75, envMap, side: THREE.DoubleSide }),
  );
  hga.position.set(-6 * scale, -11 * scale, 4 * scale);
  hga.rotation.set(Math.PI * 0.62, 0.3, 0);
  group.add(hga);

  return { group };
}

export function createBeaconStation({ scale = 1, envMap }) {
  const group = new THREE.Group();
  const dish = new THREE.Group();
  group.add(dish);

  loadModel('/models/dsn_70m.glb', 62 * scale, envMap, (model) => {
    if (model) { dish.add(model); return; }
    const fallback = new THREE.Mesh(
      new THREE.SphereGeometry(22 * scale, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.42),
      new THREE.MeshStandardMaterial({ color: 0xdde3ea, roughness: 0.34, metalness: 0.7, envMap, side: THREE.DoubleSide }),
    );
    fallback.rotation.x = Math.PI;
    dish.add(fallback);
  });

  // Receiving aperture — the point the beam actually terminates on.
  const rx = new THREE.Object3D();
  rx.position.set(0, 6 * scale, 0);
  group.add(rx);

  return { group, rxPoint: rx };
}

export function createSurveyRelay({ scale = 1, envMap }) {
  const group = new THREE.Group();
  loadModel('/models/hubble.glb', 40 * scale, envMap, (model) => {
    if (model) { group.add(model); return; }
    group.add(new THREE.Mesh(
      new THREE.CylinderGeometry(7 * scale, 7 * scale, 22 * scale, 28),
      new THREE.MeshStandardMaterial({ color: 0xc0c8d4, roughness: 0.3, metalness: 0.8, envMap }),
    ));
  });
  return { group };
}

export function createSmallBody({ scale = 1, envMap }) {
  const group = new THREE.Group();

  // Carbonaceous asteroids reflect only a few per cent of the light that hits
  // them. Rendered at the brightness of a default grey material, a small round
  // body reads unmistakably as a moon; the darkness is what makes it a rock.
  const regolith = new THREE.MeshStandardMaterial({
    color: 0x2e2a26, roughness: 0.99, metalness: 0.0,
    envMap, envMapIntensity: 0.25,
  });

  loadModel('/models/asteroid_bennu.glb', 30 * scale, envMap, (model) => {
    if (model) {
      model.traverse((o) => { if (o.isMesh) o.material = regolith; });
      group.add(model);
      return;
    }
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(13 * scale, 1), regolith);
    rock.scale.set(1.32, 0.84, 1.04);
    group.add(rock);
  });

  // Break the silhouette so it never resolves to a clean disc.
  group.scale.set(1.0, 0.86, 1.12);
  return { group };
}
