"use client";

import { AlertTriangle, CheckCircle2, Play, Square, Waves } from "lucide-react";
import type { DisturbanceSettings, FSOCFrame } from "@/sim/types";
import {
  deriveAutonomySupervisor,
  deriveTrackingHealth,
  type DriverTone,
} from "@/lib/telemetry/supervisor";

const toneClass: Record<DriverTone, string> = {
  good: "text-lock-green",
  warn: "text-signal-gold",
  bad: "text-alert-red",
  neutral: "text-star-white/60",
};

export default function AutonomySupervisorPanel({
  frame,
  settings,
  scriptRunning,
  scriptLabel,
  onRunDemo,
  onStopDemo,
}: {
  frame: FSOCFrame | null;
  settings: DisturbanceSettings;
  scriptRunning: boolean;
  scriptLabel: string;
  onRunDemo: () => void;
  onStopDemo: () => void;
}) {
  const supervisor = deriveAutonomySupervisor(frame);
  const health = deriveTrackingHealth(frame, settings);
  const recovered = frame?.metrics.lastReacqTime !== null && frame?.metrics.lastReacqTime !== undefined;
  const sequence = [
    { label: "Degradation detected", done: !!frame?.alert || frame?.track.state === "DEGRADED" || frame?.estimate.coasting },
    { label: "Recovery action", done: frame?.estimate.coasting || frame?.track.state === "SCANNING" },
    { label: "Reacquisition", done: frame?.track.state === "ACQUIRING" || recovered },
    { label: "Track verified", done: frame?.track.state === "TRACKING" },
    { label: "Recovery confirmed", done: recovered },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-[9px] font-mono text-star-white/35">AUTONOMY SUPERVISOR</div>
          <div className={`mt-1 font-orbitron text-xl font-semibold ${toneClass[supervisor.tone]}`}>
            {supervisor.phase}
          </div>
        </div>
        <div className="text-right">
          <div className="text-[9px] font-mono text-star-white/35">DERIVED HEALTH</div>
          <div className={`mt-1 font-mono text-3xl font-bold ${health.score >= 68 ? "text-lock-green" : health.score >= 42 ? "text-signal-gold" : "text-alert-red"}`}>
            {health.score}
          </div>
        </div>
      </div>

      <div className="rounded-md border border-white/8 bg-black/25 p-3">
        <p className="text-xs leading-relaxed text-star-white/70">{supervisor.message}</p>
        <p className="mt-1.5 text-[11px] leading-relaxed text-star-white/40">{supervisor.nextAction}</p>
      </div>

      <div>
        <div className="mb-2 text-[9px] font-mono text-star-white/35">HEALTH DRIVERS</div>
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {health.drivers.map((driver) => (
            <div key={driver.label} className="flex items-center justify-between gap-3 rounded border border-white/6 bg-white/[0.02] px-2.5 py-2">
              <span className="text-[11px] text-star-white/55">{driver.label}</span>
              <span className={`font-mono text-[11px] ${toneClass[driver.tone]}`}>{driver.value}</span>
            </div>
          ))}
        </div>
      </div>

      <div>
        <div className="mb-2 text-[9px] font-mono text-star-white/35">FAILURE / RECOVERY LOOP</div>
        <div className="grid grid-cols-5 gap-1.5">
          {sequence.map((step, index) => (
            <div
              key={step.label}
              className={`min-h-16 rounded border px-2 py-2 ${
                step.done ? "border-lock-green/25 bg-lock-green/8" : "border-white/6 bg-white/[0.02]"
              }`}
            >
              <div className={step.done ? "text-lock-green" : "text-star-white/25"}>
                {step.done ? <CheckCircle2 size={13} /> : <span className="font-mono text-[11px]">{index + 1}</span>}
              </div>
              <div className="mt-2 text-[9px] leading-tight text-star-white/55">{step.label}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2 border-t border-white/6 pt-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-2 text-[11px] text-star-white/45">
          <Waves size={14} className="shrink-0 text-signal-gold" />
          <span className="truncate">{scriptRunning ? scriptLabel : "Scripted stress demo is idle."}</span>
        </div>
        <button
          onClick={scriptRunning ? onStopDemo : onRunDemo}
          className={`inline-flex items-center justify-center gap-2 rounded border px-3 py-2 text-xs font-medium transition-colors ${
            scriptRunning
              ? "border-alert-red/35 text-alert-red hover:bg-alert-red/10"
              : "border-cyan-300/25 text-cyan-200 hover:bg-cyan-300/10"
          }`}
        >
          {scriptRunning ? <Square size={13} /> : <Play size={13} />}
          {scriptRunning ? "Stop Demo" : "Run Recovery Demo"}
        </button>
      </div>

      {frame?.alert && (
        <div className="flex gap-2 rounded-md border border-signal-gold/25 bg-signal-gold/8 p-3 text-[11px] text-star-white/60">
          <AlertTriangle size={14} className="mt-0.5 shrink-0 text-signal-gold" />
          <span>{frame.alert.message}</span>
        </div>
      )}
    </div>
  );
}
