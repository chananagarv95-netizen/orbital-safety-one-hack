/**
 * Virtual camera + two-axis gimbal.
 *
 * Camera model: ideal pinhole, no distortion.
 *   f = (W/2) / tan(FOVx/2)
 *   A world bearing (az, el) is converted to a unit vector, expressed in the
 *   camera frame via the boresight/right/up triad, and projected as
 *   u = cx + f*(x/z), v = cy - f*(y/z).
 * The inverse maps a pixel back to a world bearing, which is how a detected
 * centroid becomes an angular measurement.
 *
 * Gimbal model: first-order rate actuator with acceleration and rate limits.
 *   rate_dot = clamp((cmd - rate)/tau, +-maxAccel)
 *   angle   += rate*dt
 * A base-motion disturbance is added to the reported pointing, representing
 * vehicle vibration that the encoder cannot distinguish from commanded motion.
 */

import { DEG, RAD, clamp, wrap180 } from './mathx';
import { FOCAL_PX, GIMBAL, SENSOR } from './config';

export interface Projection {
  u: number;
  v: number;
  /** In front of the camera (z > 0). */
  inFront: boolean;
  /** Inside the sensor array. */
  inFov: boolean;
}

export interface Bearing {
  az: number;
  el: number;
}

const CX = SENSOR.width / 2 - 0.5;
const CY = SENSOR.height / 2 - 0.5;

/** Unit vector for a world bearing. */
function dirOf(azDeg: number, elDeg: number, out: Float64Array) {
  const a = azDeg * DEG;
  const e = elDeg * DEG;
  const ce = Math.cos(e);
  out[0] = ce * Math.cos(a);
  out[1] = ce * Math.sin(a);
  out[2] = Math.sin(e);
}

export class VirtualCamera {
  az: number;
  el: number;
  azRate = 0;
  elRate = 0;

  /** Base-motion disturbance currently applied to the boresight, deg. */
  distAz = 0;
  distEl = 0;

  azSaturated = false;
  elSaturated = false;

  readonly width = SENSOR.width;
  readonly height = SENSOR.height;
  readonly focal = FOCAL_PX;
  readonly cx = CX;
  readonly cy = CY;

  // Scratch vectors — reused so projection is allocation-free.
  private _t = new Float64Array(3);
  private _b = new Float64Array(3);
  private _r = new Float64Array(3);
  private _u = new Float64Array(3);

  constructor(az = 0, el = 0) {
    this.az = az;
    this.el = el;
  }

  reset(az = 0, el = 0) {
    this.az = az;
    this.el = el;
    this.azRate = 0;
    this.elRate = 0;
    this.distAz = 0;
    this.distEl = 0;
    this.azSaturated = false;
    this.elSaturated = false;
  }

  /** Effective pointing = commanded gimbal angle + base disturbance. */
  get pointAz() {
    return this.az + this.distAz;
  }
  get pointEl() {
    return this.el + this.distEl;
  }

  /**
   * Encoder-reported boresight. The control loop and the estimator only ever
   * see this quantised value, not the true pointing — a real system has the
   * same limitation.
   */
  get encoderAz() {
    return Math.round(this.az / GIMBAL.encoderLsb) * GIMBAL.encoderLsb;
  }
  get encoderEl() {
    return Math.round(this.el / GIMBAL.encoderLsb) * GIMBAL.encoderLsb;
  }

  private buildBasis() {
    const a = this.pointAz * DEG;
    const e = this.pointEl * DEG;
    const ca = Math.cos(a),
      sa = Math.sin(a),
      ce = Math.cos(e),
      se = Math.sin(e);
    // boresight
    this._b[0] = ce * ca;
    this._b[1] = ce * sa;
    this._b[2] = se;
    // right (horizontal, +azimuth direction)
    this._r[0] = -sa;
    this._r[1] = ca;
    this._r[2] = 0;
    // up = b x r
    this._u[0] = -se * ca;
    this._u[1] = -se * sa;
    this._u[2] = ce;
  }

  /** World bearing -> pixel. */
  project(azDeg: number, elDeg: number, out: Projection): Projection {
    this.buildBasis();
    dirOf(azDeg, elDeg, this._t);
    const t = this._t,
      b = this._b,
      r = this._r,
      up = this._u;
    const z = t[0] * b[0] + t[1] * b[1] + t[2] * b[2];
    if (z <= 1e-6) {
      out.u = NaN;
      out.v = NaN;
      out.inFront = false;
      out.inFov = false;
      return out;
    }
    const x = t[0] * r[0] + t[1] * r[1] + t[2] * r[2];
    const y = t[0] * up[0] + t[1] * up[1] + t[2] * up[2];
    out.u = CX + this.focal * (x / z);
    out.v = CY - this.focal * (y / z);
    out.inFront = true;
    out.inFov =
      out.u >= 0 && out.u <= this.width - 1 && out.v >= 0 && out.v <= this.height - 1;
    return out;
  }

  /** Pixel -> world bearing (inverse projection of a detected centroid). */
  unproject(u: number, v: number): Bearing {
    this.buildBasis();
    const x = (u - CX) / this.focal;
    const y = -(v - CY) / this.focal;
    const b = this._b,
      r = this._r,
      up = this._u;
    let wx = x * r[0] + y * up[0] + b[0];
    let wy = x * r[1] + y * up[1] + b[1];
    let wz = x * r[2] + y * up[2] + b[2];
    const n = Math.hypot(wx, wy, wz) || 1;
    wx /= n;
    wy /= n;
    wz /= n;
    return {
      az: Math.atan2(wy, wx) * RAD,
      el: Math.asin(clamp(wz, -1, 1)) * RAD,
    };
  }

  /**
   * Cross-boresight angular offset corresponding to a pixel coordinate.
   * This is the quantity charted as "tracking error": it is measured the same
   * way whether it comes from a detected centroid or from a projected estimate,
   * so measured and coasted error are directly comparable.
   */
  angularOffsetFromPixel(u: number, v: number): Bearing {
    return {
      az: Math.atan((u - CX) / this.focal) * RAD,
      el: -Math.atan((v - CY) / this.focal) * RAD,
    };
  }

  /**
   * Angular offset of a bearing from the current boresight, in gimbal axes.
   * Used by the controller, which commands axis rates rather than on-sky rates.
   */
  offsetOf(azDeg: number, elDeg: number): Bearing {
    return {
      az: wrap180(azDeg - this.pointAz) * Math.cos(this.pointEl * DEG),
      el: elDeg - this.pointEl,
    };
  }

  /** Apply a rate command for dt seconds. */
  integrate(dt: number, cmdAzRate: number, cmdElRate: number) {
    const ca = clamp(cmdAzRate, -GIMBAL.maxRate, GIMBAL.maxRate);
    const ce = clamp(cmdElRate, -GIMBAL.maxRate, GIMBAL.maxRate);
    this.azSaturated = Math.abs(cmdAzRate) > GIMBAL.maxRate * 0.995;
    this.elSaturated = Math.abs(cmdElRate) > GIMBAL.maxRate * 0.995;

    let aAz = (ca - this.azRate) / GIMBAL.tau;
    let aEl = (ce - this.elRate) / GIMBAL.tau;
    if (Math.abs(aAz) > GIMBAL.maxAccel) {
      aAz = Math.sign(aAz) * GIMBAL.maxAccel;
      this.azSaturated = true;
    }
    if (Math.abs(aEl) > GIMBAL.maxAccel) {
      aEl = Math.sign(aEl) * GIMBAL.maxAccel;
      this.elSaturated = true;
    }

    this.azRate = clamp(this.azRate + aAz * dt, -GIMBAL.maxRate, GIMBAL.maxRate);
    this.elRate = clamp(this.elRate + aEl * dt, -GIMBAL.maxRate, GIMBAL.maxRate);

    this.az = wrap180(this.az + this.azRate * dt);
    this.el = clamp(this.el + this.elRate * dt, -75, 75);
  }
}

export const makeProjection = (): Projection => ({
  u: NaN,
  v: NaN,
  inFront: false,
  inFov: false,
});
