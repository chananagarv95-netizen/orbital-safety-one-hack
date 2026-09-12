/**
 * Mission scene configuration — the single source of truth for what exists
 * in the 3D world, shared by the scene graph and the UI chrome so the
 * object selector, labels and focus targets can never drift apart.
 *
 * IMPORTANT — this is a VISUALISATION layout, not simulation output and not
 * a physical ephemeris. Radii, periods and inclinations here are chosen for
 * spatial legibility (so orbits read clearly at screen scale); they are
 * scene units, not kilometres, and nothing here is presented to the user as
 * measured data. The validated tracking simulation lives in `src/sim/` and
 * is entirely separate from this file.
 */

import * as THREE from "three";

export const EARTH_RADIUS = 6;
/**
 * The Sun sits in the same hemisphere as the default camera (+x, +y, mildly
 * -z) so the planet's lit face is the one you actually see on arrival, with
 * the terminator running down the far limb — the framing in the mission
 * reference. Far enough out to read as a distant star, not a nearby lamp.
 */
export const SUN_POSITION = new THREE.Vector3(96, 40, -58);
export const SUN_RADIUS = 8;
/** Camera distance for the default, nothing-selected overview. */
export const OVERVIEW_DISTANCE = 31;
/**
 * Look-at offset for the overview. Aiming the camera to the +x side of
 * Earth pushes the planet left in frame and opens the right-hand space for
 * the spacecraft and Sun — the composition in the mission reference.
 */
export const OVERVIEW_FOCUS = new THREE.Vector3(7.5, 1.5, 0);

export type OrbitId = "leo" | "geo" | "transfer" | "survey";

export interface OrbitConfig {
  id: OrbitId;
  label: string;
  /** Semi-major / semi-minor in scene units. */
  a: number;
  b: number;
  /** Orbital plane tilt, radians. */
  inclination: number;
  /** Rotation of the ellipse within its plane, radians. */
  argument: number;
  /** Centre offset along the major axis (0 = centred on Earth). */
  offset: number;
  color: string;
  opacity: number;
  dashed: boolean;
  /** Radians per second — visualisation pacing only. */
  rate: number;
}

export const ORBITS: OrbitConfig[] = [
  {
    id: "leo",
    label: "LEO ORBIT",
    a: 9.2,
    b: 9.2,
    inclination: 0.34,
    argument: 0.2,
    offset: 0,
    color: "#22d3ee",
    opacity: 0.5,
    dashed: false,
    rate: 0.085,
  },
  {
    id: "geo",
    label: "GEO ORBIT",
    a: 19.5,
    b: 18.6,
    inclination: -0.22,
    argument: 0.9,
    offset: 0,
    color: "#a78bfa",
    opacity: 0.36,
    dashed: false,
    rate: 0.032,
  },
  {
    id: "transfer",
    label: "TRANSFER TRAJECTORY",
    a: 27,
    b: 13.5,
    inclination: 0.16,
    argument: -0.35,
    offset: 7,
    color: "#fb923c",
    opacity: 0.45,
    dashed: true,
    rate: 0.045,
  },
  {
    id: "survey",
    label: "SURVEY TRACK",
    a: 24,
    b: 15,
    inclination: 0.62,
    argument: 2.3,
    offset: -3,
    color: "#94a3b8",
    opacity: 0.22,
    dashed: true,
    rate: 0.027,
  },
];

/** Position on an orbit at parameter `t` (radians), in world space. */
export function orbitPoint(
  o: OrbitConfig,
  t: number,
  out = new THREE.Vector3(),
): THREE.Vector3 {
  const x = Math.cos(t) * o.a + o.offset;
  const z = Math.sin(t) * o.b;
  out.set(x, 0, z);
  // Apply argument (spin within plane) then inclination (tilt the plane).
  out.applyAxisAngle(new THREE.Vector3(0, 1, 0), o.argument);
  out.applyAxisAngle(new THREE.Vector3(0, 0, 1), o.inclination);
  return out;
}

export function orbitCurvePoints(o: OrbitConfig, segments = 220): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= segments; i++) {
    pts.push(orbitPoint(o, (i / segments) * Math.PI * 2));
  }
  return pts;
}

export type ObjectId =
  | "earth"
  | "optitrack"
  | "artemis"
  | "dsn"
  | "asteroid"
  | "survey_sat";

export interface MissionObjectConfig {
  id: ObjectId;
  name: string;
  subtitle: string;
  kind: "Planet" | "Spacecraft" | "Ground Asset" | "Small Body";
  /** GLB under /public/models, or null for procedurally-built geometry. */
  model: string | null;
  /** Longest-axis size in scene units after auto-normalisation. */
  span: number;
  /** Which orbit it rides, if any. */
  orbit: OrbitId | null;
  /** Phase offset along that orbit, radians. */
  phase: number;
  /** Fixed world position, for objects not on an orbit. */
  fixed?: [number, number, number];
  accent: string;
  /** How far back the camera sits when this object is focused. */
  focusDistance: number;
}

export const MISSION_OBJECTS: MissionObjectConfig[] = [
  {
    id: "earth",
    name: "EARTH",
    subtitle: "PRIMARY BODY",
    kind: "Planet",
    model: null,
    span: EARTH_RADIUS * 2,
    orbit: null,
    phase: 0,
    fixed: [0, 0, 0],
    accent: "#38bdf8",
    focusDistance: 22,
  },
  {
    id: "optitrack",
    name: "OPTITRACK LLCD",
    subtitle: "OPTICAL TERMINAL",
    kind: "Spacecraft",
    model: "/models/llcd.glb",
    span: 2.4,
    orbit: "leo",
    phase: 0.18,
    accent: "#22d3ee",
    focusDistance: 6.5,
  },
  {
    id: "artemis",
    name: "ARTEMIS II",
    subtitle: "CREW VEHICLE",
    kind: "Spacecraft",
    model: null, // built as Orion-like geometry — see OrionCraft.tsx
    span: 2.2,
    orbit: "transfer",
    phase: 5.65,
    accent: "#93c5fd",
    focusDistance: 6,
  },
  {
    id: "dsn",
    name: "DSN BEACON",
    subtitle: "GOLDSTONE",
    kind: "Ground Asset",
    model: "/models/dsn_70m.glb",
    span: 3.2,
    orbit: "geo",
    phase: 5.1,
    accent: "#fbbf24",
    focusDistance: 8,
  },
  {
    id: "survey_sat",
    name: "SURVEY SAT",
    subtitle: "OPTICAL RELAY",
    kind: "Spacecraft",
    model: "/models/hubble.glb",
    span: 2.6,
    orbit: "survey",
    phase: 3.6,
    accent: "#cbd5e1",
    focusDistance: 7,
  },
  {
    id: "asteroid",
    name: "ASTEROID",
    subtitle: "TRACK CANDIDATE",
    kind: "Small Body",
    model: "/models/asteroid_bennu.glb",
    span: 1.9,
    orbit: null,
    phase: 0,
    fixed: [21, -8.5, 12],
    accent: "#a8a29e",
    focusDistance: 5.5,
  },
];

export const OBJECTS_BY_ID = Object.fromEntries(
  MISSION_OBJECTS.map((o) => [o.id, o]),
) as Record<ObjectId, MissionObjectConfig>;

/** The optical link runs terminal → target. */
export const LINK_SOURCE: ObjectId = "optitrack";
export const LINK_TARGET: ObjectId = "artemis";
