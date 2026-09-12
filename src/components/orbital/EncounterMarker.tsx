"use client";

/**
 * Marks the closest-approach geometry in the 3D scene: primary and secondary positions at TCA.
 * All values come from the backend scene payload; null samples are filtered.
 */

import GlowSprite from "@/components/three/GlowSprite";
import SpatialLabel from "@/components/three/SpatialLabel";
import type { MaybeVec3, SceneEncounter } from "@/api/client";

const RISK_COLORS: Record<string, string> = {
  LOW: "#00ff88",
  WATCH: "#ffd700",
  ELEVATED: "#ff6b35",
  CRITICAL: "#ff2d55",
};

function finite(v: MaybeVec3 | undefined): [number, number, number] | null {
  if (!v || v.length < 3) return null;
  const [x, y, z] = v;
  if (typeof x !== "number" || typeof y !== "number" || typeof z !== "number") return null;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return null;
  return [x, y, z];
}

interface Props {
  encounter: SceneEncounter | null | undefined;
  /** 1 in the orbit view; shrunk in the encounter view so markers stay true to scale. */
  markerScale?: number;
  /**
   * How far apart to push the two labels, in km. The objects themselves are typically well
   * under a kilometre apart at closest approach, so this must be a fraction of the CAMERA
   * DISTANCE — scaling it with the marker size leaves the labels a few pixels apart and they
   * still render on top of each other.
   */
  labelOffsetKm?: number;
}

export default function EncounterMarker({
  encounter,
  markerScale = 1,
  labelOffsetKm = 120,
}: Props) {
  if (!encounter) return null;

  const primary = finite(encounter.primary_position_teme_km);
  if (!primary) return null;
  const secondary = finite(encounter.secondary_position_teme_km);

  const color = RISK_COLORS[encounter.risk_level] ?? "#ffd700";
  const miss = Number.isFinite(encounter.miss_distance_km)
    ? `${encounter.miss_distance_km.toFixed(3)} km`
    : "";
  const tca = encounter.tca_utc ? encounter.tca_utc.replace("T", " ").replace(/\.\d+Z?$/, "Z") : "TCA";

  /* The two objects are typically well under a kilometre apart at TCA, so the labels are pushed
     to opposite sides — otherwise they render on top of each other and read as a glitch. */
  const offset = labelOffsetKm;

  return (
    <group>
      <group position={primary}>
        <GlowSprite color={color} size={200 * markerScale} opacity={0.6} />
        <group position={[0, offset, 0]}>
          <SpatialLabel text="TCA" sub={`${tca}${miss ? ` · miss: ${miss}` : ""}`} color={color} />
        </group>
      </group>

      {secondary && (
        <group position={secondary}>
          <GlowSprite color="#ff6b35" size={120 * markerScale} opacity={0.5} />
          <group position={[0, -offset, 0]}>
            <SpatialLabel text="SECONDARY" sub={miss ? `separation ${miss}` : undefined} color="#ff6b35" dim />
          </group>
        </group>
      )}
    </group>
  );
}
