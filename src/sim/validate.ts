/**
 * Headless validation harness.
 *
 * Runs the closed loop with no browser and no rendering surface, and prints
 * the measured performance table that the methodology page quotes. Every
 * number on /research comes from this script — nothing there is hand-written.
 *
 * Run:  npx tsx src/sim/validate.ts
 *   (or) npx tsc src/sim/validate.ts --outDir /tmp/simval --module commonjs
 *        --target es2020 && node /tmp/simval/validate.js
 *
 * The residual check below is the honesty test for the whole system: it
 * compares the detector's centroid against the beacon's true pixel position
 * AFTER the fact. The detector never receives that value — see detector.ts.
 */

import { TrackingEngine } from './engine';
import { DisturbanceSettings, TrajectoryId } from './types';
import { IFOV_DEG, SIM } from './config';

interface Scenario {
  name: string;
  trajectory: TrajectoryId;
  seconds: number;
  disturbance: Partial<DisturbanceSettings>;
  /** Occlusion window, seconds [start, end). */
  occlude?: [number, number];
  controlEnabled?: boolean;
  feedForward?: boolean;
  /** Raise turbulence to `to` at time `at` — i.e. AFTER a clean acquisition. */
  ramp?: { at: number; to: number; sensorNoise?: number };
}

export interface ScenarioResult {
  name: string;
  rmsSteady_mdeg: number;
  rmsAll_mdeg: number;
  rmsAll_urad: number;
  peak_mdeg: number;
  lockPercent: number;
  timeToFirstLock: number | null;
  reacqTime: number | null;
  detectionRate: number;
  meanSnrDb: number;
  meanLatencyMs: number;
  saturationPercent: number;
  controlEffort: number;
  residualMeanPx: number;
  residualP95Px: number;
  residualSamples: number;
  finalState: string;
  maxCoast: number;
}

const DEG_TO_URAD = 17453.292519943295;

export function runScenario(sc: Scenario): ScenarioResult {
  const e = new TrackingEngine();
  e.reset(sc.trajectory);
  e.setDisturbance({
    vibration: 0,
    turbulence: 0,
    gust: 0,
    glint: false,
    occlusion: false,
    sensorNoise: 0,
    ...sc.disturbance,
  });
  if (sc.controlEnabled === false) e.controlEnabled = false;
  if (sc.feedForward === false) e.setFeedForward(false);
  e.start();

  const dt = SIM.fixedDt;
  const steps = Math.round(sc.seconds / dt);
  const residuals: number[] = [];
  let maxCoast = 0;

  for (let i = 0; i < steps; i++) {
    if (sc.occlude) {
      const t = i * dt;
      const want = t >= sc.occlude[0] && t < sc.occlude[1];
      if (e.settings.occlusion !== want) e.setDisturbance({ occlusion: want });
    }
    if (sc.ramp && i * dt >= sc.ramp.at && e.settings.turbulence !== sc.ramp.to) {
      e.setDisturbance({
        turbulence: sc.ramp.to,
        sensorNoise: sc.ramp.sensorNoise ?? 0.5,
      });
    }
    e.step(dt);
    const r = e.detectionResidualPx();
    if (r !== null && Number.isFinite(r)) residuals.push(r);
    const f = e.frame;
    if (f && f.estimate.coasting) {
      const ct = f.estimate.coastFrames * dt;
      if (ct > maxCoast) maxCoast = ct;
    }
  }

  residuals.sort((a, b) => a - b);
  const rMean = residuals.length
    ? residuals.reduce((s, v) => s + v, 0) / residuals.length
    : NaN;
  const rP95 = residuals.length
    ? residuals[Math.min(residuals.length - 1, Math.floor(residuals.length * 0.95))]
    : NaN;

  const m = e.metrics.snapshot();
  return {
    name: sc.name,
    rmsSteady_mdeg: m.rms10s_mdeg,
    rmsAll_mdeg: m.rmsAll_mdeg,
    rmsAll_urad: (m.rmsAll_mdeg / 1000) * DEG_TO_URAD,
    peak_mdeg: m.peakErr_mdeg,
    lockPercent: m.lockPercent,
    timeToFirstLock: m.timeToFirstLock,
    reacqTime: m.lastReacqTime,
    detectionRate: m.detectionRate,
    meanSnrDb: m.meanSnrDb,
    meanLatencyMs: m.meanDetectLatencyMs,
    saturationPercent: m.saturationPercent,
    controlEffort: m.controlEffort,
    residualMeanPx: rMean,
    residualP95Px: rP95,
    residualSamples: residuals.length,
    finalState: e.sm.state,
    maxCoast,
  };
}

export const SCENARIOS: Scenario[] = [
  { name: 'Nominal (linear pass)', trajectory: 'linear-pass', seconds: 60, disturbance: {} },
  { name: 'Nominal (orbital arc)', trajectory: 'orbital-arc', seconds: 60, disturbance: {} },
  { name: 'Nominal (serpentine)', trajectory: 'serpentine', seconds: 60, disturbance: {} },
  { name: 'Nominal (evasive)', trajectory: 'evasive', seconds: 60, disturbance: {} },
  { name: 'Vibration 0.5', trajectory: 'linear-pass', seconds: 60, disturbance: { vibration: 0.5 } },
  { name: 'Vibration 1.0', trajectory: 'linear-pass', seconds: 60, disturbance: { vibration: 1.0 } },
  { name: 'Turbulence 0.5', trajectory: 'linear-pass', seconds: 60, disturbance: { turbulence: 0.5, sensorNoise: 0.3 } },
  { name: 'Turbulence 1.0', trajectory: 'linear-pass', seconds: 60, disturbance: { turbulence: 1.0, sensorNoise: 0.6 } },
  { name: 'Gust 0.8', trajectory: 'linear-pass', seconds: 60, disturbance: { gust: 0.8 } },
  { name: 'Glint distractor', trajectory: 'linear-pass', seconds: 60, disturbance: { glint: true } },
  { name: 'Combined stress', trajectory: 'serpentine', seconds: 60, disturbance: { vibration: 0.6, turbulence: 0.6, gust: 0.6, glint: true, sensorNoise: 0.4 } },
  { name: 'Occlusion 1.5 s', trajectory: 'linear-pass', seconds: 60, disturbance: {}, occlude: [25, 26.5] },
  { name: 'Occlusion 2.2 s', trajectory: 'linear-pass', seconds: 60, disturbance: {}, occlude: [25, 27.2] },
  { name: 'Turb ramp 0.1->0.8 @20s', trajectory: 'linear-pass', seconds: 60, disturbance: { turbulence: 0.1 }, ramp: { at: 20, to: 0.8, sensorNoise: 0.5 } },
  { name: 'Turb ramp 0.1->1.0 @20s', trajectory: 'linear-pass', seconds: 60, disturbance: { turbulence: 0.1 }, ramp: { at: 20, to: 1.0, sensorNoise: 0.6 } },
  { name: 'ABLATION: controller off', trajectory: 'linear-pass', seconds: 30, disturbance: {}, controlEnabled: false },
  { name: 'ABLATION: no feed-forward', trajectory: 'linear-pass', seconds: 60, disturbance: {}, feedForward: false },
];

function fmt(v: number | null, d = 1): string {
  if (v === null || !Number.isFinite(v)) return '—';
  return v.toFixed(d);
}

export function runAll(): ScenarioResult[] {
  return SCENARIOS.map(runScenario);
}

// Node entry point. Guarded so that bundling this file for the browser can
// never execute the harness.
const IS_NODE =
  typeof window === 'undefined' &&
  typeof process !== 'undefined' &&
  !!process.versions?.node;

if (IS_NODE) {
  const results = runAll();
  const pad = (s: string, n: number) => s.padEnd(n);
  const padL = (s: string, n: number) => s.padStart(n);

  console.log('');
  console.log(`Pixel IFOV: ${(IFOV_DEG * 1000).toFixed(2)} mdeg/px  (${(IFOV_DEG * DEG_TO_URAD).toFixed(0)} urad/px)`);
  console.log(`Physics step: ${(SIM.fixedDt * 1000).toFixed(2)} ms`);
  console.log('');
  console.log(
    pad('SCENARIO', 30) + padL('SS RMS', 9) + padL('RMS mdeg', 10) + padL('RMS urad', 10) +
    padL('Peak', 9) + padL('Lock%', 8) + padL('TTL s', 8) +
    padL('Reacq', 8) + padL('Det%', 7) + padL('SNR dB', 8) +
    padL('Res px', 9) + padL('p95 px', 8) + padL('Lat ms', 8),
  );
  console.log('-'.repeat(132));
  for (const r of results) {
    console.log(
      pad(r.name, 30) +
      padL(fmt(r.rmsSteady_mdeg), 9) +
      padL(fmt(r.rmsAll_mdeg), 10) +
      padL(fmt(r.rmsAll_urad, 0), 10) +
      padL(fmt(r.peak_mdeg, 0), 9) +
      padL(fmt(r.lockPercent), 8) +
      padL(fmt(r.timeToFirstLock, 2), 8) +
      padL(fmt(r.reacqTime, 2), 8) +
      padL(fmt(r.detectionRate), 7) +
      padL(fmt(r.meanSnrDb), 8) +
      padL(fmt(r.residualMeanPx, 3), 9) +
      padL(fmt(r.residualP95Px, 3), 8) +
      padL(fmt(r.meanLatencyMs, 2), 8),
    );
  }
  // Cold-acquisition threshold sweep: at what turbulence level does the system
  // stop being able to acquire from scratch?
  console.log('');
  console.log('COLD-ACQUISITION SWEEP (60 s, linear pass, acquire from SCANNING)');
  console.log(
    pad('  turbulence', 14) + padL('SNR dB', 9) + padL('TTL s', 9) +
    padL('Lock%', 9) + padL('SS RMS', 10),
  );
  for (const tb of [0, 0.2, 0.4, 0.6, 0.7, 0.8, 0.9, 1.0]) {
    const r = runScenario({
      name: 'sweep',
      trajectory: 'linear-pass',
      seconds: 60,
      disturbance: { turbulence: tb, sensorNoise: tb * 0.6 },
    });
    console.log(
      pad('  ' + tb.toFixed(1), 14) +
      padL(fmt(r.meanSnrDb), 9) +
      padL(fmt(r.timeToFirstLock, 2), 9) +
      padL(fmt(r.lockPercent), 9) +
      padL(fmt(r.rmsSteady_mdeg), 10),
    );
  }

  console.log('');
  console.log('SS RMS = RMS over the final 10 s (steady state). RMS = whole closed-loop run, including the acquisition transient.');
  console.log('Res px = |detected centroid - true beacon pixel|, computed post hoc for validation only.');
  console.log('');
}
