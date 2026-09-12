import { SIM } from "@/sim/config";
import { TrackingEngine } from "@/sim/engine";
import type { DisturbanceSettings, TrajectoryId } from "@/sim/types";

export interface ValidationTrialSpec {
  name: string;
  trajectory: TrajectoryId;
  seconds: number;
  seed: number;
  disturbance: Partial<DisturbanceSettings>;
  occlude?: [number, number];
  ramp?: { at: number; turbulence: number; sensorNoise?: number };
}

export interface ValidationTrialResult {
  name: string;
  finalState: string;
  lockPercent: number;
  detectionRate: number;
  rms_mdeg: number;
  peak_mdeg: number;
  timeToFirstLock: number | null;
  lastReacqTime: number | null;
  maxCoast: number;
}

export interface ValidationSummary {
  trialCount: number;
  acquisitionSuccess: number;
  recoverySuccess: number;
  medianLockTime: number | null;
  p95Rms_mdeg: number;
  p95Peak_mdeg: number;
  results: ValidationTrialResult[];
}

export const DEMO_TRIALS: ValidationTrialSpec[] = [
  { name: "linear nominal", trajectory: "linear-pass", seconds: 30, seed: 2616901, disturbance: {} },
  { name: "orbital nominal", trajectory: "orbital-arc", seconds: 30, seed: 2616902, disturbance: {} },
  { name: "serpentine nominal", trajectory: "serpentine", seconds: 30, seed: 2616903, disturbance: {} },
  { name: "evasive nominal", trajectory: "evasive", seconds: 30, seed: 2616904, disturbance: {} },
  { name: "vibration 0.45", trajectory: "linear-pass", seconds: 30, seed: 2616905, disturbance: { vibration: 0.45 } },
  { name: "vibration 0.85", trajectory: "linear-pass", seconds: 30, seed: 2616906, disturbance: { vibration: 0.85 } },
  { name: "turbulence 0.45", trajectory: "linear-pass", seconds: 30, seed: 2616907, disturbance: { turbulence: 0.45, sensorNoise: 0.25 } },
  { name: "turbulence 0.65", trajectory: "linear-pass", seconds: 30, seed: 2616908, disturbance: { turbulence: 0.65, sensorNoise: 0.4 } },
  { name: "gust stress", trajectory: "orbital-arc", seconds: 30, seed: 2616909, disturbance: { gust: 0.75 } },
  { name: "glint distractor", trajectory: "linear-pass", seconds: 30, seed: 2616910, disturbance: { glint: true } },
  { name: "occlusion recovery", trajectory: "linear-pass", seconds: 34, seed: 2616911, disturbance: {}, occlude: [17, 18.6] },
  {
    name: "combined ramp",
    trajectory: "serpentine",
    seconds: 34,
    seed: 2616912,
    disturbance: { vibration: 0.35, turbulence: 0.12, gust: 0.35, sensorNoise: 0.12 },
    ramp: { at: 17, turbulence: 0.72, sensorNoise: 0.45 },
  },
];

export function runValidationTrial(spec: ValidationTrialSpec): ValidationTrialResult {
  const engine = new TrackingEngine();
  engine.reset(spec.trajectory, spec.seed);
  engine.setDisturbance({
    vibration: 0,
    turbulence: 0,
    gust: 0,
    glint: false,
    occlusion: false,
    sensorNoise: 0,
    ...spec.disturbance,
  });
  engine.start();

  const dt = SIM.fixedDt;
  const steps = Math.round(spec.seconds / dt);
  let maxCoast = 0;

  for (let i = 0; i < steps; i++) {
    const t = i * dt;
    if (spec.occlude) {
      const occluded = t >= spec.occlude[0] && t < spec.occlude[1];
      if (engine.settings.occlusion !== occluded) engine.setDisturbance({ occlusion: occluded });
    }
    if (spec.ramp && t >= spec.ramp.at && engine.settings.turbulence !== spec.ramp.turbulence) {
      engine.setDisturbance({
        turbulence: spec.ramp.turbulence,
        sensorNoise: spec.ramp.sensorNoise ?? engine.settings.sensorNoise,
      });
    }

    const frame = engine.step(dt);
    if (frame.estimate.coasting) {
      maxCoast = Math.max(maxCoast, frame.estimate.coastFrames * dt);
    }
  }

  const metrics = engine.metrics.snapshot();
  return {
    name: spec.name,
    finalState: engine.sm.state,
    lockPercent: metrics.lockPercent,
    detectionRate: metrics.detectionRate,
    rms_mdeg: metrics.rms10s_mdeg,
    peak_mdeg: metrics.peakErr_mdeg,
    timeToFirstLock: metrics.timeToFirstLock,
    lastReacqTime: metrics.lastReacqTime,
    maxCoast,
  };
}

export function runDemoValidationSuite(specs = DEMO_TRIALS): ValidationSummary {
  return summariseValidation(specs.map(runValidationTrial));
}

/**
 * Summarise trial results.
 *
 * Split out from `runDemoValidationSuite` so the UI can run trials one at a
 * time across animation frames — twelve 30-second headless runs is roughly
 * 22,000 engine steps, and doing them in one synchronous burst freezes the tab
 * for several seconds in the middle of a demo.
 */
export function summariseValidation(results: ValidationTrialResult[]): ValidationSummary {
  const sortedLockTimes = results
    .map((result) => result.timeToFirstLock)
    .filter((value): value is number => typeof value === "number" && Number.isFinite(value))
    .sort((a, b) => a - b);
  const sortedRms = results
    .map((result) => result.rms_mdeg)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  const sortedPeak = results
    .map((result) => result.peak_mdeg)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  const percentile = (values: number[], p: number) =>
    values.length ? values[Math.min(values.length - 1, Math.floor(values.length * p))] : 0;

  return {
    trialCount: results.length,
    acquisitionSuccess:
      (100 * results.filter((result) => result.timeToFirstLock !== null).length) / Math.max(1, results.length),
    recoverySuccess:
      (100 * results.filter((result) => result.finalState === "TRACKING").length) / Math.max(1, results.length),
    medianLockTime: sortedLockTimes.length ? sortedLockTimes[Math.floor(sortedLockTimes.length / 2)] : null,
    p95Rms_mdeg: percentile(sortedRms, 0.95),
    p95Peak_mdeg: percentile(sortedPeak, 0.95),
    results,
  };
}
