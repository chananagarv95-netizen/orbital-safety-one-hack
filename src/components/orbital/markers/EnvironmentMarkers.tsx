"use client";

/**
 * LOCAL ORBITAL ENVIRONMENT — what the selected candidate did to its neighbourhood.
 *
 * Each point is one screened encounter of the maneuvering object, placed at the
 * position the backend computed for that encounter's own time of closest
 * approach. Nothing here is synthesised: if a point is drawn, the engine
 * screened that conjunction, and the new / resolved / kept classification is the
 * externality report's.
 *
 * This is a set of discrete markers, not a density cloud and not a probability
 * field. The visual weighting follows the brief: new consequences are
 * highlighted, resolved ones are de-emphasised, unchanged ones stay quietly
 * visible so the neighbourhood still reads as populated.
 */

import { useMemo } from "react";
import * as THREE from "three";
import type { EnvironmentMarkerGeometry } from "../useSceneGeometry";

/**
 * Sizes are multiples of the caller's camera-derived symbol size. They are
 * generous because these encounters sit within a few tens of km of a ~6900 km
 * orbit: at true scale they would collapse onto the orbit line and read as
 * nothing at all. The markers are symbols, like every other marker in this
 * scene, and the viewport footer already says so.
 */
const STYLE = {
  new: { color: "#ff6b35", size: 5.0, opacity: 0.95 },
  resolved: { color: "#00ff88", size: 3.4, opacity: 0.45 },
  kept: { color: "#35e0ff", size: 2.6, opacity: 0.3 },
} as const;

function Layer({
  markers,
  kind,
  symbolKm,
}: {
  markers: EnvironmentMarkerGeometry[];
  kind: keyof typeof STYLE;
  symbolKm: number;
}) {
  const positions = useMemo(() => {
    const a = new Float32Array(markers.length * 3);
    markers.forEach((m, i) => {
      a[i * 3] = m.position.x;
      a[i * 3 + 1] = m.position.y;
      a[i * 3 + 2] = m.position.z;
    });
    return a;
  }, [markers]);

  if (!markers.length) return null;
  const style = STYLE[kind];

  return (
    <points frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        color={style.color}
        size={symbolKm * style.size}
        sizeAttenuation
        transparent
        opacity={style.opacity}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

export default function EnvironmentMarkers({
  markers,
  symbolKm,
}: {
  markers: EnvironmentMarkerGeometry[];
  /** Marker scale in km, derived from camera distance by the caller. */
  symbolKm: number;
}) {
  const byKind = useMemo(
    () => ({
      kept: markers.filter((m) => m.kind === "kept"),
      resolved: markers.filter((m) => m.kind === "resolved"),
      new: markers.filter((m) => m.kind === "new"),
    }),
    [markers],
  );

  if (!markers.length) return null;

  return (
    <group>
      {/* Draw order matters: kept and resolved first so new sits on top. */}
      <Layer markers={byKind.kept} kind="kept" symbolKm={symbolKm} />
      <Layer markers={byKind.resolved} kind="resolved" symbolKm={symbolKm} />
      <Layer markers={byKind.new} kind="new" symbolKm={symbolKm} />
    </group>
  );
}
