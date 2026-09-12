"use client";

/**
 * 3D orbital view using the existing OptiTrack R3F infrastructure (PlanetEarth, StarField,
 * StarSun) with backend-computed scene data in TEME km coordinates.
 *
 * Does NOT rewrite existing components — imports and uses them directly.
 * No orbital mechanics here: every position comes from the backend scene payload.
 */

import { Suspense, useMemo } from "react";
import { Canvas } from "@react-three/fiber";
import { Line, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import PlanetEarth from "@/components/three/PlanetEarth";
import StarField from "@/components/three/StarField";
import StarSun from "@/components/three/StarSun";
import TrajectoryTrack, { toVectors } from "./TrajectoryTrack";
import EncounterMarker from "./EncounterMarker";
import ManeuverMarker from "./ManeuverMarker";
import type { SceneData } from "@/api/client";

/* Earth radius in km — scene coordinates are TEME km (WGS-72 equatorial, as SGP4 uses) */
const EARTH_R_KM = 6378.135;
const SUN_DIR = new THREE.Vector3(1, 0.3, -0.5).normalize();
const SUN_POS = SUN_DIR.clone().multiplyScalar(200_000);

const PRIMARY_COLOR = "#00d4ff";
const SECONDARY_COLOR = "#ff6b35";
const POST_COLOR = "#00ff88";
const EXTRA_COLORS = ["#a78bfa", "#ffd700", "#ff2d55"];

interface Props {
  scene: SceneData | null;
  /** Shown over the canvas when there is nothing to draw yet. */
  emptyHint?: string;
}

export default function OrbitalScene({ scene, emptyHint }: Props) {
  return (
    <div className="relative w-full h-full min-h-[400px] rounded-xl overflow-hidden bg-[#01030a]">
      <Canvas
        camera={{
          position: [0, EARTH_R_KM * 1.2, EARTH_R_KM * 3],
          fov: 45,
          near: 10,
          far: 1_000_000,
        }}
        gl={{ antialias: true, alpha: false, toneMapping: THREE.ACESFilmicToneMapping }}
      >
        <Suspense fallback={null}>
          <SceneContent scene={scene} />
        </Suspense>
      </Canvas>

      {!scene && (
        <div className="absolute inset-0 flex items-end justify-center pb-8 pointer-events-none">
          <div className="glass-panel rounded-lg px-4 py-2 text-[11px] font-mono text-star-white/60 tracking-wide">
            {emptyHint ?? "Select a tracked object and run analysis."}
          </div>
        </div>
      )}
    </div>
  );
}

function SceneContent({ scene }: { scene: SceneData | null }) {
  /* Tracks: pre-maneuver objects first (stable colours), post-maneuver rendered dashed. */
  const tracks = useMemo(() => {
    if (!scene?.tracks) return [];
    const entries = Object.entries(scene.tracks);
    let extra = 0;
    return entries.map(([id, track], index) => {
      const isPost = id.includes(":post_maneuver");
      const base = id.replace(":post_maneuver", "");
      const color = isPost
        ? POST_COLOR
        : index === 0
          ? PRIMARY_COLOR
          : index === 1
            ? SECONDARY_COLOR
            : EXTRA_COLORS[extra++ % EXTRA_COLORS.length];
      return {
        id,
        positions: track.position_teme_km,
        color,
        label: isPost ? `${base} POST-MANEUVER` : base,
        dashed: isPost,
      };
    });
  }, [scene]);

  /* 3-sigma uncertainty corridor: nominal track +/- the backend's radial axis. */
  const corridors = useMemo(() => {
    if (!scene?.corridors || !scene?.tracks) return [];
    const out: { id: string; upper: THREE.Vector3[]; lower: THREE.Vector3[]; color: string }[] = [];
    for (const [id, corridor] of Object.entries(scene.corridors)) {
      const track = scene.tracks[id];
      if (!track) continue;
      const centre = toVectors(track.position_teme_km);
      const axis = toVectors(corridor.radial_axis_km);
      const n = Math.min(centre.length, axis.length);
      if (n < 2) continue;
      const upper: THREE.Vector3[] = [];
      const lower: THREE.Vector3[] = [];
      for (let i = 0; i < n; i++) {
        upper.push(centre[i].clone().add(axis[i]));
        lower.push(centre[i].clone().sub(axis[i]));
      }
      out.push({
        id,
        upper,
        lower,
        color: out.length === 0 ? PRIMARY_COLOR : SECONDARY_COLOR,
      });
    }
    return out;
  }, [scene]);

  return (
    <>
      <ambientLight intensity={0.15} color="#8ea6c8" />
      <directionalLight position={[SUN_POS.x, SUN_POS.y, SUN_POS.z]} intensity={2} color="#fff2dc" />

      <StarField count={6000} innerRadius={300_000} outerRadius={800_000} />

      <group position={[SUN_POS.x, SUN_POS.y, SUN_POS.z]}>
        <StarSun radius={5000} />
      </group>

      <PlanetEarth radius={EARTH_R_KM} sunPosition={SUN_POS} />

      {/* Uncertainty corridor (3-sigma radial envelope from the backend covariance model) */}
      {corridors.map((c) => (
        <group key={`corridor-${c.id}`}>
          <Line points={c.upper} color={c.color} lineWidth={0.8} transparent opacity={0.22} />
          <Line points={c.lower} color={c.color} lineWidth={0.8} transparent opacity={0.22} />
        </group>
      ))}

      {/* Backend trajectory tracks (pre and post maneuver) */}
      {tracks.map((t) => (
        <TrajectoryTrack
          key={t.id}
          positions={t.positions}
          color={t.color}
          label={t.label}
          dashed={t.dashed}
          lineWidth={t.dashed ? 2 : 1.5}
          opacity={t.dashed ? 0.9 : 0.7}
        />
      ))}

      <EncounterMarker encounter={scene?.encounter ?? null} />
      <ManeuverMarker maneuver={scene?.maneuver ?? null} />

      <OrbitControls
        enableDamping
        dampingFactor={0.08}
        minDistance={EARTH_R_KM * 1.05}
        maxDistance={EARTH_R_KM * 20}
        enablePan={false}
      />
    </>
  );
}
