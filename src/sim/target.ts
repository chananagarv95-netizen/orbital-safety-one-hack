/**
 * Beacon / remote-terminal truth model.
 *
 * Produces the *actual* angular position of the far-end FSOC terminal as seen
 * from the local terminal. This is ground truth: it drives the image formation
 * and the world-view overlay, and it is the reference the scoring code compares
 * against. It is never visible to the detector or the estimator.
 */

import { TrajectoryId, TruthState } from './types';
import { makeRng, wrap180 } from './mathx';

interface TrajSpec {
  id: TrajectoryId;
  label: string;
  description: string;
  /** Where the beacon starts relative to the camera's initial boresight. */
  startOffsetAz: number;
  startOffsetEl: number;
}

export const TRAJECTORIES: TrajSpec[] = [
  {
    id: 'linear-pass',
    label: 'Linear Pass',
    description:
      'Constant angular-rate transit with slow elevation drift. Baseline case for steady-state tracking error.',
    startOffsetAz: -4.2,
    startOffsetEl: 1.5,
  },
  {
    id: 'orbital-arc',
    label: 'Orbital Arc',
    description:
      'Raised-cosine elevation arc with monotonic azimuth sweep. Angular rate peaks at culmination, stressing the feed-forward path.',
    startOffsetAz: -4.4,
    startOffsetEl: -1.9,
  },
  {
    id: 'serpentine',
    label: 'Serpentine',
    description:
      'Sinusoidal elevation weave on a drifting azimuth — representative of a manoeuvring ground vehicle.',
    startOffsetAz: -4.0,
    startOffsetEl: 2.0,
  },
  {
    id: 'evasive',
    label: 'Evasive',
    description:
      'Jerk-limited piecewise-random accelerations. Worst case for a constant-velocity motion model.',
    startOffsetAz: -3.9,
    startOffsetEl: -2.2,
  },
];

export class Target {
  az = 0;
  el = 0;
  azRate = 0;
  elRate = 0;
  rangeKm = 12;

  private t = 0;
  private rng = makeRng(20260902);
  private trajectory: TrajectoryId = 'linear-pass';

  // evasive-mode internal state
  private evAzAcc = 0;
  private evElAcc = 0;
  private evNext = 0;

  // orbital-arc parameters
  private arcDuration = 46;

  constructor(
    private baseAz = 0,
    private baseEl = 0,
  ) {
    this.reset('linear-pass', baseAz, baseEl);
  }

  reset(trajectory: TrajectoryId, boresightAz: number, boresightEl: number, seed = 20260902) {
    const spec = TRAJECTORIES.find((s) => s.id === trajectory) ?? TRAJECTORIES[0];
    this.trajectory = trajectory;
    this.baseAz = boresightAz;
    this.baseEl = boresightEl;
    this.t = 0;
    this.rng = makeRng(seed);
    this.az = wrap180(boresightAz + spec.startOffsetAz);
    this.el = boresightEl + spec.startOffsetEl;
    this.azRate = 0;
    this.elRate = 0;
    this.rangeKm = 12;
    this.evAzAcc = 0;
    this.evElAcc = 0;
    this.evNext = 0;
  }

  /** Advance truth by dt seconds. */
  step(dt: number): TruthState {
    this.t += dt;
    const t = this.t;

    switch (this.trajectory) {
      case 'linear-pass': {
        this.azRate = 1.35;
        this.elRate = 0.28 * Math.cos(t * 0.16);
        this.rangeKm = 12 + 2.5 * Math.sin(t * 0.09);
        break;
      }
      case 'orbital-arc': {
        // Azimuth sweeps steadily; elevation follows a raised-cosine arc whose
        // rate peaks at culmination.
        const phase = Math.min(t / this.arcDuration, 1) * Math.PI;
        this.azRate = 1.15 + 0.9 * Math.sin(phase);
        this.elRate = (Math.PI / this.arcDuration) * 5.2 * Math.cos(phase);
        this.rangeKm = 16 - 6 * Math.sin(phase);
        break;
      }
      case 'serpentine': {
        this.azRate = 1.05;
        this.elRate = 2.1 * Math.cos(t * 0.62);
        this.rangeKm = 11 + 1.5 * Math.sin(t * 0.21);
        break;
      }
      case 'evasive': {
        // Piecewise-constant angular acceleration, re-drawn on a random dwell.
        // Jerk is limited by holding each acceleration for >= 0.7 s.
        if (t >= this.evNext) {
          this.evNext = t + 0.7 + this.rng() * 1.6;
          this.evAzAcc = (this.rng() - 0.5) * 5.0;
          this.evElAcc = (this.rng() - 0.5) * 4.2;
        }
        this.azRate += this.evAzAcc * dt;
        this.elRate += this.evElAcc * dt;
        // Keep the manoeuvre bounded and biased to cross the field.
        this.azRate = Math.max(-3.4, Math.min(3.6, this.azRate * 0.995 + 0.012));
        this.elRate = Math.max(-3.0, Math.min(3.0, this.elRate * 0.99));
        this.rangeKm = 12 + 2 * Math.sin(t * 0.13);
        break;
      }
    }

    this.az = wrap180(this.az + this.azRate * dt);
    this.el += this.elRate * dt;

    // Soft elevation bound so the target cannot wander to a degenerate pole.
    if (this.el > 62) {
      this.el = 62;
      this.elRate = -Math.abs(this.elRate);
    } else if (this.el < -62) {
      this.el = -62;
      this.elRate = Math.abs(this.elRate);
    }

    return this.state();
  }

  state(): TruthState {
    return {
      az: this.az,
      el: this.el,
      azRate: this.azRate,
      elRate: this.elRate,
      rangeKm: this.rangeKm,
    };
  }

  get elapsed() {
    return this.t;
  }
}
