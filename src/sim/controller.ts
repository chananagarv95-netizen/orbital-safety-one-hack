/**
 * Gimbal rate controller: PID on the axis pointing error, with velocity
 * feed-forward from the Kalman rate estimate.
 *
 *   cmd = kp*e + ki*∫e + kd*ė + kff*targetRate
 *
 *  - ė is taken as (estimated target rate - current gimbal rate) rather than a
 *    numerical derivative of e, which would amplify centroid noise.
 *  - Anti-windup is conditional integration: the integrator is frozen whenever
 *    the command is saturated and the error would push it further into
 *    saturation, and it is bled off while coasting.
 *  - Feed-forward is what keeps steady-state lag small on a constant-rate
 *    target; without it the PID must build an integral term to track a ramp,
 *    which is slower and looks worse.
 */

import { CONTROL, GIMBAL } from './config';
import { clamp } from './mathx';

export interface ControlOutput {
  azCmd: number;
  elCmd: number;
  azSat: boolean;
  elSat: boolean;
  iAz: number;
  iEl: number;
}

export class GimbalController {
  private iAz = 0;
  private iEl = 0;
  feedForward = true;

  readonly out: ControlOutput = {
    azCmd: 0,
    elCmd: 0,
    azSat: false,
    elSat: false,
    iAz: 0,
    iEl: 0,
  };

  reset() {
    this.iAz = 0;
    this.iEl = 0;
    this.out.azCmd = 0;
    this.out.elCmd = 0;
    this.out.azSat = false;
    this.out.elSat = false;
    this.out.iAz = 0;
    this.out.iEl = 0;
  }

  /** Decay the integrator when the loop is open (no track). */
  relax(dt: number) {
    const k = Math.exp(-dt / 0.35);
    this.iAz *= k;
    this.iEl *= k;
  }

  /**
   * @param eAz,eEl        axis pointing error (target - boresight), deg
   * @param tRateAz,tRateEl estimated target angular rate, deg/s
   * @param gRateAz,gRateEl current gimbal rate, deg/s
   * @param integrate      false while coasting/acquiring, to avoid winding up
   *                       on an estimate that has no fresh measurement
   */
  compute(
    dt: number,
    eAz: number,
    eEl: number,
    tRateAz: number,
    tRateEl: number,
    gRateAz: number,
    gRateEl: number,
    integrate: boolean,
  ): ControlOutput {
    const ff = this.feedForward ? CONTROL.kff : 0;

    const dAz = tRateAz - gRateAz;
    const dEl = tRateEl - gRateEl;

    const rawAz =
      CONTROL.kp * eAz + CONTROL.ki * this.iAz + CONTROL.kd * dAz + ff * tRateAz;
    const rawEl =
      CONTROL.kp * eEl + CONTROL.ki * this.iEl + CONTROL.kd * dEl + ff * tRateEl;

    const azSat = Math.abs(rawAz) > GIMBAL.maxRate;
    const elSat = Math.abs(rawEl) > GIMBAL.maxRate;

    // Conditional integration: only accumulate when it will not deepen an
    // existing saturation.
    if (integrate) {
      if (!azSat || Math.sign(eAz) !== Math.sign(rawAz)) {
        this.iAz = clamp(
          this.iAz + eAz * dt,
          -CONTROL.integratorClamp,
          CONTROL.integratorClamp,
        );
      }
      if (!elSat || Math.sign(eEl) !== Math.sign(rawEl)) {
        this.iEl = clamp(
          this.iEl + eEl * dt,
          -CONTROL.integratorClamp,
          CONTROL.integratorClamp,
        );
      }
    } else {
      this.relax(dt);
    }

    this.out.azCmd = clamp(rawAz, -GIMBAL.maxRate, GIMBAL.maxRate);
    this.out.elCmd = clamp(rawEl, -GIMBAL.maxRate, GIMBAL.maxRate);
    this.out.azSat = azSat;
    this.out.elSat = elSat;
    this.out.iAz = this.iAz;
    this.out.iEl = this.iEl;
    return this.out;
  }
}

/**
 * Open-loop search pattern used while SCANNING: an expanding spiral about the
 * last known bearing. The radius grows with revolution count until it exceeds
 * the configured maximum, then restarts — so the search sweeps the uncertainty
 * region indefinitely rather than giving up.
 */
export class SpiralSearch {
  private theta = 0;
  private radius = 0;
  centerAz = 0;
  centerEl = 0;

  reset(centerAz: number, centerEl: number) {
    this.theta = 0;
    this.radius = 0.6;
    this.centerAz = centerAz;
    this.centerEl = centerEl;
  }

  /** @returns desired boresight offset from the search centre, deg. */
  step(dt: number, omega: number, growth: number, maxRadius: number) {
    this.theta += omega * dt;
    this.radius += (growth * omega * dt) / (2 * Math.PI);
    if (this.radius > maxRadius) this.radius = 0.6;
    return {
      az: this.centerAz + this.radius * Math.cos(this.theta),
      el: this.centerEl + this.radius * Math.sin(this.theta) * 0.62,
    };
  }
}
