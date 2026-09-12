"use client";

/**
 * 3D orbital view using the existing OptiTrack R3F infrastructure (PlanetEarth, StarField,
 * StarSun) with backend-computed scene data in TEME km coordinates.
 *
 * Does NOT rewrite existing components — imports and uses them directly.
 * No orbital mechanics here: every position comes from the backend scene payload.
 *
 * Two camera framings, because the two things worth seeing differ in scale by four orders of
 * magnitude: the orbits (~7000 km) and the encounter itself (~1 km miss, ~3 km after a burn).
 * Both draw the SAME backend geometry at TRUE scale — only the camera and the marker sizes
 * change. Nothing is exaggerated to make the separation look bigger than it is.
 */

import { Suspense, useEffect, useMemo, useState } from "react";
import { Canvas, useThree } from "@react-three/fiber";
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

/** Camera distance from the orbit view target, in km. */
const ORBIT_VIEW_KM = EARTH_R_KM * 3;
/** Camera distance from the encounter point, in km. Chosen so a few-km miss fills the frame. */
const ENCOUNTER_VIEW_KM = 60;
/** Marker/label sizes are authored for the orbit view and scaled down for the encounter view. */
const ENCOUNTER_MARKER_SCALE = ENCOUNTER_VIEW_KM / ORBIT_VIEW_KM;

const PRIMARY_COLOR = "#00d4ff";
const SECONDARY_COLOR = "#ff6b35";
const POST_COLOR = "#00ff88";
const EXTRA_COLORS = ["#a78bfa", "#ffd700", "#ff2d55"];

type View = "orbit" | "encounter";

interface Props {
  scene: SceneData | null;
  /** Shown over the canvas when there is nothing to draw yet. */
  emptyHint?: string;
}

function finiteVec(v: (number | null)[] | undefined): THREE.Vector3 | null {
  if (!v || v.length < 3) return null;
  const [x, y, z] = v;
  if (typeof x !== "number" || typeof y !== "number" || typeof z !== "number") return null;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return null;
  return new THREE.Vector3(x, y, z);
}

export default function OrbitalScene({ scene, emptyHint }: Props) {
  const [view, setView] = useState<View>("orbit");

  const encounterPoint = useMemo(
    () => finiteVec(scene?.encounter?.primary_position_teme_km),
    [scene],
  );

  // An encounter framing is meaningless without an encounter; fall back to the orbit view.
  const active: View = view === "encounter" && encounterPoint ? "encounter" : "orbit";
  const target = active === "encounter" && encounterPoint ? encounterPoint : new THREE.Vector3(0, 0, 0);
  const distanceKm = active === "encounter" ? ENCOUNTER_VIEW_KM : ORBIT_VIEW_KM;
  const markerScale = active === "encounter" ? ENCOUNTER_MARKER_SCALE : 1;

  return (
    <div className="relative w-full h-full min-h-[400px] rounded-xl overflow-hidden bg-[#01030a]">
      <Canvas
        camera={{ position: [0, ORBIT_VIEW_KM * 0.4, ORBIT_VIEW_KM], fov: 45, near: 10, far: 1_000_000 }}
        dpr={[1, 1.75]}
        gl={{
          antialias: true,
          alpha: false,
          powerPreference: "high-performance",
          toneMapping: THREE.ACESFilmicToneMapping,
        }}
      >
        <Suspense fallback={null}>
          <SceneContent scene={scene} markerScale={markerScale} labelOffsetKm={distanceKm * 0.05} />
          <CameraRig target={target} distanceKm={distanceKm} />
        </Suspense>
      </Canvas>

      {/* View switch — only offered once the backend has returned an encounter to look at. */}
      {encounterPoint && (
        <div className="absolute top-3 left-3 flex rounded-lg overflow-hidden border border-white/10 bg-space-deep/70 backdrop-blur-sm">
          {(["orbit", "encounter"] as const).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              className={`px-3 py-1.5 text-[10px] font-mono tracking-widest transition-colors ${
                active === v
                  ? "bg-plasma-blue/20 text-plasma-blue"
                  : "text-star-white/50 hover:text-star-white/80"
              }`}
            >
              {v === "orbit" ? "ORBIT VIEW" : "ENCOUNTER VIEW"}
            </button>
          ))}
        </div>
      )}

      {/* The honest scale caveat: at orbit scale a few km of separation is sub-pixel. */}
      {encounterPoint && (
        <div className="absolute bottom-3 left-3 text-[10px] font-mono text-star-white/45 pointer-events-none">
          {active === "encounter"
            ? `true scale · camera ${ENCOUNTER_VIEW_KM} km from closest approach`
            : "true scale · separation at closest approach is smaller than one pixel at this range"}
        </div>
      )}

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

/**
 * Moves the camera when the framing changes and keeps the near plane proportional to the
 * viewing distance — at 60 km a 10 km near plane would clip away the entire encounter.
 */
function CameraRig({ target, distanceKm }: { target: THREE.Vector3; distanceKm: number }) {
  // The store getter (not the camera itself) — the camera is mutated imperatively below, which
  // is the R3F idiom but not something a value read reactively out of a hook may be used for.
  const get = useThree((s) => s.get);
  const key = `${target.x.toFixed(3)},${target.y.toFixed(3)},${target.z.toFixed(3)},${distanceKm}`;

  useEffect(() => {
    const camera = get().camera as THREE.PerspectiveCamera;
    // Keep the current viewing direction, just re-seat it around the new target at the new range.
    const dir = camera.position.clone().sub(target);
    if (dir.lengthSq() === 0) dir.set(0, 0.4, 1);
    camera.position.copy(target).add(dir.normalize().multiplyScalar(distanceKm));
    camera.near = distanceKm / 1000;
    camera.far = Math.max(1_000_000, distanceKm * 100);
    camera.updateProjectionMatrix();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, get]);

  return (
    <OrbitControls
      // Remount on a framing change so the controls pick up the new target cleanly.
      key={key}
      target={[target.x, target.y, target.z]}
      enableDamping
      dampingFactor={0.08}
      minDistance={distanceKm / 20}
      maxDistance={distanceKm * 6}
      enablePan={false}
    />
  );
}

function SceneContent({
  scene,
  markerScale,
  labelOffsetKm,
}: {
  scene: SceneData | null;
  markerScale: number;
  labelOffsetKm: number;
}) {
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
          markerScale={markerScale}
        />
      ))}

      <EncounterMarker
        encounter={scene?.encounter ?? null}
        markerScale={markerScale}
        labelOffsetKm={labelOffsetKm}
      />
      <ManeuverMarker maneuver={scene?.maneuver ?? null} markerScale={markerScale} />
    </>
  );
}
