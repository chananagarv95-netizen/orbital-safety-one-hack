/**
 * ============================================================================
 *  PIXEL-ONLY BEACON DETECTOR  —  TRUTH BOUNDARY
 * ============================================================================
 *  This module is the reason the demonstration is a closed loop rather than an
 *  animation. It receives ONLY:
 *
 *      - the rendered 8-bit grayscale frame,
 *      - its dimensions,
 *      - an optional tracking gate, which is itself derived from the Kalman
 *        filter's own prediction (i.e. from past measurements), never truth.
 *
 *  It MUST NOT import target.ts, engine.ts, or any module that carries the
 *  beacon's true bearing, and it must never be handed the truth projection.
 *  If that boundary is ever broken the tracking claim collapses, so the
 *  dependency is deliberately kept to config + local types.
 *
 *  Algorithm (explainable line by line):
 *    1. Background estimate: strided mean/σ, then one σ-clipping pass so a
 *       bright beacon does not inflate its own noise floor.
 *    2. Threshold at  bgMean + k·bgStd.
 *    2b. Region-of-interest processing: once a track exists, only a window
 *       around the predicted position is segmented. A real tracker does the
 *       same — full-frame search is an acquisition mode, not a steady-state
 *       one — and it is what keeps the loop real-time.
 *    3. Connected components, 8-connectivity, iterative stack (never
 *       recursive — a large blob would overflow the call stack).
 *    4. Candidate rejection on area, bounding-box aspect ratio, and
 *       PSF consistency (the blob's intensity-weighted RMS radius must match
 *       what this optic can produce for a point source).
 *    5. Candidate scoring on SNR, area, and proximity to the tracking gate.
 *    6. Sub-pixel centroid: background-subtracted intensity-weighted first
 *       moment over the winning component.
 * ============================================================================
 */

import { DETECTOR } from './config';
import { Detection, Gate } from './types';

const MAXC = DETECTOR.maxCandidates;

export class BeaconDetector {
  private labels: Int32Array;
  private stack: Int32Array;

  // Per-candidate accumulators, preallocated.
  private cArea = new Int32Array(MAXC);
  private cPeak = new Float32Array(MAXC);
  private cSumI = new Float64Array(MAXC);
  private cSumIx = new Float64Array(MAXC);
  private cSumIy = new Float64Array(MAXC);
  private cSumIxx = new Float64Array(MAXC);
  private cSumIyy = new Float64Array(MAXC);
  private cMinX = new Int32Array(MAXC);
  private cMaxX = new Int32Array(MAXC);
  private cMinY = new Int32Array(MAXC);
  private cMaxY = new Int32Array(MAXC);

  /** Diagnostics for the UI overlay: bounding boxes of accepted candidates. */
  readonly candidateBoxes: number[] = [];
  /** Region of interest actually segmented this frame: [x0, y0, x1, y1]. */
  readonly roi = [0, 0, 0, 0];
  /** True when the whole array was segmented (acquisition mode). */
  fullFrame = true;

  constructor(
    private readonly width: number,
    private readonly height: number,
  ) {
    const n = width * height;
    this.labels = new Int32Array(n);
    this.stack = new Int32Array(n);
  }

  /** Background mean/σ with one σ-clipping iteration. */
  private background(px: Uint8ClampedArray): { mean: number; std: number } {
    const n = px.length;
    const stride = DETECTOR.bgStride;
    let s = 0,
      s2 = 0,
      c = 0;
    for (let i = 0; i < n; i += stride) {
      const v = px[i];
      s += v;
      s2 += v * v;
      c++;
    }
    let mean = s / c;
    let varr = Math.max(1e-6, s2 / c - mean * mean);
    let std = Math.sqrt(varr);

    // Reject bright outliers (the beacon, stars, glint) and re-estimate.
    const hi = mean + DETECTOR.clipSigma * std;
    s = 0;
    s2 = 0;
    c = 0;
    for (let i = 0; i < n; i += stride) {
      const v = px[i];
      if (v <= hi) {
        s += v;
        s2 += v * v;
        c++;
      }
    }
    if (c > 64) {
      mean = s / c;
      varr = Math.max(1e-6, s2 / c - mean * mean);
      std = Math.sqrt(varr);
    }
    return { mean, std: Math.max(0.6, std) };
  }

  /**
   * @param px    the rendered frame
   * @param gate  predicted search region, or null while scanning
   */
  detect(px: Uint8ClampedArray, gate: Gate | null): Detection | null {
    const t0 =
      typeof performance !== 'undefined' ? performance.now() : Date.now();
    const W = this.width,
      H = this.height,
      n = W * H;

    // ---- 1. background ------------------------------------------------
    const { mean: bgMean, std: bgStd } = this.background(px);
    const thr = bgMean + DETECTOR.kSigma * bgStd;

    // ---- 2b. region of interest ----------------------------------------
    // With a gate available the search window is bounded; without one (cold
    // acquisition) the whole array must be segmented.
    let x0 = 0,
      y0 = 0,
      x1 = W - 1,
      y1 = H - 1;
    this.fullFrame = true;
    if (gate) {
      const pad = gate.r + DETECTOR.roiMargin;
      x0 = Math.max(0, Math.floor(gate.u - pad));
      x1 = Math.min(W - 1, Math.ceil(gate.u + pad));
      y0 = Math.max(0, Math.floor(gate.v - pad));
      y1 = Math.min(H - 1, Math.ceil(gate.v + pad));
      this.fullFrame = false;
      if (x1 <= x0 || y1 <= y0) {
        x0 = 0;
        y0 = 0;
        x1 = W - 1;
        y1 = H - 1;
        this.fullFrame = true;
      }
    }
    this.roi[0] = x0;
    this.roi[1] = y0;
    this.roi[2] = x1;
    this.roi[3] = y1;

    // ---- 3. threshold + connected components ---------------------------
    // Clear only the region about to be labelled.
    const labels = this.labels,
      stack = this.stack;
    if (this.fullFrame) {
      labels.fill(0);
    } else {
      for (let y = y0; y <= y1; y++) labels.fill(0, y * W + x0, y * W + x1 + 1);
    }
    let nComp = 0;

    for (let yy = y0; yy <= y1; yy++) {
      for (let xx = x0; xx <= x1; xx++) {
      const i = yy * W + xx;
      if (px[i] <= thr || labels[i] !== 0) continue;
      if (nComp >= MAXC) break;

      const id = nComp + 1;
      let sp = 0;
      stack[sp++] = i;
      labels[i] = id;

      let area = 0,
        peak = 0,
        sumI = 0,
        sumIx = 0,
        sumIy = 0,
        sumIxx = 0,
        sumIyy = 0;
      let minX = W,
        maxX = -1,
        minY = H,
        maxY = -1;

      while (sp > 0) {
        const p = stack[--sp];
        const y = (p / W) | 0;
        const x = p - y * W;
        const v = px[p];
        const w = v - bgMean; // background-subtracted weight

        area++;
        if (v > peak) peak = v;
        sumI += w;
        sumIx += w * x;
        sumIy += w * y;
        sumIxx += w * x * x;
        sumIyy += w * y * y;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;

        // 8-connected neighbours, iterative — no recursion.
        // Growth is confined to the ROI so labelling can never escape the
        // cleared region.
        for (let dy = -1; dy <= 1; dy++) {
          const ny = y + dy;
          if (ny < y0 || ny > y1) continue;
          const rowN = ny * W;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = x + dx;
            if (nx < x0 || nx > x1) continue;
            const q = rowN + nx;
            if (labels[q] === 0 && px[q] > thr) {
              labels[q] = id;
              stack[sp++] = q;
            }
          }
        }
      }

      const k = nComp;
      this.cArea[k] = area;
      this.cPeak[k] = peak;
      this.cSumI[k] = sumI;
      this.cSumIx[k] = sumIx;
      this.cSumIy[k] = sumIy;
      this.cSumIxx[k] = sumIxx;
      this.cSumIyy[k] = sumIyy;
      this.cMinX[k] = minX;
      this.cMaxX[k] = maxX;
      this.cMinY[k] = minY;
      this.cMaxY[k] = maxY;
      nComp++;
      }
    }

    // ---- 4/5. reject and score ----------------------------------------
    this.candidateBoxes.length = 0;
    let best = -1,
      bestScore = -Infinity,
      bestU = 0,
      bestV = 0,
      bestSigma = 0,
      bestInGate = false;
    let accepted = 0;

    for (let k = 0; k < nComp; k++) {
      const area = this.cArea[k];
      if (area < DETECTOR.minAreaPx || area > DETECTOR.maxAreaPx) continue;

      const bw = this.cMaxX[k] - this.cMinX[k] + 1;
      const bh = this.cMaxY[k] - this.cMinY[k] + 1;
      const aspect = bw / bh;
      if (aspect < DETECTOR.minAspect || aspect > DETECTOR.maxAspect) continue;

      const sumI = this.cSumI[k];
      if (sumI <= 1e-6) continue;

      const u = this.cSumIx[k] / sumI;
      const v = this.cSumIy[k] / sumI;
      if (!Number.isFinite(u) || !Number.isFinite(v)) continue;

      // PSF consistency. The second central moment of a point source imaged
      // through this optic is bounded; an extended source such as a solar
      // glint off a structure is far broader and is rejected here rather than
      // being left for the tracking gate to argue with.
      const varX = Math.max(0, this.cSumIxx[k] / sumI - u * u);
      const varY = Math.max(0, this.cSumIyy[k] / sumI - v * v);
      const blobSigma = Math.sqrt((varX + varY) / 2);
      if (
        blobSigma < DETECTOR.minBlobSigma ||
        blobSigma > DETECTOR.maxBlobSigma
      )
        continue;

      accepted++;
      this.candidateBoxes.push(this.cMinX[k], this.cMinY[k], bw, bh);

      const snr = (this.cPeak[k] - bgMean) / bgStd;
      let score =
        DETECTOR.wPeak * Math.min(snr / 30, 1.5) +
        DETECTOR.wArea * Math.min(area / 60, 1);

      let inGate = false;
      if (gate) {
        const d = Math.hypot(u - gate.u, v - gate.v);
        if (d <= gate.r) {
          inGate = true;
          score += DETECTOR.wGate * (1 - d / gate.r);
        } else {
          // Outside the gate is not fatal — the gate can drift after a long
          // coast — but it is strongly disfavoured.
          score -= DETECTOR.wGate * Math.min(1.4, (d - gate.r) / gate.r);
        }
      }

      if (score > bestScore) {
        bestScore = score;
        best = k;
        bestU = u;
        bestV = v;
        bestSigma = blobSigma;
        bestInGate = inGate;
      }
    }

    const t1 =
      typeof performance !== 'undefined' ? performance.now() : Date.now();

    if (best < 0) return null;

    const peak = this.cPeak[best];
    const snrLin = Math.max(1e-3, (peak - bgMean) / bgStd);
    return {
      u: bestU,
      v: bestV,
      peak,
      bgMean,
      bgStd,
      snrDb: 20 * Math.log10(snrLin),
      areaPx: this.cArea[best],
      nCandidates: accepted,
      latencyMs: t1 - t0,
      inGate: bestInGate,
      blobSigmaPx: bestSigma,
    };
  }
}
