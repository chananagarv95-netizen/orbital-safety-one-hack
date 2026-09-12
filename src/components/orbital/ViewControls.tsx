"use client";

/**
 * Viewport chrome for the cinematic scene.
 *
 * Two controls, both of which drive the scene's own camera rather than
 * decorating it:
 *
 *   - the framing row selects one of the scene's camera presets, so every
 *     button is a real damped flight to a real subject;
 *   - the HUD toggle hides the copy column AND tells the scene to re-compose
 *     for the freed width, so the planet moves to the middle of the frame
 *     instead of staying parked off to one side behind nothing.
 *
 * There is deliberately no separate "orbital view" button: the scene has four
 * framings, and shipping a fifth that merely repeats EARTH would be a control
 * that lies about what it does. RESET is distinct — it restores the default
 * framing *and* brings the copy column back.
 */

import { Globe, Satellite, Orbit, Crosshair, RotateCcw, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import type { OrbitalFocus } from "./cinematic/CinematicSceneMount";

const FRAMINGS: { mode: OrbitalFocus; label: string; icon: React.ReactNode; hint: string }[] = [
  { mode: "orbit", label: "EARTH", icon: <Globe size={13} />, hint: "Wide orbital framing" },
  { mode: "spacecraft", label: "SPACECRAFT", icon: <Satellite size={13} />, hint: "Fly to the tracked spacecraft" },
  { mode: "asteroid", label: "DEBRIS", icon: <Orbit size={13} />, hint: "Fly to the debris object" },
  { mode: "beacon", label: "ENCOUNTER", icon: <Crosshair size={13} />, hint: "Frame the close approach" },
];

export function FramingControls({
  focus,
  onSelect,
  onReset,
}: {
  focus: OrbitalFocus;
  onSelect: (m: OrbitalFocus) => void;
  onReset: () => void;
}) {
  return (
    <div className="flex items-center gap-1 rounded-xl border border-white/12 bg-void/80 p-1 backdrop-blur-md shadow-lg shadow-black/40">
      {FRAMINGS.map((f) => {
        const active = focus === f.mode;
        return (
          <button
            key={f.mode}
            type="button"
            onClick={() => onSelect(f.mode)}
            aria-pressed={active}
            title={f.hint}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-orbitron text-[10px] tracking-wider transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-orbit-cyan/70 ${
              active
                ? "bg-orbit-cyan/18 text-orbit-cyan"
                : "text-star-white/55 hover:bg-white/[0.07] hover:text-star-white/90"
            }`}
          >
            {f.icon}
            <span className="hidden sm:inline">{f.label}</span>
          </button>
        );
      })}
      <span className="mx-0.5 h-5 w-px bg-white/12" aria-hidden="true" />
      <button
        type="button"
        onClick={onReset}
        title="Restore the default view"
        className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-orbitron text-[10px] tracking-wider text-star-white/55 transition-colors hover:bg-white/[0.07] hover:text-star-white/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orbit-cyan/70"
      >
        <RotateCcw size={13} />
        <span className="hidden sm:inline">RESET</span>
      </button>
    </div>
  );
}

export function HudToggle({ visible, onToggle }: { visible: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={!visible}
      title={visible ? "Hide the panel and expand the scene" : "Show the panel"}
      className="flex items-center gap-2 rounded-lg border border-white/12 bg-void/80 px-3 py-2 font-orbitron text-[10px] tracking-wider text-star-white/65 backdrop-blur-md transition-colors hover:border-white/25 hover:text-star-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-orbit-cyan/70"
    >
      {visible ? <PanelLeftClose size={13} /> : <PanelLeftOpen size={13} />}
      {visible ? "HIDE PANEL" : "SHOW PANEL"}
    </button>
  );
}
