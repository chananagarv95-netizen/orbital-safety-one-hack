/**
 * The visual language of the orbital scene.
 *
 * Every object class is distinguishable WITHOUT relying on colour: line weight,
 * dash pattern, opacity, marker geometry and label all differ too. Colour is
 * the fastest cue for someone who can use it, never the only one.
 *
 * Shared by both visualisation variants so the two never disagree about what a
 * thing means — only about how richly it is rendered.
 */

import type { TrackRole } from "./useSceneGeometry";

export interface RoleStyle {
  color: string;
  /** Line width in drei <Line> units. */
  lineWidth: number;
  dashed: boolean;
  dashScale?: number;
  opacity: number;
  /** Marker shape — deliberately different silhouettes, not just tints. */
  marker: "octahedron" | "tetrahedron" | "ring";
  label: string;
  /** One line explaining the class, for the scene legend. */
  meaning: string;
}

export const ROLE_STYLE: Record<TrackRole, RoleStyle> = {
  tracked: {
    color: "#35e0ff",
    lineWidth: 2,
    dashed: false,
    opacity: 0.9,
    marker: "octahedron",
    label: "TRACKED SPACECRAFT",
    meaning: "The object under analysis. Solid track, regular silhouette.",
  },
  secondary: {
    color: "#ff8c42",
    lineWidth: 1.2,
    dashed: true,
    dashScale: 0.02,
    opacity: 0.7,
    marker: "tetrahedron",
    label: "SECONDARY OBJECT",
    meaning: "The conjuncting object. Finely dashed track, irregular silhouette.",
  },
  "post-maneuver": {
    color: "#00ff88",
    lineWidth: 2.4,
    dashed: true,
    dashScale: 0.006,
    opacity: 0.95,
    marker: "ring",
    label: "POST-MANEUVER TRACK",
    meaning: "Where the spacecraft goes if the maneuver is executed.",
  },
};

/** Exactly the backend's four risk levels — no invented tiers. */
export const RISK_COLOR: Record<string, string> = {
  LOW: "#00ff88",
  WATCH: "#ffd700",
  ELEVATED: "#ff8c42",
  CRITICAL: "#ff2d55",
};

export const CORRIDOR_COLOR = "#8b5cf6";
export const BURN_COLOR_SAFE = "#00ff88";
export const BURN_COLOR_UNVERIFIED = "#ffd700";

/** Legend rows rendered in the scene HUD. */
export const LEGEND: { label: string; meaning: string; color: string; dashed: boolean }[] = [
  { ...pick("tracked") },
  { ...pick("secondary") },
  { ...pick("post-maneuver") },
  {
    label: "3σ UNCERTAINTY CORRIDOR",
    meaning: "Radial envelope from the assumed covariance model.",
    color: CORRIDOR_COLOR,
    dashed: false,
  },
];

function pick(role: TrackRole) {
  const s = ROLE_STYLE[role];
  return { label: s.label, meaning: s.meaning, color: s.color, dashed: s.dashed };
}
