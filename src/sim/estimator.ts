/**
 * Constant-velocity Kalman filter over the beacon's ABSOLUTE bearing.
 *
 * Why absolute bearing rather than tracking error: the boresight is being
 * actively slewed by the controller, so the error signal is not a
 * constant-velocity process. The target's own angular motion very nearly is.
 * Because the gimbal encoder angle is known, an absolute measurement is
 * reconstructed from (encoder angle + detected offset), the filter propagates
 * the target, and the error is recovered by differencing against the current
 * boresight. This is also what makes coasting meaningful: during a dropout the
 * filter keeps advancing the *target*, so the controller keeps receiving a
 * sensible error even though the boresight is still moving.
 *
 * Per axis: x = [angle, rate], F = [[1,dt],[0,1]], H = [1,0].
 * Q is the standard continuous white-noise-acceleration discretisation.
 * R is derived from the measured detection SNR, so a faint, noisy blob is
 * trusted less than a bright one.
 */

import { KALMAN } from './config';
import { AxisEstimate } from './types';
import { wrap180 } from './mathx';

class Axis {
  angle = 0;
  rate = 0;
  p00: number = KALMAN.p0Angle;
  p01 = 0;
  p10 = 0;
  p11: number = KALMAN.p0Rate;
  innovation = 0;
  nis = 0;
  lastRejected = false;

  constructor(private readonly wrap: boolean) {}

  init(angle: number, rate = 0) {
    this.angle = angle;
    this.rate = rate;
    this.p00 = KALMAN.p0Angle;
    this.p01 = 0;
    this.p10 = 0;
    this.p11 = KALMAN.p0Rate;
    this.innovation = 0;
    this.nis = 0;
    this.lastRejected = false;
  }

  predict(dt: number, q: number) {
    this.angle += this.rate * dt;
    if (this.wrap) this.angle = wrap180(this.angle);

    const { p00, p01, p10, p11 } = this;
    const dt2 = dt * dt;
    const dt3 = dt2 * dt;
    this.p00 = p00 + dt * (p01 + p10) + dt2 * p11 + (q * dt3) / 3;
    this.p01 = p01 + dt * p11 + (q * dt2) / 2;
    this.p10 = p10 + dt * p11 + (q * dt2) / 2;
    this.p11 = p11 + q * dt;
  }

  /** @returns true if the measurement was accepted. */
  update(z: number, r: number): boolean {
    const s = this.p00 + r;
    let innov = z - this.angle;
    if (this.wrap) innov = wrap180(innov);
    this.innovation = innov;
    this.nis = (innov * innov) / s;

    // Innovation gate: an outlier (a distractor briefly winning the scoring)
    // must not be allowed to yank the track.
    if (this.nis > KALMAN.nisReject) {
      this.lastRejected = true;
      return false;
    }
    this.lastRejected = false;

    const k0 = this.p00 / s;
    const k1 = this.p10 / s;
    const p00 = this.p00,
      p01 = this.p01,
      p10 = this.p10,
      p11 = this.p11;

    this.angle += k0 * innov;
    if (this.wrap) this.angle = wrap180(this.angle);
    this.rate += k1 * innov;

    this.p00 = (1 - k0) * p00;
    this.p01 = (1 - k0) * p01;
    this.p10 = p10 - k1 * p00;
    this.p11 = p11 - k1 * p01;
    return true;
  }

  get sigma() {
    return Math.sqrt(Math.max(0, this.p00));
  }

  snapshot(): AxisEstimate {
    return {
      angle: this.angle,
      rate: this.rate,
      sigma: this.sigma,
      innovation: this.innovation,
      nis: this.nis,
    };
  }
}

export class BeaconEstimator {
  readonly az = new Axis(true);
  readonly el = new Axis(false);
  initialized = false;
  coasting = false;
  coastFrames = 0;
  coastTime = 0;
  /** Consecutive accepted updates — used by the state machine's dwell logic. */
  hits = 0;
  misses = 0;

  reset() {
    this.initialized = false;
    this.coasting = false;
    this.coastFrames = 0;
    this.coastTime = 0;
    this.hits = 0;
    this.misses = 0;
  }

  init(az: number, el: number, azRate = 0, elRate = 0) {
    this.az.init(az, azRate);
    this.el.init(el, elRate);
    this.initialized = true;
    this.coasting = false;
    this.coastFrames = 0;
    this.coastTime = 0;
    this.hits = 1;
    this.misses = 0;
  }

  predict(dt: number) {
    if (!this.initialized) return;
    this.az.predict(dt, KALMAN.q);
    this.el.predict(dt, KALMAN.q);
  }

  /** Measurement noise variance from detection SNR (deg^2). */
  static rFromSnr(snrDb: number): number {
    const scale = Math.pow(10, (KALMAN.rSnrRef - snrDb) / 10);
    return Math.min(KALMAN.rBase * 1000, Math.max(KALMAN.rBase, KALMAN.rBase * scale));
  }

  update(zAz: number, zEl: number, snrDb: number, dt: number): boolean {
    if (!this.initialized) {
      this.init(zAz, zEl);
      return true;
    }
    const r = BeaconEstimator.rFromSnr(snrDb);
    const okA = this.az.update(zAz, r);
    const okE = this.el.update(zEl, r);
    const ok = okA && okE;
    if (ok) {
      this.hits++;
      this.misses = 0;
      this.coasting = false;
      this.coastFrames = 0;
      this.coastTime = 0;
    } else {
      this.noUpdate(dt);
    }
    return ok;
  }

  /** Called when there is no usable measurement this frame. */
  noUpdate(dt: number) {
    if (!this.initialized) return;
    this.coasting = true;
    this.coastFrames++;
    this.coastTime += dt;
    this.misses++;
    this.hits = 0;
  }
}
