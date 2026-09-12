/**
 * Regenerates src/sim/results.generated.ts from a live run of the tracking
 * engine, so the methodology page can never quote a number the simulation does
 * not actually produce.
 *
 *   npx tsx src/sim/generateResults.ts
 */

import { runScenario, SCENARIOS, ScenarioResult } from './validate';
import { IFOV_DEG, SENSOR, GIMBAL, TRACK, KALMAN, CONTROL, SIM, DETECTOR, BEACON } from './config';
import * as fs from 'fs';
import * as path from 'path';

const results: ScenarioResult[] = SCENARIOS.map(runScenario);
const sweep = [0, 0.2, 0.4, 0.6, 0.7, 0.8, 0.9, 1.0].map((tb) => {
  const r = runScenario({ name: `turb ${tb}`, trajectory: 'linear-pass', seconds: 60, disturbance: { turbulence: tb, sensorNoise: tb * 0.6 } });
  return { turbulence: tb, meanSnrDb: r.meanSnrDb, timeToFirstLock: r.timeToFirstLock, lockPercent: r.lockPercent, rmsSteady_mdeg: r.rmsSteady_mdeg };
});

const header = `/**
 * GENERATED FILE — DO NOT EDIT BY HAND.
 *
 * Produced by running src/sim/validate.ts against the tracking engine.
 * Every figure quoted on the methodology page comes from this file, so the
 * page cannot drift away from what the simulation actually does.
 *
 * Regenerate with:  npx tsx src/sim/generateResults.ts
 * Generated: ${new Date().toISOString().slice(0, 10)}
 */

export interface ScenarioResult {\n  name: string;\n  rmsSteady_mdeg: number;\n  rmsAll_mdeg: number;\n  rmsAll_urad: number;\n  peak_mdeg: number;\n  lockPercent: number;\n  timeToFirstLock: number | null;\n  reacqTime: number | null;\n  detectionRate: number;\n  meanSnrDb: number;\n  meanLatencyMs: number;\n  saturationPercent: number;\n  controlEffort: number;\n  residualMeanPx: number;\n  residualP95Px: number;\n  residualSamples: number;\n  finalState: string;\n  maxCoast: number;\n}

export const GENERATED_AT = '${new Date().toISOString().slice(0, 10)}';

export const SIM_CONSTANTS = ${JSON.stringify({
  sensorW: SENSOR.width, sensorH: SENSOR.height, fovX: SENSOR.fovX, fovY: SENSOR.fovY,
  ifovMdeg: +(IFOV_DEG * 1000).toFixed(3), ifovUrad: +(IFOV_DEG * 17453.292519943295).toFixed(1),
  focalPx: +(SENSOR.width / 2 / Math.tan((SENSOR.fovX / 2) * Math.PI / 180)).toFixed(1),
  stepMs: +(SIM.fixedDt * 1000).toFixed(2),
  maxRate: GIMBAL.maxRate, maxAccel: GIMBAL.maxAccel, tau: GIMBAL.tau,
  lockEnterMdeg: TRACK.lockEnter * 1000, lockExitMdeg: TRACK.lockExit * 1000,
  maxCoast: TRACK.maxCoast, minAcquireSnrDb: TRACK.minAcquireSnrDb, minTrackSnrDb: TRACK.minTrackSnrDb,
  kSigma: DETECTOR.kSigma, minBlobSigma: DETECTOR.minBlobSigma, maxBlobSigma: DETECTOR.maxBlobSigma,
  q: KALMAN.q, kp: CONTROL.kp, ki: CONTROL.ki, kd: CONTROL.kd, kff: CONTROL.kff,
  basePsfSigma: BEACON.basePsfSigma,
}, null, 2)} as const;

export const RESULTS: ScenarioResult[] = ${JSON.stringify(results.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(4) : v]))), null, 2)};

export const TURBULENCE_SWEEP = ${JSON.stringify(sweep.map(s => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(3) : v]))), null, 2)};
`;
fs.writeFileSync(path.join(__dirname, 'results.generated.ts'), header);
console.log('wrote results.generated.ts with', results.length, 'scenarios and', sweep.length, 'sweep points');
