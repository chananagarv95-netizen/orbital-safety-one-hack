"use client";

/**
 * Orbital viewport — the shell both visualisation variants render inside.
 *
 * Owns everything that is NOT a look: the canvas, the two camera framings, the
 * scale-derived symbol sizing, the HUD, the legend and the scale caption.
 * Variant A and Variant B differ only in what they draw; they receive the same
 * geometry object and the same sizing numbers.
 *
 * SCALE HONESTY, stated once and enforced here:
 *  - every position is the backend's, in TEME kilometres, used verbatim;
 *  - nothing is pushed apart to make an encounter legible — instead there is a
 *    second camera framing that flies to the encounter and views it at true
 *    scale;
 *  - markers and the delta-v arrow are SYMBOLS whose size comes from the
 *    camera distance, never from a physical quantity, and the caption says so.
 */

import { Suspense, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import EnhancedScene from "./variants/EnhancedScene";
import CinematicScene from "./variants/CinematicScene";
import { useSceneGeometry, EARTH_R_KM } from "./useSceneGeometry";
import { LEGEND } from "./semantics";
import {
  DEFAULT_VIEW_MODE,
  VARIANT_LABEL,
  type OrbitalViewMode,
} from "./viewMode";
import type { SceneData } from "@/api/client";
import { Globe2, Crosshair, Layers, Info } from "lucide-react";

/** Camera distance from the orbit-view target, km. */
const ORBIT_VIEW_KM = EARTH_R_KM * 3;
/** Camera distance from the encounter point, km. Frames a few-km separation. */
const ENCOUNTER_VIEW_KM = 60;

type Framing = "orbit" | "encounter";

interface Props {
  scene: SceneData | null;
  trackedObjectId?: string | null;
  /** Shown over the canvas when there is nothing to draw yet. */
  emptyHint?: string;
  /** Starting variant; the viewer can still switch. */
  initialVariant?: OrbitalViewMode;
  className?: string;
}

export default function OrbitalScene({
  scene,
  trackedObjectId,
  emptyHint,
  initialVariant,
  className = "",
}: Props) {
  const [variant, setVariant] = useState<OrbitalViewMode>(initialVariant ?? DEFAULT_VIEW_MODE);
  const [framing, setFraming] = useState<Framing>("orbit");
  const [legendOpen, setLegendOpen] = useState(false);
  const reduceMotion = usePrefersReducedMotion();

  const geometry = useSceneGeometry(scene, trackedObjectId);

  // An encounter framing is meaningless without an encounter.
  const canFocus = geometry.encounter !== null;
  const active: Framing = framing === "encounter" && canFocus ? "encounter" : "orbit";

  const target = useMemo(
    () =>
      active === "encounter" && geometry.encounter
        ? geometry.encounter.focus.clone()
        : new THREE.Vector3(0, 0, 0),
    [active, geometry.encounter],
  );
  const distanceKm = active === "encounter" ? ENCOUNTER_VIEW_KM : ORBIT_VIEW_KM;

  // Symbols scale with the camera so they stay legible at both framings, and
  // so they can never be read as a physical size.
  const symbolKm = distanceKm * 0.006;
  const labelOffsetKm = distanceKm * 0.05;

  const Variant = variant === "cinematic" ? CinematicScene : EnhancedScene;

  return (
    <div className={`relative w-full h-full min-h-[380px] overflow-hidden bg-void ${className}`}>
      <Canvas
        camera={{
          position: [0, ORBIT_VIEW_KM * 0.42, ORBIT_VIEW_KM],
          fov: 42,
          near: ORBIT_VIEW_KM / 1000,
          far: 2_000_000,
        }}
        dpr={[1, 1.75]}
        gl={{
          antialias: true,
          alpha: false,
          powerPreference: "high-performance",
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.05,
        }}
      >
        <Suspense fallback={null}>
          <Variant
            geometry={geometry}
            symbolKm={symbolKm}
            labelOffsetKm={labelOffsetKm}
            reduceMotion={reduceMotion}
          />
          <CameraRig target={target} distanceKm={distanceKm} />
        </Suspense>
      </Canvas>

      {/* ---- HUD: framing + variant ---- */}
      <div className="absolute top-3 left-3 flex flex-wrap items-center gap-2">
        {canFocus && (
          <Segmented
            options={[
              { id: "orbit", label: "ORBIT", icon: <Globe2 size={11} /> },
              { id: "encounter", label: "ENCOUNTER", icon: <Crosshair size={11} /> },
            ]}
            value={active}
            onChange={(v) => setFraming(v as Framing)}
          />
        )}
        <Segmented
          options={[
            { id: "enhanced", label: VARIANT_LABEL.enhanced.short },
            { id: "cinematic", label: VARIANT_LABEL.cinematic.short },
          ]}
          value={variant}
          onChange={(v) => setVariant(v as OrbitalViewMode)}
        />
      </div>

      {/* ---- legend ---- */}
      {geometry.hasContent && (
        <div className="absolute top-3 right-3 flex flex-col items-end gap-1.5">
          <button
            onClick={() => setLegendOpen((o) => !o)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-white/10 bg-void/70 backdrop-blur-sm text-[10px] font-mono tracking-widest text-star-white/55 hover:text-star-white transition-colors"
          >
            <Layers size={11} /> LEGEND
          </button>
          {legendOpen && (
            <div className="os-panel px-3 py-2.5 space-y-2 max-w-[280px]">
              {LEGEND.map((l) => (
                <div key={l.label} className="flex items-start gap-2">
                  <span
                    className="mt-1.5 h-0 w-5 shrink-0 border-t-2"
                    style={{
                      borderColor: l.color,
                      borderTopStyle: l.dashed ? "dashed" : "solid",
                    }}
                  />
                  <span className="min-w-0">
                    <span className="block text-[10px] font-mono tracking-wider text-star-white/80">
                      {l.label}
                    </span>
                    <span className="block text-[10px] font-mono text-star-white/40 leading-snug">
                      {l.meaning}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ---- scale caption: the honesty line ---- */}
      {geometry.hasContent && (
        <div className="absolute bottom-3 left-3 right-3 flex items-start gap-1.5 text-[10px] font-mono text-star-white/45 pointer-events-none">
          <Info size={11} className="mt-px shrink-0" />
          <span>
            {active === "encounter"
              ? `True scale · camera ${ENCOUNTER_VIEW_KM} km from closest approach. Markers and the Δv arrow are symbols sized for legibility; the Δv arrow shows direction only and its true magnitude is on the label.`
              : "True scale · at this range the separation at closest approach is smaller than one pixel. Switch to ENCOUNTER to see it. Markers are symbols, not object sizes."}
          </span>
        </div>
      )}

      {/* ---- empty state ---- */}
      {!geometry.hasContent && (
        <div className="absolute inset-0 flex items-center justify-center os-grid pointer-events-none">
          <div className="os-panel px-5 py-3 text-center max-w-sm">
            <div className="os-label mb-1">ORBITAL VIEW</div>
            <div className="text-[11px] font-mono text-star-white/60 leading-relaxed">
              {emptyHint ?? "Run an analysis to populate the scene."}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---- camera ---- */

/**
 * Re-seats the camera when the framing changes and keeps the near plane
 * proportional to the viewing distance — at 60 km a fixed 10 km near plane
 * would clip away the entire encounter.
 */
function CameraRig({ target, distanceKm }: { target: THREE.Vector3; distanceKm: number }) {
  // The store getter rather than the camera itself: the camera is mutated
  // imperatively here, which is the R3F idiom but not something a value read
  // reactively out of a hook may be used for.
  const get = useThree((s) => s.get);
  const key = `${target.x.toFixed(2)},${target.y.toFixed(2)},${target.z.toFixed(2)},${distanceKm}`;

  useEffect(() => {
    const camera = get().camera as THREE.PerspectiveCamera;
    const dir = camera.position.clone().sub(target);
    if (dir.lengthSq() === 0) dir.set(0, 0.42, 1);
    camera.position.copy(target).add(dir.normalize().multiplyScalar(distanceKm));
    camera.near = distanceKm / 1000;
    camera.far = Math.max(2_000_000, distanceKm * 100);
    camera.updateProjectionMatrix();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, get]);

  return (
    <OrbitControls
      key={key}
      target={[target.x, target.y, target.z]}
      enableDamping
      dampingFactor={0.07}
      minDistance={distanceKm / 20}
      maxDistance={distanceKm * 6}
      enablePan={false}
    />
  );
}

/* ---- helpers ---- */

function Segmented({
  options,
  value,
  onChange,
}: {
  options: { id: string; label: string; icon?: React.ReactNode }[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="flex rounded-md overflow-hidden border border-white/10 bg-void/70 backdrop-blur-sm">
      {options.map((o) => (
        <button
          key={o.id}
          onClick={() => onChange(o.id)}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 text-[10px] font-mono tracking-widest transition-colors ${
            value === o.id
              ? "bg-orbit-cyan/15 text-orbit-cyan"
              : "text-star-white/45 hover:text-star-white/80"
          }`}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Reduced-motion preference, read as the external store it actually is.
 * Server snapshot is `false` so the markup matches on hydration.
 */
const MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeMotion(onChange: () => void) {
  const mq = window.matchMedia(MOTION_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

function usePrefersReducedMotion() {
  return useSyncExternalStore(
    subscribeMotion,
    () => window.matchMedia(MOTION_QUERY).matches,
    () => false,
  );
}
