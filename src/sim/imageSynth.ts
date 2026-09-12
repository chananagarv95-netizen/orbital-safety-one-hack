/**
 * Synthetic camera image formation.
 *
 * Produces the 8-bit grayscale frame that the detector consumes and that the
 * Mission Control camera view displays. These are the *same* pixels — the
 * displayed image is not a separate cosmetic rendering.
 *
 * Content model, in order of application:
 *   1. Bias + sky gradient
 *   2. Background star / distractor field, defined in world bearings so it
 *      translates across the array as the gimbal slews
 *   3. Beacon: 2-D Gaussian PSF, amplitude ~ 1/range^2 with scintillation,
 *      sigma inflated by turbulence, smeared along the relative image-plane
 *      motion to give motion blur
 *   4. Optional glint: a large bright distractor
 *   5. Additive read noise
 *
 * All buffers are preallocated and reused; the render path performs no
 * allocations.
 */

import { BEACON, GLINT, SENSOR, STARS } from './config';
import { GaussLut, makeRng } from './mathx';
import { Projection, VirtualCamera, makeProjection } from './camera';

export interface BeaconRenderParams {
  /** Beacon bearing including any atmospheric angle-of-arrival wander. */
  az: number;
  el: number;
  rangeKm: number;
  /** 0..1 */
  turbulence: number;
  /** Multiplicative amplitude modulation from scintillation, ~1.0 nominal. */
  scintillation: number;
  occluded: boolean;
  glint: boolean;
  /** Relative image-plane motion over the exposure, px. */
  smearU: number;
  smearV: number;
  /** Extra read-noise scale, 0..1. */
  sensorNoise: number;
}

interface Star {
  az: number;
  el: number;
  amp: number;
}

export class ImageSynth {
  readonly width = SENSOR.width;
  readonly height = SENSOR.height;

  /** The frame the detector reads. */
  readonly gray: Uint8ClampedArray;

  private acc: Float32Array;
  private gradient: Float32Array;
  private stars: Star[] = [];
  private lut = new GaussLut(8192, 0xc0ffee);
  private proj: Projection = makeProjection();

  /** Last rendered beacon PSF sigma, exposed for telemetry. */
  lastPsfSigma: number = BEACON.basePsfSigma;
  /** Where the beacon actually landed, for overlay/scoring only. */
  lastBeaconU = NaN;
  lastBeaconV = NaN;
  lastBeaconVisible = false;

  private glintPhase = 0;
  /** Deterministic noise-field rotation, so runs are reproducible. */
  private noiseSeq = 0;

  constructor(seed = 4242) {
    const n = this.width * this.height;
    this.gray = new Uint8ClampedArray(n);
    this.acc = new Float32Array(n);
    this.gradient = new Float32Array(n);

    // Static sky gradient: brighter toward the horizon (bottom of frame).
    for (let y = 0; y < this.height; y++) {
      const g = 9 * (y / (this.height - 1)) ** 1.6;
      for (let x = 0; x < this.width; x++) this.gradient[y * this.width + x] = g;
    }

    const rng = makeRng(seed);
    for (let i = 0; i < STARS.count; i++) {
      this.stars.push({
        az: (rng() - 0.5) * 2 * STARS.spreadAz,
        el: (rng() - 0.5) * 2 * STARS.spreadEl,
        amp: STARS.minAmp + rng() * (STARS.maxAmp - STARS.minAmp),
      });
    }
  }

  /**
   * Additive 2-D Gaussian spot, clipped to the array.
   * `peakAtBase` is the peak DN the source would produce at `baseSigma`;
   * flux is conserved as sigma changes, so a broadened spot is dimmer.
   */
  private splat(
    cu: number,
    cv: number,
    peakAtBase: number,
    sigma: number,
    baseSigma = sigma,
  ) {
    const amp = peakAtBase * (baseSigma * baseSigma) / (sigma * sigma);
    if (!Number.isFinite(cu) || !Number.isFinite(cv)) return;
    const rad = Math.ceil(sigma * 3.2);
    const x0 = Math.max(0, Math.floor(cu - rad));
    const x1 = Math.min(this.width - 1, Math.ceil(cu + rad));
    const y0 = Math.max(0, Math.floor(cv - rad));
    const y1 = Math.min(this.height - 1, Math.ceil(cv + rad));
    if (x1 < x0 || y1 < y0) return;
    const inv = 1 / (2 * sigma * sigma);
    for (let y = y0; y <= y1; y++) {
      const dy = y - cv;
      const dy2 = dy * dy;
      const row = y * this.width;
      for (let x = x0; x <= x1; x++) {
        const dx = x - cu;
        this.acc[row + x] += amp * Math.exp(-(dx * dx + dy2) * inv);
      }
    }
  }

  /**
   * Render one frame.
   * @param cam camera whose current pointing defines the projection
   */
  render(cam: VirtualCamera, p: BeaconRenderParams): Uint8ClampedArray {
    const n = this.width * this.height;

    // 1. bias + gradient
    for (let i = 0; i < n; i++) this.acc[i] = SENSOR.baseLevel + this.gradient[i];

    // 2. background field
    for (let i = 0; i < this.stars.length; i++) {
      const s = this.stars[i];
      cam.project(s.az, s.el, this.proj);
      if (!this.proj.inFront) continue;
      if (
        this.proj.u < -8 ||
        this.proj.u > this.width + 8 ||
        this.proj.v < -8 ||
        this.proj.v > this.height + 8
      )
        continue;
      // Stars smear slightly with gimbal rate too.
      const smear = Math.min(2.2, Math.hypot(p.smearU, p.smearV) * 0.35);
      const ss = STARS.sigma + smear * 0.4;
      this.splat(this.proj.u, this.proj.v, s.amp, ss, STARS.sigma);
    }

    // 3. beacon
    const sigma = BEACON.basePsfSigma + BEACON.turbPsfSigma * p.turbulence;
    this.lastPsfSigma = sigma;
    cam.project(p.az, p.el, this.proj);
    this.lastBeaconU = this.proj.u;
    this.lastBeaconV = this.proj.v;
    this.lastBeaconVisible = this.proj.inFov && !p.occluded;

    if (this.proj.inFront && !p.occluded) {
      const rangeFactor = (BEACON.refRangeKm / Math.max(1, p.rangeKm)) ** 2;
      const amp = BEACON.refAmplitude * rangeFactor * Math.max(0.05, p.scintillation);
      // Motion blur: distribute the flux along the smear vector.
      const len = Math.hypot(p.smearU, p.smearV);
      const steps = Math.max(1, Math.min(7, Math.round(len)));
      const per = amp / steps;
      for (let k = 0; k < steps; k++) {
        const f = steps === 1 ? 0 : k / (steps - 1) - 0.5;
        this.splat(
          this.proj.u + p.smearU * f,
          this.proj.v + p.smearV * f,
          per,
          sigma,
          BEACON.basePsfSigma,
        );
      }
    }

    // 4. glint — a large, bright, slowly drifting distractor. Deliberately
    //    bright enough to be a plausible candidate so the detector's scoring
    //    (and the tracking gate) have to earn their place.
    if (p.glint) {
      this.glintPhase += 0.013;
      const gu = this.width * (0.5 + 0.32 * Math.sin(this.glintPhase * 1.7));
      const gv = this.height * (0.5 + 0.3 * Math.cos(this.glintPhase * 1.1));
      this.splat(gu, gv, GLINT.amplitude, GLINT.sigma, GLINT.sigma);
    }

    // 5. read noise
    const ns =
      SENSOR.readNoiseSigma * (1 + 1.2 * p.sensorNoise) * (1 + 0.5 * p.turbulence);
    this.noiseSeq = (this.noiseSeq + 2711) & 8191;
    this.lut.reseat(this.noiseSeq);
    for (let i = 0; i < n; i++) {
      const v = this.acc[i] + this.lut.next() * ns;
      this.gray[i] = v < 0 ? 0 : v > 255 ? 255 : v;
    }

    return this.gray;
  }
}

/**
 * Display transfer function, built once.
 *
 * DISPLAY ONLY. A raw 8-bit frame with a 16 DN pedestal is almost black on a
 * screen; a real ground station applies a stretch before showing the operator
 * the sensor image. This applies gain + gamma so the background field and the
 * beacon are legible, exactly as such a viewer would.
 *
 * The detector never sees this. It reads `ImageSynth.gray`, the untouched
 * linear frame — which is why the SNR figures on screen stay meaningful.
 */
const DISPLAY_LUT = (() => {
  const lut = new Uint8ClampedArray(256);
  const blackPoint = 11; // just under the bias pedestal
  const gain = 1.45;
  const gamma = 0.68;
  for (let i = 0; i < 256; i++) {
    const x = Math.max(0, Math.min(1, ((i - blackPoint) / (255 - blackPoint)) * gain));
    lut[i] = Math.round(255 * Math.pow(x, gamma));
  }
  return lut;
})();

/** Expand a grayscale frame into RGBA for canvas display. Reuses `rgba`. */
export function grayToRgba(
  gray: Uint8ClampedArray,
  rgba: Uint8ClampedArray,
): Uint8ClampedArray {
  for (let i = 0, j = 0; i < gray.length; i++, j += 4) {
    const g = DISPLAY_LUT[gray[i]];
    // Slight cyan cast so the feed reads as a monochrome sensor on a dark UI.
    rgba[j] = g * 0.84;
    rgba[j + 1] = g * 0.96;
    rgba[j + 2] = g;
    rgba[j + 3] = 255;
  }
  return rgba;
}
