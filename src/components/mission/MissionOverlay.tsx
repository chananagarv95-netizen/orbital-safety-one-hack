"use client";

/**
 * Mission instrumentation layered over the 3D world.
 *
 * DATA HONESTY — read before adding anything here:
 * Every number shown is one of exactly three kinds, and each is labelled as
 * such in the UI itself:
 *   1. Real clock time (UTC now, session elapsed).
 *   2. Real measured simulation output, imported from
 *      `sim/results.generated.ts` (produced by a live run of the validated
 *      engine) and marked "NOMINAL RUN".
 *   3. Real geometry read out of the 3D scene, marked "SCENE" and given in
 *      scene units — never kilometres, km/s, Gbps or any physical unit the
 *      scene does not actually model.
 * Do NOT add plausible-looking range/velocity/altitude/data-rate figures.
 * The scene is a visualisation, not an ephemeris.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Crosshair,
  Focus,
  Layers,
  Orbit as OrbitIcon,
  Boxes,
  Plus,
  Minus,
  ArrowRight,
} from "lucide-react";
import { RESULTS } from "@/sim/results.generated";
import {
  MISSION_OBJECTS,
  ObjectId,
  OBJECTS_BY_ID,
} from "@/components/three/missionConfig";
import type { SceneLayers } from "@/components/three/MissionScene";

const nominal = RESULTS[0];

function Row({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <div className="mb-2.5">
      <div className="text-[8.5px] font-mono tracking-[0.18em] text-slate-500">
        {label}
      </div>
      <div
        className="text-[12px] font-mono tabular-nums mt-0.5"
        style={{ color: accent ?? "rgba(226,232,240,0.92)" }}
      >
        {value}
      </div>
    </div>
  );
}

function PanelShell({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`border border-cyan-400/15 bg-[#03080f]/82 backdrop-blur-[2px] ${className}`}
    >
      {children}
    </div>
  );
}

export default function MissionOverlay({
  selectedId,
  onSelect,
  onFocus,
  layers,
  onToggleLayer,
  onZoom,
  linkActive,
  sceneRange,
}: {
  selectedId: ObjectId | null;
  onSelect: (id: ObjectId) => void;
  onFocus: () => void;
  layers: SceneLayers;
  onToggleLayer: (key: keyof SceneLayers) => void;
  onZoom: (dir: 1 | -1) => void;
  linkActive: boolean;
  /** Live distance from the selected object to Earth centre, scene units. */
  sceneRange: number | null;
}) {
  const [utc, setUtc] = useState("--:--:--");
  const [elapsed, setElapsed] = useState("00:00:00");

  useEffect(() => {
    const start = Date.now();
    const tick = () => {
      const now = new Date();
      setUtc(now.toISOString().slice(11, 19) + "Z");
      const s = Math.floor((Date.now() - start) / 1000);
      const hh = String(Math.floor(s / 3600)).padStart(2, "0");
      const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
      const ss = String(s % 60).padStart(2, "0");
      setElapsed(`${hh}:${mm}:${ss}`);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  const selected = selectedId ? OBJECTS_BY_ID[selectedId] : null;

  const tools: {
    icon: React.ComponentType<{ size?: number }>;
    label: string;
    onClick: () => void;
    active?: boolean;
  }[] = [
    { icon: OrbitIcon, label: "ORBITS", onClick: () => onToggleLayer("orbits"), active: layers.orbits },
    { icon: Focus, label: "FOCUS", onClick: onFocus },
    { icon: Boxes, label: "LABELS", onClick: () => onToggleLayer("labels"), active: layers.labels },
    { icon: Layers, label: "LINK", onClick: () => onToggleLayer("link"), active: layers.link },
  ];

  return (
    <>
      {/* ---------------------------------------------------- LEFT COLUMN */}
      <div className="pointer-events-none absolute left-0 top-16 bottom-0 z-20 hidden md:flex flex-col gap-3 p-4 w-[236px]">
        <PanelShell className="pointer-events-auto p-3.5">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[9px] font-mono tracking-[0.2em] text-slate-300">
              MISSION STATUS
            </span>
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
          </div>

          <Row label="VISUALIZATION" value="OPERATIONAL" accent="#34d399" />
          <Row label="TIME (UTC)" value={utc} />
          <Row label="SESSION ELAPSED" value={elapsed} />
          <Row
            label="OPTICAL LINK"
            value={linkActive ? "TRANSMITTING" : "STANDBY"}
            accent={linkActive ? "#22d3ee" : undefined}
          />

          <div className="mt-3 pt-3 border-t border-white/8">
            <div className="text-[8.5px] font-mono tracking-[0.16em] text-amber-300/70 mb-2.5">
              TRACKING SIM · NOMINAL RUN
            </div>
            <Row
              label="STEADY-STATE RMS"
              value={`${nominal.rmsSteady_mdeg.toFixed(2)} mdeg`}
            />
            <Row label="LOCK FRACTION" value={`${nominal.lockPercent.toFixed(1)} %`} />
            <Row
              label="TIME TO FIRST LOCK"
              value={`${nominal.timeToFirstLock?.toFixed(2) ?? "—"} s`}
            />
            <div className="text-[8px] leading-relaxed text-slate-500 mt-1">
              Measured in simulation, not hardware.
            </div>
          </div>
        </PanelShell>

        {selected && (
          <PanelShell className="pointer-events-auto p-3.5">
            <div className="text-[9px] font-mono tracking-[0.2em] text-slate-400 mb-2">
              SELECTED OBJECT
            </div>
            <div
              className="font-mono text-[15px] tracking-[0.06em] mb-0.5"
              style={{ color: selected.accent }}
            >
              {selected.name}
            </div>
            <div className="text-[9px] font-mono tracking-[0.16em] text-slate-500 mb-3">
              {selected.kind.toUpperCase()} · {selected.subtitle}
            </div>

            <Row
              label="SCENE RANGE TO EARTH"
              value={sceneRange !== null ? `${sceneRange.toFixed(2)} su` : "—"}
            />
            <Row
              label="TRACK"
              value={selected.orbit ? selected.orbit.toUpperCase() : "FIXED POINT"}
            />
            <div className="text-[8px] leading-relaxed text-slate-500 -mt-1 mb-3">
              &quot;su&quot; = scene units. Visualisation geometry, not an
              ephemeris.
            </div>

            <Link
              href="/dashboard"
              className="flex items-center justify-between border border-cyan-400/25 bg-cyan-400/8 px-3 py-2 text-[10px] font-mono tracking-[0.14em] text-cyan-300 hover:bg-cyan-400/15 transition-colors"
            >
              MISSION CONTROL <ArrowRight size={12} />
            </Link>
          </PanelShell>
        )}
      </div>

      {/* ----------------------------------------------------- RIGHT RAIL */}
      <div className="pointer-events-none absolute right-0 top-0 bottom-0 z-20 hidden md:flex items-center p-4">
        <PanelShell className="pointer-events-auto flex flex-col py-2">
          {tools.map((t) => (
            <button
              key={t.label}
              onClick={t.onClick}
              title={t.label}
              className={`group flex flex-col items-center gap-1 px-3 py-2.5 transition-colors ${
                t.active === false
                  ? "text-slate-600 hover:text-slate-400"
                  : "text-cyan-300/80 hover:text-cyan-200"
              }`}
            >
              <t.icon size={15} />
              <span className="text-[7.5px] font-mono tracking-[0.14em]">
                {t.label}
              </span>
            </button>
          ))}
          <div className="mx-3 my-1 border-t border-white/10" />
          <button
            onClick={() => onZoom(-1)}
            title="Zoom in"
            className="px-3 py-2 text-slate-400 hover:text-cyan-300 transition-colors"
          >
            <Plus size={14} className="mx-auto" />
          </button>
          <button
            onClick={() => onZoom(1)}
            title="Zoom out"
            className="px-3 py-2 text-slate-400 hover:text-cyan-300 transition-colors"
          >
            <Minus size={14} className="mx-auto" />
          </button>
        </PanelShell>
      </div>

      {/* -------------------------------------------- BOTTOM OBJECT BAR */}
      <div className="pointer-events-none absolute bottom-0 left-0 right-0 z-20 flex justify-center p-4">
        <PanelShell className="pointer-events-auto flex items-stretch overflow-x-auto max-w-[94vw]">
          {MISSION_OBJECTS.map((o, i) => {
            const active = selectedId === o.id;
            return (
              <button
                key={o.id}
                onClick={() => onSelect(o.id)}
                className={`flex items-center gap-2 px-4 py-2.5 whitespace-nowrap transition-colors ${
                  i > 0 ? "border-l border-white/8" : ""
                } ${active ? "bg-cyan-400/10" : "hover:bg-white/5"}`}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full shrink-0"
                  style={{
                    background: o.accent,
                    boxShadow: active ? `0 0 8px ${o.accent}` : undefined,
                    opacity: active ? 1 : 0.45,
                  }}
                />
                <span
                  className={`text-[10px] font-mono tracking-[0.14em] ${
                    active ? "text-cyan-200" : "text-slate-400"
                  }`}
                >
                  {o.name}
                </span>
              </button>
            );
          })}
        </PanelShell>
      </div>

      {/* --------------------------------------------------- HINT (once) */}
      <div className="pointer-events-none absolute bottom-20 left-0 right-0 z-20 flex justify-center">
        <span className="text-[9px] font-mono tracking-[0.18em] text-slate-500/70">
          <Crosshair size={10} className="inline mb-0.5 mr-1.5" />
          DRAG TO ORBIT · SCROLL TO ZOOM · CLICK AN OBJECT TO FOCUS
        </span>
      </div>
    </>
  );
}
