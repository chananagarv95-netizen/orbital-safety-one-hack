"use client";

/**
 * Turns the backend scene payload into render-ready geometry — ONCE.
 *
 * Both visualisation variants consume this hook, so there is exactly one
 * interpretation of the backend data in the product. A variant may choose how
 * to draw a track; it may not choose where the track is.
 *
 * NO ORBITAL MECHANICS HERE. Every position is a backend TEME kilometre used
 * verbatim as a scene coordinate. The only transforms are presentation-level:
 * dropping non-finite samples the backend marked as failed propagation, and
 * normalising the delta-v vector to a unit direction (its true magnitude is
 * carried separately and always labelled in m/s).
 */

import { useMemo } from "react";
import * as THREE from "three";
import type { SceneData } from "@/api/client";

/** Earth equatorial radius, WGS-72 — the value SGP4 itself uses. */
export const EARTH_R_KM = 6378.135;

export type TrackRole = "tracked" | "secondary" | "post-maneuver";

export interface TrackGeometry {
  id: string;
  /** Object id without the ":post_maneuver" suffix. */
  objectId: string;
  role: TrackRole;
  points: THREE.Vector3[];
}

export interface CorridorGeometry {
  objectId: string;
  role: TrackRole;
  upper: THREE.Vector3[];
  lower: THREE.Vector3[];
  /** Mean 3-sigma radial half-width, km — for the honest caption. */
  halfWidthKm: number;
}

export interface EncounterGeometry {
  primary: THREE.Vector3;
  secondary: THREE.Vector3 | null;
  missDistanceKm: number;
  tcaUtc: string;
  riskLevel: string;
  /** Midpoint of the two objects — the natural camera target for the encounter. */
  focus: THREE.Vector3;
}

export interface ManeuverGeometry {
  burn: THREE.Vector3;
  /** Unit vector. Magnitude is deltaVmS, never encoded in the arrow length. */
  direction: THREE.Vector3;
  deltaVmS: number;
  directionLabel: string;
  burnTimeUtc: string;
  safe: boolean;
  verificationStatus: string;
  postMissDistanceKm: number | null;
}

/** A neighbourhood encounter, classified by what the selected burn did to it. */
export interface EnvironmentMarkerGeometry {
  position: THREE.Vector3;
  kind: "new" | "resolved" | "kept";
  name: string;
  missDistanceKm: number;
  riskLevel: string;
  tcaUtc: string;
}

export interface SceneGeometry {
  tracks: TrackGeometry[];
  corridors: CorridorGeometry[];
  encounter: EncounterGeometry | null;
  maneuver: ManeuverGeometry | null;
  /** Empty unless the scene was requested for a specific candidate. */
  environment: EnvironmentMarkerGeometry[];
  /** True once there is anything at all to draw. */
  hasContent: boolean;
}

/** Drops nulls and non-finite samples; the backend emits null for failed propagation. */
export function toVectors(points: (number | null)[][] | undefined): THREE.Vector3[] {
  if (!points) return [];
  const out: THREE.Vector3[] = [];
  for (const p of points) {
    if (!p || p.length < 3) continue;
    const [x, y, z] = p;
    if (typeof x !== "number" || typeof y !== "number" || typeof z !== "number") continue;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    out.push(new THREE.Vector3(x, y, z));
  }
  return out;
}

function finiteVec(v: (number | null)[] | undefined): THREE.Vector3 | null {
  if (!v || v.length < 3) return null;
  const [x, y, z] = v;
  if (typeof x !== "number" || typeof y !== "number" || typeof z !== "number") return null;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return null;
  return new THREE.Vector3(x, y, z);
}

export function useSceneGeometry(
  scene: SceneData | null,
  trackedObjectId?: string | null,
): SceneGeometry {
  return useMemo<SceneGeometry>(() => {
    if (!scene) {
      return { tracks: [], corridors: [], encounter: null, maneuver: null, environment: [], hasContent: false };
    }

    // Which object is "ours": the one the backend maneuvered, else the caller's
    // tracked id, else the first track the backend listed.
    const entries = Object.entries(scene.tracks ?? {});
    const primaryId =
      scene.maneuver?.object_id ??
      trackedObjectId ??
      entries.find(([id]) => !id.includes(":post_maneuver"))?.[0] ??
      null;

    const roleOf = (id: string): TrackRole =>
      id.includes(":post_maneuver") ? "post-maneuver" : id === primaryId ? "tracked" : "secondary";

    const tracks: TrackGeometry[] = entries.map(([id, track]) => ({
      id,
      objectId: id.replace(":post_maneuver", ""),
      role: roleOf(id),
      points: toVectors(track.position_teme_km),
    }));

    const corridors: CorridorGeometry[] = [];
    for (const [id, corridor] of Object.entries(scene.corridors ?? {})) {
      const track = scene.tracks?.[id];
      if (!track) continue;
      const centre = toVectors(track.position_teme_km);
      const axis = toVectors(corridor.radial_axis_km);
      const n = Math.min(centre.length, axis.length);
      if (n < 2) continue;
      const upper: THREE.Vector3[] = [];
      const lower: THREE.Vector3[] = [];
      let widthSum = 0;
      for (let i = 0; i < n; i++) {
        upper.push(centre[i].clone().add(axis[i]));
        lower.push(centre[i].clone().sub(axis[i]));
        widthSum += axis[i].length();
      }
      corridors.push({
        objectId: id,
        role: roleOf(id),
        upper,
        lower,
        halfWidthKm: widthSum / n,
      });
    }

    let encounter: EncounterGeometry | null = null;
    const e = scene.encounter;
    if (e) {
      const primary = finiteVec(e.primary_position_teme_km);
      if (primary) {
        const secondary = finiteVec(e.secondary_position_teme_km);
        encounter = {
          primary,
          secondary,
          missDistanceKm: e.miss_distance_km,
          tcaUtc: e.tca_utc,
          riskLevel: e.risk_level,
          focus: secondary ? primary.clone().add(secondary).multiplyScalar(0.5) : primary.clone(),
        };
      }
    }

    // Markers are placed exactly where the backend says the encounter happens;
    // nothing is interpolated and no encounter is synthesised here.
    const environment: EnvironmentMarkerGeometry[] = [];
    const env = scene.environment;
    if (env) {
      for (const [kind, list] of [
        ["kept", env.kept],
        ["resolved", env.resolved],
        ["new", env.new],
      ] as const) {
        for (const m of list) {
          const [x, y, z] = m.position_teme_km;
          if (![x, y, z].every(Number.isFinite)) continue;
          environment.push({
            position: new THREE.Vector3(x, y, z),
            kind,
            name: m.name,
            missDistanceKm: m.miss_distance_km,
            riskLevel: m.risk_level,
            tcaUtc: m.tca_utc,
          });
        }
      }
    }

    let maneuver: ManeuverGeometry | null = null;
    const m = scene.maneuver;
    if (m) {
      const burn = finiteVec(m.burn_position_teme_km);
      const dv = finiteVec(m.delta_v_teme_m_s);
      if (burn && dv && dv.lengthSq() > 0) {
        maneuver = {
          burn,
          direction: dv.clone().normalize(),
          deltaVmS: m.delta_v_m_s,
          directionLabel: m.direction,
          burnTimeUtc: m.burn_time_utc,
          safe: m.safe,
          verificationStatus: m.verification_status,
          postMissDistanceKm: m.post_miss_distance_km ?? null,
        };
      }
    }

    return {
      tracks,
      corridors,
      encounter,
      maneuver,
      environment,
      hasContent: tracks.length > 0 || encounter !== null,
    };
  }, [scene, trackedObjectId]);
}
