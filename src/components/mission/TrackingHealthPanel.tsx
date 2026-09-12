"use client";

/**
 * Derived tracking health.
 *
 * Explicitly labelled DERIVED: the simulation publishes no health or
 * confidence figure, so this is a stated combination of signals it does
 * publish, and the drivers behind the current number are listed underneath it
 * rather than being hidden inside a score. Nothing here is a model output and
 * nothing is called "AI confidence".
 */

import type { DisturbanceSettings, FSOCFrame } from "@/sim/types";
import {
  deriveTrackingHealth,
  type DriverTone,
} from "@/lib/telemetry/supervisor";

const toneClass: Record<DriverTone, string> = {
  good: "text-lock-green",
  warn: "text-signal-gold",
  bad: "text-alert-red",
  neutral: "text-star-white/60",
};

const toneDot: Record<DriverTone, string> = {
  good: "bg-lock-green",
  warn: "bg-signal-gold",
  bad: "bg-alert-red",
  neutral: "bg-star-white/30",
};

export default function TrackingHealthPanel({
  frame,
  settings,
}: {
  frame: FSOCFrame | null;
  settings: DisturbanceSettings;
}) {
  const health = deriveTrackingHealth(frame, settings);
  const color =
    health.score >= 86
      ? "#34d399"
      : health.score >= 68
        ? "#a3e635"
        : health.score >= 42
          ? "#fbbf24"
          : "#fb7185";

  const R = 44;
  const CIRC = 2 * Math.PI * R;
  const offset = CIRC - (Math.max(0, Math.min(100, health.score)) / 100) * CIRC;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-5">
        <div className="relative h-[108px] w-[108px] shrink-0">
          <svg viewBox="0 0 108 108" className="h-full w-full -rotate-90">
            <circle
              cx="54"
              cy="54"
              r={R}
              fill="none"
              stroke="rgba(255,255,255,0.08)"
              strokeWidth="6"
            />
            <circle
              cx="54"
              cy="54"
              r={R}
              fill="none"
              stroke={color}
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={CIRC}
              strokeDashoffset={offset}
              style={{ transition: "stroke-dashoffset 220ms ease-out, stroke 220ms ease-out" }}
            />
          </svg>
          <div className="absolute inset-0 grid place-items-center">
            <div className="text-center">
              <div
                className="font-mono text-2xl font-bold leading-none"
                style={{ color }}
              >
                {health.score}
              </div>
              <div className="mt-1 font-mono text-[9px] tracking-[0.14em] text-star-white/40">
                {health.label}
              </div>
            </div>
          </div>
        </div>

        <div className="min-w-0">
          <div className="font-mono text-[9px] tracking-[0.14em] text-star-white/35">
            DERIVED TRACKING HEALTH
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-star-white/50">
            Not a model confidence — the simulation does not produce one. This
            is the engine&apos;s own <span className="code">track.quality</span>{" "}
            with stated penalties for lost detection, error beyond the lock
            thresholds, thin SNR margin, estimator coasting, innovation-gate
            pressure and gimbal saturation.
          </p>
        </div>
      </div>

      <div>
        <div className="mb-2 font-mono text-[9px] tracking-[0.14em] text-star-white/35">
          DRIVERS OF THE CURRENT VALUE
        </div>
        <div className="space-y-1.5">
          {health.drivers.map((driver) => (
            <div
              key={driver.label}
              className="flex items-center justify-between gap-3 rounded border border-white/6 bg-white/[0.02] px-2.5 py-2"
            >
              <span className="flex items-center gap-2 text-[11px] text-star-white/60">
                <span className={`h-1.5 w-1.5 rounded-full ${toneDot[driver.tone]}`} />
                {driver.label}
              </span>
              <span className={`font-mono text-[11px] ${toneClass[driver.tone]}`}>
                {driver.value}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
