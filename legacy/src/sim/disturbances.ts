/**
 * Disturbance model for a mobile terminal.
 *
 * Deliberately scoped: each effect is the simplest model that produces the
 * right *qualitative* behaviour and enters the loop at the physically correct
 * point. No Kolmogorov phase screens — see the limitations section of the
 * methodology page.
 *
 *   vibration   -> base angular motion added to the boresight. The encoder
 *                  cannot see it, so it appears to the loop as target motion.
 *   gust        -> transient step with exponential decay on the base.
 *   turbulence  -> (a) angle-of-arrival wander, an OU process added to the
 *                      beacon's apparent bearing;
 *                  (b) PSF broadening;
 *                  (c) log-normal scintillation of received amplitude.
 *   occlusion   -> beacon flux removed entirely.
 *   glint       -> bright distractor rendered into the frame.
 */

import { DisturbanceSettings } from './types';
import { OrnsteinUhlenbeck, makeRng } from './mathx';

export interface DisturbanceOutput {
  /** Base-motion angles applied to the gimbal, deg. */
  baseAz: number;
  baseEl: number;
  /** Apparent-bearing wander added to the beacon, deg. */
  aoaAz: number;
  aoaEl: number;
  /** Amplitude modulation, ~1.0 nominal. */
  scintillation: number;
  gustAz: number;
  gustEl: number;
}

const VIB_MODES = [
  { f: 7.3, a: 1.0 },
  { f: 13.9, a: 0.55 },
  { f: 22.7, a: 0.32 },
  { f: 41.1, a: 0.15 },
];

export class DisturbanceModel {
  settings: DisturbanceSettings = {
    vibration: 0,
    turbulence: 0,
    gust: 0,
    glint: false,
    occlusion: false,
    sensorNoise: 0,
  };

  readonly out: DisturbanceOutput = {
    baseAz: 0,
    baseEl: 0,
    aoaAz: 0,
    aoaEl: 0,
    scintillation: 1,
    gustAz: 0,
    gustEl: 0,
  };

  private t = 0;
  private rng = makeRng(9182736);
  private phase: number[] = VIB_MODES.map(() => 0);
  private vibNoiseAz: OrnsteinUhlenbeck;
  private vibNoiseEl: OrnsteinUhlenbeck;
  private aoaAz: OrnsteinUhlenbeck;
  private aoaEl: OrnsteinUhlenbeck;
  private scint: OrnsteinUhlenbeck;
  private gustAz = 0;
  private gustEl = 0;
  private gustNext = 3.5;

  constructor() {
    this.vibNoiseAz = new OrnsteinUhlenbeck(0.045, 1, this.rng);
    this.vibNoiseEl = new OrnsteinUhlenbeck(0.045, 1, this.rng);
    this.aoaAz = new OrnsteinUhlenbeck(0.28, 1, this.rng);
    this.aoaEl = new OrnsteinUhlenbeck(0.28, 1, this.rng);
    this.scint = new OrnsteinUhlenbeck(0.12, 1, this.rng);
    this.phase = VIB_MODES.map(() => this.rng() * Math.PI * 2);
  }

  reset() {
    this.t = 0;
    this.gustAz = 0;
    this.gustEl = 0;
    this.gustNext = 3.5;
    this.vibNoiseAz.reset();
    this.vibNoiseEl.reset();
    this.aoaAz.reset();
    this.aoaEl.reset();
    this.scint.reset();
    this.out.baseAz = 0;
    this.out.baseEl = 0;
    this.out.aoaAz = 0;
    this.out.aoaEl = 0;
    this.out.gustAz = 0;
    this.out.gustEl = 0;
    this.out.scintillation = 1;
  }

  /** Fire a single gust immediately (demo button). */
  triggerGust(strength = 1) {
    const mag = 0.55 * strength;
    this.gustAz += (this.rng() - 0.5) * 2 * mag;
    this.gustEl += (this.rng() - 0.5) * 2 * mag * 0.7;
  }

  step(dt: number): DisturbanceOutput {
    this.t += dt;
    const s = this.settings;

    // --- vibration: deterministic modes + coloured noise floor -----------
    let vAz = 0,
      vEl = 0;
    if (s.vibration > 0) {
      const amp = 0.075 * s.vibration; // deg at full scale
      for (let i = 0; i < VIB_MODES.length; i++) {
        const m = VIB_MODES[i];
        this.phase[i] += 2 * Math.PI * m.f * dt;
        vAz += amp * m.a * Math.sin(this.phase[i]);
        vEl += amp * m.a * 0.78 * Math.sin(this.phase[i] * 0.91 + 1.1);
      }
      this.vibNoiseAz.setSigma(amp * 0.5);
      this.vibNoiseEl.setSigma(amp * 0.5);
      vAz += this.vibNoiseAz.step(dt);
      vEl += this.vibNoiseEl.step(dt);
    }

    // --- gust: random arrivals plus exponential decay --------------------
    if (s.gust > 0) {
      if (this.t >= this.gustNext) {
        this.gustNext = this.t + 2.5 + this.rng() * 5.0;
        this.triggerGust(s.gust);
      }
    }
    const decay = Math.exp(-dt / 0.75);
    this.gustAz *= decay;
    this.gustEl *= decay;

    // --- turbulence ------------------------------------------------------
    let aAz = 0,
      aEl = 0,
      sc = 1;
    if (s.turbulence > 0) {
      const sigma = 0.05 * s.turbulence; // deg of AoA wander at full scale
      this.aoaAz.setSigma(sigma);
      this.aoaEl.setSigma(sigma);
      aAz = this.aoaAz.step(dt);
      aEl = this.aoaEl.step(dt);
      // Log-normal intensity fluctuation; sigma_chi grows with turbulence.
      this.scint.setSigma(0.42 * s.turbulence);
      sc = Math.exp(this.scint.step(dt) - 0.5 * (0.42 * s.turbulence) ** 2);
    }

    const o = this.out;
    o.baseAz = vAz + this.gustAz;
    o.baseEl = vEl + this.gustEl;
    o.aoaAz = aAz;
    o.aoaEl = aEl;
    o.scintillation = Math.max(0.04, sc);
    o.gustAz = this.gustAz;
    o.gustEl = this.gustEl;
    return o;
  }
}
