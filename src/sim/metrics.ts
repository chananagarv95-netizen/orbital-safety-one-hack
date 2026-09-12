/**
 * Performance accounting.
 *
 * Every number reported on the Mission Control panel and the methodology page
 * is produced here, from the running loop. Nothing is hard-coded.
 *
 * Error statistics are accumulated only while the loop is closed (ACQUIRING /
 * TRACKING / DEGRADED), because RMS pointing error is undefined while the
 * system is still searching and has no track to be wrong about.
 */

import { Ring } from './mathx';
import { TrackState, TrackingMetrics } from './types';

const HZ = 60;

export class MetricsCollector {
  private err1s = new Ring(HZ);
  private err10s = new Ring(HZ * 10);
  private snr = new Ring(HZ * 4);
  private lat = new Ring(HZ * 4);
  private effort = new Ring(HZ * 4);
  private fpsRing = new Ring(45);

  private sumSq = 0;
  private nErr = 0;
  private peak = 0;

  private frames = 0;
  private lockedFrames = 0;
  private closedFrames = 0;
  private detFrames = 0;
  private satFrames = 0;

  elapsed = 0;
  timeToFirstLock: number | null = null;
  lastReacqTime: number | null = null;

  /** Set when a track is lost, cleared when lock is regained. */
  private lossAt: number | null = null;

  readonly out: TrackingMetrics = {
    rms1s_mdeg: 0,
    rms10s_mdeg: 0,
    rmsAll_mdeg: 0,
    peakErr_mdeg: 0,
    lockPercent: 0,
    timeToFirstLock: null,
    lastReacqTime: null,
    detectionRate: 0,
    meanSnrDb: 0,
    meanDetectLatencyMs: 0,
    saturationPercent: 0,
    controlEffort: 0,
    fps: 0,
    framesTotal: 0,
    elapsed: 0,
  };

  reset() {
    this.err1s.clear();
    this.err10s.clear();
    this.snr.clear();
    this.lat.clear();
    this.effort.clear();
    this.fpsRing.clear();
    this.sumSq = 0;
    this.nErr = 0;
    this.peak = 0;
    this.frames = 0;
    this.lockedFrames = 0;
    this.closedFrames = 0;
    this.detFrames = 0;
    this.satFrames = 0;
    this.elapsed = 0;
    this.timeToFirstLock = null;
    this.lastReacqTime = null;
    this.lossAt = null;
  }

  sample(args: {
    dt: number;
    state: TrackState;
    closedLoop: boolean;
    errDeg: number;
    detected: boolean;
    snrDb: number;
    latencyMs: number;
    cmdMag: number;
    saturated: boolean;
    renderFps: number;
  }) {
    this.frames++;
    this.elapsed += args.dt;

    if (args.detected) {
      this.detFrames++;
      this.snr.push(args.snrDb);
      this.lat.push(args.latencyMs);
    }
    this.effort.push(args.cmdMag);
    if (args.saturated) this.satFrames++;
    if (args.renderFps > 0) this.fpsRing.push(args.renderFps);

    if (args.closedLoop) {
      this.closedFrames++;
      const e = args.errDeg;
      this.err1s.push(e);
      this.err10s.push(e);
      this.sumSq += e * e;
      this.nErr++;
      if (e > this.peak) this.peak = e;
    }

    if (args.state === 'TRACKING') {
      this.lockedFrames++;
      if (this.timeToFirstLock === null) this.timeToFirstLock = this.elapsed;
      if (this.lossAt !== null) {
        this.lastReacqTime = this.elapsed - this.lossAt;
        this.lossAt = null;
      }
    } else if (args.state === 'DEGRADED' || args.state === 'SCANNING') {
      // Start the reacquisition stopwatch on the first frame after a loss,
      // but only if we had achieved lock at least once.
      if (this.timeToFirstLock !== null && this.lossAt === null) {
        this.lossAt = this.elapsed;
      }
    }

    return this.snapshot();
  }

  snapshot(): TrackingMetrics {
    const o = this.out;
    const K = 1000; // deg -> mdeg
    o.rms1s_mdeg = this.err1s.rms() * K;
    o.rms10s_mdeg = this.err10s.rms() * K;
    o.rmsAll_mdeg = (this.nErr ? Math.sqrt(this.sumSq / this.nErr) : 0) * K;
    o.peakErr_mdeg = this.peak * K;
    o.lockPercent = this.frames ? (100 * this.lockedFrames) / this.frames : 0;
    o.timeToFirstLock = this.timeToFirstLock;
    o.lastReacqTime = this.lastReacqTime;
    o.detectionRate = this.frames ? (100 * this.detFrames) / this.frames : 0;
    o.meanSnrDb = this.snr.mean();
    o.meanDetectLatencyMs = this.lat.mean();
    o.saturationPercent = this.frames ? (100 * this.satFrames) / this.frames : 0;
    o.controlEffort = this.effort.mean();
    o.fps = this.fpsRing.mean();
    o.framesTotal = this.frames;
    o.elapsed = this.elapsed;
    return o;
  }
}
