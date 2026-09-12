"use client";

/**
 * Marks the simulated burn in the 3D scene: burn point + delta-v direction.
 *
 * Everything comes from the backend scene payload (scene.maneuver). The arrow shows the burn
 * DIRECTION only — its length is a fixed visual scale, never a physical one — while the label
 * carries the true magnitude in m/s. Nothing is computed here.
 */

import { useMemo } from "react";
import { Line } from "@react-three/drei";
import * as THREE from "three";
import GlowSprite from "@/components/three/GlowSprite";
import SpatialLabel from "@/components/three/SpatialLabel";
import type { SceneManeuver } from "@/api/client";

/** Visual length of the delta-v arrow in scene km (direction indicator, not to scale). */
const ARROW_KM = 900;
const SAFE_COLOR = "#00ff88";
const UNVERIFIED_COLOR = "#ffd700";

function finiteVec(v: (number | null)[] | undefined): THREE.Vector3 | null {
  if (!v || v.length < 3) return null;
  const [x, y, z] = v;
  if (typeof x !== "number" || typeof y !== "number" || typeof z !== "number") return null;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return null;
  return new THREE.Vector3(x, y, z);
}

interface Props {
  maneuver: SceneManeuver | null | undefined;
  /** 1 in the orbit view; shrunk in the encounter view so the marker stays readable. */
  markerScale?: number;
}

export default function ManeuverMarker({ maneuver, markerScale = 1 }: Props) {
  const burn = useMemo(() => finiteVec(maneuver?.burn_position_teme_km), [maneuver]);
  const arrow = useMemo(() => {
    const dv = finiteVec(maneuver?.delta_v_teme_m_s);
    if (!burn || !dv || dv.length() === 0) return null;
    const length = ARROW_KM * markerScale;
    return [burn, burn.clone().add(dv.normalize().multiplyScalar(length))] as [THREE.Vector3, THREE.Vector3];
  }, [burn, maneuver, markerScale]);

  if (!maneuver || !burn) return null;

  const color = maneuver.safe ? SAFE_COLOR : UNVERIFIED_COLOR;
  const burnTime = maneuver.burn_time_utc?.replace("T", " ").replace(/\.\d+Z?$/, "Z") ?? "";

  return (
    <group>
      <group position={[burn.x, burn.y, burn.z]}>
        <GlowSprite color={color} size={160 * markerScale} opacity={0.7} />
      </group>

      {arrow && <Line points={arrow} color={color} lineWidth={2.5} transparent opacity={0.9} />}

      {arrow && (
        <group position={[arrow[1].x, arrow[1].y + 90 * markerScale, arrow[1].z]}>
          <SpatialLabel
            text={`BURN ${maneuver.delta_v_m_s.toFixed(3)} m/s`}
            sub={`${maneuver.direction.replace(/_/g, " ").toLowerCase()} · ${burnTime}`}
            color={color}
          />
        </group>
      )}
    </group>
  );
}
