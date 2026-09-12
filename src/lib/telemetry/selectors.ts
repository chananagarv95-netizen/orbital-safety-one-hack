/**
 * Read-only view models over the validated simulation's output.
 *
 * This file NEVER computes physics. It reshapes `FSOCFrame` (produced by
 * `src/sim/engine.ts`) into what the UI needs to render. Every value here
 * traces to a real field — if the simulation does not expose something, this
 * file returns `null` and the UI shows "NOT AVAILABLE" rather than inventing
 * a number.
 *
 * Protected: nothing in `src/sim/**` or `useTrackingSim.ts` is imported for
 * mutation, only for types and values.
 */

import type { FSOCFrame, TrackState } from "@/sim/types";

/** The five real states of the validated state machine. */
export const TRACK_STATES: TrackState[] = [
  "IDLE",
  "SCANNING",
  "ACQUIRING",
  "TRACKING",
  "DEGRADED",
];

export const STATE_TONE: Record<
  TrackState,
  { label: string; color: string; blurb: string }
> = {
  IDLE: {
    label: "IDLE",
    color: "#94a3b8",
    blurb: "Loop stopped. Gimbal holding.",
  },
  SCANNING: {
    label: "SCANNING",
    color: "#38bdf8",
    blurb: "Searching the field for a beacon candidate.",
  },
  ACQUIRING: {
    label: "ACQUIRING",
    color: "#fbbf24",
    blurb: "Candidate found — confirming lock.",
  },
  TRACKING: {
    label: "TRACKING",
    color: "#34d399",
    blurb: "Closed-loop lock held on the beacon.",
  },
  DEGRADED: {
    label: "DEGRADED",
    color: "#fb7185",
    blurb: "Lock quality impaired — see conditions.",
  },
};

/**
 * Secondary conditions. These are NOT states — they are separate real signals
 * that coexist with whatever the primary state is, which is why they are
 * surfaced alongside it rather than folded into it.
 */
export interface SecondaryCondition {
  id: string;
  label: string;
  color: string;
  /** 0..1 where the source is continuous; null where it is a boolean. */
  level: number | null;
}

export function secondaryConditions(frame: FSOCFrame | null): SecondaryCondition[] {
  if (!frame) return [];
  const d = frame.disturbance;
  const out: SecondaryCondition[] = [];

  if (d.vibration > 0.001)
    out.push({ id: "vibration", label: "VIBRATION", color: "#f59e0b", level: d.vibration });
  if (d.turbulence > 0.001)
    out.push({ id: "turbulence", label: "TURBULENCE", color: "#38bdf8", level: d.turbulence });

  // Gust is a transient angular offset, not a 0..1 level — report it as active
  // when either axis is displaced beyond a hair.
  const gust = Math.hypot(d.gustAz_mdeg, d.gustEl_mdeg);
  if (gust > 1) out.push({ id: "gust", label: "GUST", color: "#fb923c", level: null });

  if (d.occluded)
    out.push({ id: "occluded", label: "TARGET OCCLUDED", color: "#fb7185", level: null });
  if (d.glint)
    out.push({ id: "glint", label: "GLINT", color: "#fde047", level: null });
  if (frame.estimate.coasting)
    out.push({ id: "coasting", label: "COASTING", color: "#a78bfa", level: null });

  return out;
}

/** Primary readouts, all straight from the frame. */
export function primaryReadouts(frame: FSOCFrame | null) {
  if (!frame) return null;
  return {
    boresightErr_mdeg: frame.track.totalErr_mdeg,
    azErr_mdeg: frame.estimate.valid ? frame.estimate.azErr_mdeg : null,
    elErr_mdeg: frame.estimate.valid ? frame.estimate.elErr_mdeg : null,
    quality: frame.track.quality,
    state: frame.track.state,
    inFov: frame.track.inFov,
    coasting: frame.estimate.coasting,
    coastFrames: frame.estimate.coastFrames,
    sigma_mdeg: frame.estimate.valid ? frame.estimate.sigma_mdeg : null,
    detected: frame.detection !== null,
    snrDb: frame.detection?.snrDb ?? null,
    detectLatencyMs: frame.detection?.latencyMs ?? null,
    nCandidates: frame.detection?.nCandidates ?? null,
    inGate: frame.detection?.inGate ?? null,
    gimbal: {
      az_mdeg: frame.camera.az_mdeg,
      el_mdeg: frame.camera.el_mdeg,
      azRate_mdeg: frame.camera.azRate_mdeg,
      elRate_mdeg: frame.camera.elRate_mdeg,
    },
    command: {
      azCmdRate_mdeg: frame.control.azCmdRate_mdeg,
      elCmdRate_mdeg: frame.control.elCmdRate_mdeg,
      azSat: frame.control.azSat,
      elSat: frame.control.elSat,
    },
    seq: frame.seq,
    t: frame.t,
  };
}

/**
 * Performance metrics. `timeToFirstLock` and `lastReacqTime` are genuinely
 * nullable in the engine (null until the event happens) — the UI must render
 * those as "—" rather than 0.
 */
export function performanceMetrics(frame: FSOCFrame | null) {
  if (!frame) return null;
  const m = frame.metrics;
  return {
    rms1s_mdeg: m.rms1s_mdeg,
    rms10s_mdeg: m.rms10s_mdeg,
    rmsAll_mdeg: m.rmsAll_mdeg,
    peakErr_mdeg: m.peakErr_mdeg,
    lockPercent: m.lockPercent,
    timeToFirstLock: m.timeToFirstLock,
    lastReacqTime: m.lastReacqTime,
    detectionRate: m.detectionRate,
    meanSnrDb: m.meanSnrDb,
    meanDetectLatencyMs: m.meanDetectLatencyMs,
    saturationPercent: m.saturationPercent,
    controlEffort: m.controlEffort,
    fps: m.fps,
    framesTotal: m.framesTotal,
    elapsed: m.elapsed,
  };
}

export const fmt = (v: number | null | undefined, digits = 2, dash = "—") =>
  v === null || v === undefined || !Number.isFinite(v)
    ? dash
    : v.toFixed(digits);
