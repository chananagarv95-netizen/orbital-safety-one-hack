"use client";

import { Play, Pause, RotateCcw, SkipForward, Clapperboard, Square, Zap } from 'lucide-react';
import { TRAJECTORIES } from '@/sim/target';
import { TrajectoryId } from '@/sim/types';

export interface ControlHandlers {
  toggle: () => void;
  stepOnce: () => void;
  reset: () => void;
  setTrajectory: (t: TrajectoryId) => void;
  runDemo: () => void;
  stopScript: () => void;
}

const DEMO_PHASES = [
  { label: 'Search', t: 0 },
  { label: 'Track', t: 9 },
  { label: 'Vibration', t: 15 },
  { label: 'Turbulence', t: 21 },
  { label: 'Gust', t: 26 },
  { label: 'Occluded', t: 31 },
  { label: 'Reacquire', t: 33.4 },
  { label: 'Glint', t: 39 },
  { label: 'Steady', t: 45 },
  { label: 'Done', t: 54 },
];

export default function MissionControls({
  running,
  trajectory,
  scriptRunning,
  scriptLabel,
  handlers,
}: {
  running: boolean;
  trajectory: TrajectoryId;
  scriptRunning: boolean;
  scriptLabel: string;
  handlers: ControlHandlers;
}) {
  const spec = TRAJECTORIES.find((t) => t.id === trajectory);

  // Find current demo phase index from scriptLabel
  const currentPhaseIdx = scriptRunning
    ? DEMO_PHASES.findIndex((p) =>
        scriptLabel.toLowerCase().includes(p.label.toLowerCase()) ||
        (p.label === 'Track' && scriptLabel.includes('Nominal')) ||
        (p.label === 'Done' && scriptLabel.includes('complete'))
      )
    : -1;

  return (
    <div className="flex flex-col gap-4">
      {/* ---- HERO: Demo sequence button ---- */}
      <div>
        <button
          onClick={scriptRunning ? handlers.stopScript : handlers.runDemo}
          className={`w-full flex items-center justify-center gap-2.5 px-5 py-3.5 rounded-lg text-sm font-bold tracking-wide border-2 transition-all ${
            scriptRunning
              ? 'bg-alert-red/12 text-alert-red border-alert-red/50 hover:bg-alert-red/20'
              : 'bg-plasma-blue/12 text-plasma-blue border-plasma-blue/50 hover:bg-plasma-blue/20 demo-glow'
          }`}
          title="Scripted acquisition → disturbance → dropout → recovery sequence"
        >
          {scriptRunning ? <Square size={16} /> : <Clapperboard size={16} />}
          {scriptRunning ? 'STOP DEMO' : 'RUN DEMO SEQUENCE'}
        </button>
        {!scriptRunning && (
          <p className="mt-1.5 text-[10px] text-star-white/35 text-center">
            Automated 54 s sequence: search → acquire → disturbances → dropout → recovery
          </p>
        )}
      </div>

      {/* ---- Demo phase timeline ---- */}
      {scriptRunning && (
        <div className="rounded-lg border border-plasma-blue/20 bg-plasma-blue/[0.04] p-3">
          <div className="flex items-center gap-2 mb-2.5">
            <span className="w-1.5 h-1.5 rounded-full bg-plasma-blue animate-pulse" />
            <span className="text-xs font-mono text-plasma-blue">{scriptLabel}</span>
          </div>
          <div className="flex gap-0.5">
            {DEMO_PHASES.map((phase, i) => {
              const isActive = i === currentPhaseIdx;
              const isPast = currentPhaseIdx >= 0 && i < currentPhaseIdx;
              return (
                <div
                  key={phase.label}
                  className="flex-1 flex flex-col items-center gap-1"
                >
                  <div
                    className={`w-full h-1.5 rounded-full transition-colors duration-300 ${
                      isActive
                        ? 'bg-plasma-blue'
                        : isPast
                          ? 'bg-plasma-blue/35'
                          : 'bg-white/8'
                    }`}
                  />
                  <span
                    className={`text-[8px] font-mono leading-none transition-colors ${
                      isActive
                        ? 'text-plasma-blue'
                        : isPast
                          ? 'text-star-white/40'
                          : 'text-star-white/20'
                    }`}
                  >
                    {phase.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ---- Divider ---- */}
      <div className="border-t border-white/6" />

      {/* ---- Simulation controls ---- */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={handlers.toggle}
          className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-semibold tracking-wide transition-colors ${
            running
              ? 'bg-warn-amber/15 text-warn-amber border border-warn-amber/40 hover:bg-warn-amber/25'
              : 'bg-lock-green/15 text-lock-green border border-lock-green/40 hover:bg-lock-green/25'
          }`}
        >
          {running ? <Pause size={15} /> : <Play size={15} />}
          {running ? 'PAUSE' : 'RUN'}
        </button>

        <button
          onClick={handlers.stepOnce}
          disabled={running}
          className="flex items-center gap-2 px-3 py-2 rounded-md text-sm font-medium border border-white/10 text-star-white/75 hover:bg-white/5 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
          title="Advance one 16.67 ms physics step"
        >
          <SkipForward size={15} /> STEP
        </button>

        <button
          onClick={handlers.reset}
          className="flex items-center gap-2 px-3 py-2 rounded-md text-sm font-medium border border-white/10 text-star-white/75 hover:bg-white/5 transition-colors"
        >
          <RotateCcw size={15} /> RESET
        </button>
      </div>

      {/* ---- Trajectory selection ---- */}
      <div>
        <div className="text-[10px] tracking-[0.16em] text-star-white/40 mb-2">
          TARGET TRAJECTORY
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {TRAJECTORIES.map((t) => (
            <button
              key={t.id}
              onClick={() => handlers.setTrajectory(t.id)}
              className={`px-2.5 py-2 rounded text-xs font-medium text-left transition-colors border ${
                trajectory === t.id
                  ? 'bg-plasma-blue/12 border-plasma-blue/40 text-plasma-blue'
                  : 'border-white/8 text-star-white/60 hover:bg-white/5'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        {spec && (
          <p className="mt-2 text-[11px] leading-relaxed text-star-white/45">
            {spec.description}
          </p>
        )}
      </div>
    </div>
  );
}
