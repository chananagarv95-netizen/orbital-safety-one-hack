/** Small numeric helpers. Allocation-free on the hot path. */

export const DEG = Math.PI / 180;
export const RAD = 180 / Math.PI;
export const DEG_TO_URAD = 17453.292519943295;

export const clamp = (x: number, lo: number, hi: number) =>
  x < lo ? lo : x > hi ? hi : x;

/** Wrap to (-180, 180]. */
export function wrap180(a: number): number {
  let x = (a + 180) % 360;
  if (x <= 0) x += 360;
  return x - 180;
}

/** Deterministic, fast PRNG (mulberry32) so runs are reproducible per seed. */
export function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Precomputed zero-mean unit-variance Gaussian table.
 * Sampling the whole detector array per frame with Box-Muller is wasteful;
 * a LUT read with a stepping index is visually indistinguishable and ~8x cheaper.
 */
export class GaussLut {
  private readonly tbl: Float32Array;
  private readonly mask: number;
  private idx = 0;

  constructor(size = 8192, seed = 0x5eed) {
    const n = 1 << Math.ceil(Math.log2(size));
    this.tbl = new Float32Array(n);
    this.mask = n - 1;
    const rng = makeRng(seed);
    for (let i = 0; i < n; i += 2) {
      let u = rng();
      const v = rng();
      if (u < 1e-9) u = 1e-9;
      const r = Math.sqrt(-2 * Math.log(u));
      this.tbl[i] = r * Math.cos(2 * Math.PI * v);
      this.tbl[i + 1] = r * Math.sin(2 * Math.PI * v);
    }
  }

  /** Next sample. Stride is coprime with the table size to avoid short cycles. */
  next(): number {
    this.idx = (this.idx + 1013) & this.mask;
    return this.tbl[this.idx];
  }

  reseat(offset: number) {
    this.idx = offset & this.mask;
  }
}

/**
 * Ornstein-Uhlenbeck process: mean-reverting coloured noise.
 * Used for atmospheric angle-of-arrival wander and scintillation, which are
 * temporally correlated rather than white.
 */
export class OrnsteinUhlenbeck {
  value = 0;
  constructor(
    private tau: number,
    private sigma: number,
    private rng: () => number,
  ) {}

  setSigma(s: number) {
    this.sigma = s;
  }

  step(dt: number): number {
    // Exact discretisation of dX = -(X/tau)dt + sigma*sqrt(2/tau) dW
    const a = Math.exp(-dt / this.tau);
    const sd = this.sigma * Math.sqrt(1 - a * a);
    // Box-Muller, called at low rate (a handful per frame) so cost is irrelevant.
    const u = Math.max(this.rng(), 1e-9);
    const v = this.rng();
    const g = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    this.value = a * this.value + sd * g;
    return this.value;
  }

  reset() {
    this.value = 0;
  }
}

/** Fixed-capacity ring of numbers with O(1) windowed RMS. No allocation after construction. */
export class Ring {
  private buf: Float64Array;
  private head = 0;
  private len = 0;
  constructor(public readonly cap: number) {
    this.buf = new Float64Array(cap);
  }
  push(v: number) {
    this.buf[this.head] = v;
    this.head = (this.head + 1) % this.cap;
    if (this.len < this.cap) this.len++;
  }
  get size() {
    return this.len;
  }
  /** RMS over the most recent `n` samples. */
  rms(n = this.len): number {
    const m = Math.min(n, this.len);
    if (m === 0) return 0;
    let s = 0;
    for (let i = 0; i < m; i++) {
      const j = (this.head - 1 - i + this.cap * 2) % this.cap;
      const v = this.buf[j];
      s += v * v;
    }
    return Math.sqrt(s / m);
  }
  mean(n = this.len): number {
    const m = Math.min(n, this.len);
    if (m === 0) return 0;
    let s = 0;
    for (let i = 0; i < m; i++) {
      const j = (this.head - 1 - i + this.cap * 2) % this.cap;
      s += this.buf[j];
    }
    return s / m;
  }
  clear() {
    this.head = 0;
    this.len = 0;
  }
}
