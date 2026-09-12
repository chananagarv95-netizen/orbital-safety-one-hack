/**
 * Closed-loop tracking engine.
 *
 * One call to step(dt) performs the complete cycle:
 *
 *   truth advance -> base/atmospheric disturbance -> pinhole projection
 *     -> synthetic pixels -> [TRUTH BOUNDARY] -> pixel detection -> centroid
 *     -> inverse projection -> Kalman update -> tracking error -> PID
 *     -> gimbal integration -> (next frame's pixels)
 *
 * Everything below the truth boundary sees only the rendered frame and the
 * gimbal encoder. The detector is constructed here but is never handed the
 * target object.
 */

import {
  DisturbanceSettings,
  FSOCFrame,
  Gate,
  TrackState,
  TrajectoryId,
} from './types';
import { IFOV_DEG, SCAN, SENSOR, SIM, TRACK } from './config';
import { clamp, wrap180 } from './mathx';
import { Target } from './target';
import { VirtualCamera, makeProjection } from './camera';
import { ImageSynth } from './imageSynth';
import { BeaconDetector } from './detector';
import { BeaconEstimator } from './estimator';
import { GimbalController, SpiralSearch } from './controller';
import { TrackStateMachine } from './stateMachine';
import { MetricsCollector } from './metrics';
import { DisturbanceModel } from './disturbances';

export interface TelemetrySample {
  t: number;
  azErr: number; // mdeg
  elErr: number; // mdeg
  totalErr: number; // mdeg
  snrDb: number;
  quality: number;
  state: TrackState;
  coasting: boolean;
  detected: boolean;
}

interface ScriptEvent {
  t: number;
  label: string;
  run: (e: TrackingEngine) => void;
}

const K = 1000; // deg -> mdeg

export class TrackingEngine {
  readonly camera = new VirtualCamera(0, 0);
  readonly synth = new ImageSynth();
  readonly detector = new BeaconDetector(SENSOR.width, SENSOR.height);
  readonly estimator = new BeaconEstimator();
  readonly controller = new GimbalController();
  readonly sm = new TrackStateMachine();
  readonly metrics = new MetricsCollector();
  readonly search = new SpiralSearch();

  /** Truth source. Deliberately private — nothing downstream may read it. */
  private target = new Target(0, 0);
  private disturbance = new DisturbanceModel();

  running = false;
  /** Ablation switch: when false the gimbal receives no rate command. */
  controlEnabled = true;
  t = 0;
  seq = 0;
  trajectory: TrajectoryId = 'linear-pass';

  readonly telemetry: TelemetrySample[] = [];
  private decim = 0;

  /** Last computed frame, for consumers that poll. */
  frame: FSOCFrame | null = null;

  private proj = makeProjection();
  private projEst = makeProjection();
  private prevBeaconU = NaN;
  private prevBeaconV = NaN;
  private renderFps = 0;

  private script: ScriptEvent[] = [];
  private scriptIdx = 0;
  scriptRunning = false;
  scriptLabel = '';

  constructor() {
    this.reset('linear-pass');
  }

  // ---------------------------------------------------------------- controls

  get settings(): DisturbanceSettings {
    return this.disturbance.settings;
  }

  setDisturbance(patch: Partial<DisturbanceSettings>) {
    Object.assign(this.disturbance.settings, patch);
  }

  setFeedForward(on: boolean) {
    this.controller.feedForward = on;
  }

  triggerGust() {
    this.disturbance.triggerGust(1.4);
  }

  start() {
    this.running = true;
  }
  pause() {
    this.running = false;
  }
  toggle() {
    this.running = !this.running;
  }

  reset(trajectory: TrajectoryId = this.trajectory, seed = 20260902) {
    this.trajectory = trajectory;
    this.t = 0;
    this.seq = 0;
    this.camera.reset(0, 0);
    this.target.reset(trajectory, 0, 0, seed);
    this.estimator.reset();
    this.controller.reset();
    this.sm.reset();
    this.metrics.reset();
    this.disturbance.reset();
    this.search.reset(0, 0);
    this.telemetry.length = 0;
    this.decim = 0;
    this.prevBeaconU = NaN;
    this.prevBeaconV = NaN;
    this.frame = null;
    this.scriptRunning = false;
    this.scriptIdx = 0;
    this.scriptLabel = '';
    this.disturbance.settings.occlusion = false;
    this.disturbance.settings.glint = false;
  }

  setTrajectory(tr: TrajectoryId) {
    const keep = { ...this.disturbance.settings };
    this.reset(tr);
    Object.assign(this.disturbance.settings, keep);
  }

  reportFps(fps: number) {
    this.renderFps = fps;
  }

  // ------------------------------------------------------------ demo script

  /**
   * Scripted acquisition -> disturbance -> dropout -> recovery sequence.
   * Gives a repeatable demonstration that does not depend on an operator
   * hitting buttons at the right moment.
   */
  startScriptedDemo() {
    this.reset(this.trajectory);
    this.script = [
      { t: 0.0, label: 'Search: beacon outside field of view', run: (e) => e.setDisturbance({ vibration: 0, turbulence: 0.08, gust: 0, sensorNoise: 0 }) },
      { t: 9.0, label: 'Nominal closed-loop tracking', run: () => {} },
      { t: 15.0, label: 'Platform vibration injected', run: (e) => e.setDisturbance({ vibration: 0.55 }) },
      { t: 21.0, label: 'Atmospheric turbulence increased', run: (e) => e.setDisturbance({ turbulence: 0.65, sensorNoise: 0.35 }) },
      { t: 26.0, label: 'Wind gust', run: (e) => { e.setDisturbance({ gust: 0.7 }); e.triggerGust(); } },
      { t: 31.0, label: 'Beacon occluded — Kalman coast', run: (e) => e.setDisturbance({ occlusion: true }) },
      { t: 33.4, label: 'Beacon restored — reacquisition', run: (e) => e.setDisturbance({ occlusion: false }) },
      { t: 39.0, label: 'Solar glint distractor in field', run: (e) => e.setDisturbance({ glint: true }) },
      { t: 45.0, label: 'Disturbances cleared — steady state', run: (e) => e.setDisturbance({ glint: false, vibration: 0.15, turbulence: 0.2, gust: 0, sensorNoise: 0.1 }) },
      { t: 54.0, label: 'Sequence complete', run: (e) => { e.scriptRunning = false; } },
    ];
    this.scriptIdx = 0;
    this.scriptRunning = true;
    this.scriptLabel = this.script[0].label;
    this.running = true;
  }

  stopScript() {
    this.scriptRunning = false;
    this.scriptLabel = '';
  }

  private pumpScript() {
    if (!this.scriptRunning) return;
    while (this.scriptIdx < this.script.length && this.t >= this.script[this.scriptIdx].t) {
      const ev = this.script[this.scriptIdx++];
      ev.run(this);
      this.scriptLabel = ev.label;
    }
  }

  // ------------------------------------------------------------------- step

  step(dt: number): FSOCFrame {
    if (this.running) {
      this.t += dt;
      this.pumpScript();
    }
    this.seq++;

    // --- 1. disturbances (base motion enters the gimbal, AoA the beacon) ---
    const d = this.running
      ? this.disturbance.step(dt)
      : this.disturbance.out;
    this.camera.distAz = d.baseAz;
    this.camera.distEl = d.baseEl;

    // --- 2. truth advance --------------------------------------------------
    const truth = this.running ? this.target.step(dt) : this.target.state();
    const appAz = wrap180(truth.az + d.aoaAz);
    const appEl = truth.el + d.aoaEl;

    // --- 3. projection + motion smear -------------------------------------
    this.camera.project(appAz, appEl, this.proj);
    let smearU = 0,
      smearV = 0;
    if (Number.isFinite(this.prevBeaconU) && Number.isFinite(this.proj.u)) {
      // Fraction of the frame period the shutter is open.
      smearU = (this.proj.u - this.prevBeaconU) * 0.6;
      smearV = (this.proj.v - this.prevBeaconV) * 0.6;
      const m = Math.hypot(smearU, smearV);
      if (m > 24) {
        smearU *= 24 / m;
        smearV *= 24 / m;
      }
    }
    this.prevBeaconU = this.proj.u;
    this.prevBeaconV = this.proj.v;

    // --- 4. synthetic image -----------------------------------------------
    const s = this.disturbance.settings;
    const gray = this.synth.render(this.camera, {
      az: appAz,
      el: appEl,
      rangeKm: truth.rangeKm,
      turbulence: s.turbulence,
      scintillation: d.scintillation,
      occluded: s.occlusion,
      glint: s.glint,
      smearU,
      smearV,
      sensorNoise: s.sensorNoise,
    });

    // --- 5. Kalman predict, then build the search gate ---------------------
    if (this.running) this.estimator.predict(dt);

    let gate: Gate | null = null;
    if (this.estimator.initialized && this.sm.state !== 'SCANNING') {
      this.camera.project(this.estimator.az.angle, this.estimator.el.angle, this.projEst);
      if (this.projEst.inFront) {
        const sigmaPx =
          Math.max(this.estimator.az.sigma, this.estimator.el.sigma) / IFOV_DEG;
        gate = {
          u: this.projEst.u,
          v: this.projEst.v,
          r: clamp(sigmaPx * TRACK.gateSigmaK + 10, TRACK.gateMin, TRACK.gateMax),
        };
      }
    }

    // ================= TRUTH BOUNDARY ====================================
    // Below this line nothing has access to `truth`, `appAz/appEl`, or the
    // projection of the beacon. The detector receives pixels and a gate that
    // was itself produced from the filter's own past measurements.
    // =====================================================================
    const detection = this.detector.detect(gray, gate);

    let measured: { azErr_mdeg: number; elErr_mdeg: number } | null = null;
    let accepted = false;

    if (detection) {
      const off = this.camera.angularOffsetFromPixel(detection.u, detection.v);
      measured = { azErr_mdeg: off.az * K, elErr_mdeg: off.el * K };
      if (this.running) {
        const abs = this.camera.unproject(detection.u, detection.v);
        if (!this.estimator.initialized) {
          this.estimator.init(abs.az, abs.el);
          accepted = true;
        } else {
          accepted = this.estimator.update(abs.az, abs.el, detection.snrDb, dt);
        }
      } else {
        accepted = this.estimator.initialized;
      }
    } else if (this.running) {
      this.estimator.noUpdate(dt);
    }

    // --- 6. current tracking error ----------------------------------------
    // Measured when a detection exists; otherwise the projected Kalman
    // prediction, so the error signal is continuous across a dropout.
    let errAz = 0,
      errEl = 0,
      totalErr = 999;
    if (detection && measured) {
      errAz = measured.azErr_mdeg / K;
      errEl = measured.elErr_mdeg / K;
      totalErr = Math.hypot(errAz, errEl);
    } else if (this.estimator.initialized) {
      this.camera.project(this.estimator.az.angle, this.estimator.el.angle, this.projEst);
      if (this.projEst.inFront) {
        const off = this.camera.angularOffsetFromPixel(this.projEst.u, this.projEst.v);
        errAz = off.az;
        errEl = off.el;
        totalErr = Math.hypot(errAz, errEl);
      }
    }

    // --- 7. state machine --------------------------------------------------
    const state = this.sm.update(
      this.t,
      this.running,
      !!detection,
      detection?.snrDb ?? -99,
      accepted,
      totalErr,
      this.estimator.coastTime,
      this.estimator.initialized,
    );
    if (state === 'SCANNING' && this.estimator.initialized && this.estimator.coastTime > TRACK.maxCoast) {
      this.estimator.reset();
      this.search.reset(this.camera.az, this.camera.el);
    }

    // --- 8. controller -----------------------------------------------------
    let cmdAz = 0,
      cmdEl = 0;
    if (this.running) {
      if (this.sm.closedLoop && this.estimator.initialized) {
        const eAz = wrap180(this.estimator.az.angle - this.camera.encoderAz);
        const eEl = this.estimator.el.angle - this.camera.encoderEl;
        const integrate = state === 'TRACKING' && !this.estimator.coasting;
        const out = this.controller.compute(
          dt,
          eAz,
          eEl,
          this.estimator.az.rate,
          this.estimator.el.rate,
          this.camera.azRate,
          this.camera.elRate,
          integrate,
        );
        cmdAz = out.azCmd;
        cmdEl = out.elCmd;
      } else if (state === 'SCANNING') {
        // Open-loop spiral: proportional slew toward the pattern point.
        const p = this.search.step(dt, SCAN.omega, SCAN.growth, SCAN.maxRadius);
        cmdAz = clamp(wrap180(p.az - this.camera.az) * 3.2, -SCAN.rateDegPerS, SCAN.rateDegPerS);
        cmdEl = clamp((p.el - this.camera.el) * 3.2, -SCAN.rateDegPerS, SCAN.rateDegPerS);
        this.controller.relax(dt);
      } else {
        this.controller.relax(dt);
      }
      if (!this.controlEnabled) {
        cmdAz = 0;
        cmdEl = 0;
      }
      this.camera.integrate(dt, cmdAz, cmdEl);
    }

    // --- 9. quality --------------------------------------------------------
    let quality = 0;
    if (this.sm.closedLoop) {
      const errScore = clamp(1 - totalErr / TRACK.lockExit, 0, 1);
      const snrScore = detection ? clamp((detection.snrDb - 8) / 24, 0, 1) : 0;
      const contScore = this.estimator.coasting
        ? clamp(1 - this.estimator.coastTime / TRACK.maxCoast, 0, 1)
        : 1;
      quality = 100 * (0.55 * errScore + 0.25 * snrScore + 0.2 * contScore);
    }

    // --- 10. metrics -------------------------------------------------------
    const sat = this.camera.azSaturated || this.camera.elSaturated;
    const m = this.running
      ? this.metrics.sample({
          dt,
          state,
          closedLoop: this.sm.closedLoop,
          errDeg: totalErr === 999 ? 0 : totalErr,
          detected: !!detection,
          snrDb: detection?.snrDb ?? 0,
          latencyMs: detection?.latencyMs ?? 0,
          cmdMag: Math.hypot(cmdAz, cmdEl),
          saturated: sat,
          renderFps: this.renderFps,
        })
      : this.metrics.snapshot();

    // --- 11. alert ---------------------------------------------------------
    let alert: FSOCFrame['alert'] = null;
    if (state === 'DEGRADED') {
      alert = {
        severity: 'HIGH',
        message: `Beacon detection lost — coasting on Kalman prediction (${this.estimator.coastTime.toFixed(2)} s).`,
        action: `Track abandoned at ${TRACK.maxCoast.toFixed(1)} s coast. Holding predicted bearing.`,
      };
    } else if (state === 'SCANNING' && this.metrics.timeToFirstLock !== null) {
      alert = {
        severity: 'CRITICAL',
        message: 'Track lost. Coast limit exceeded — reverting to open-loop spiral search.',
        action: 'Widen search sector or reduce disturbance amplitude.',
      };
    } else if (state === 'TRACKING' && m.rms1s_mdeg > TRACK.lockEnter * K) {
      alert = {
        severity: 'MODERATE',
        message: `Elevated pointing error: 1 s RMS ${m.rms1s_mdeg.toFixed(0)} mdeg exceeds the ${(TRACK.lockEnter * K).toFixed(0)} mdeg lock threshold.`,
        action: 'Disturbance level is stressing the loop bandwidth.',
      };
    }

    // --- 12. frame ---------------------------------------------------------
    const frame: FSOCFrame = {
      t: this.t,
      seq: this.seq,
      dt,
      truth: {
        az_mdeg: truth.az * K,
        el_mdeg: truth.el * K,
        azRate_mdeg: truth.azRate * K,
        elRate_mdeg: truth.elRate * K,
        rangeKm: truth.rangeKm,
        u: this.synth.lastBeaconU,
        v: this.synth.lastBeaconV,
        visible: this.synth.lastBeaconVisible,
      },
      camera: {
        az_mdeg: this.camera.az * K,
        el_mdeg: this.camera.el * K,
        azRate_mdeg: this.camera.azRate * K,
        elRate_mdeg: this.camera.elRate * K,
        fovX_mdeg: SENSOR.fovX * K,
        fovY_mdeg: SENSOR.fovY * K,
        width: SENSOR.width,
        height: SENSOR.height,
        focalPx: this.camera.focal,
      },
      detection,
      measured,
      estimate: {
        azErr_mdeg: errAz * K,
        elErr_mdeg: errEl * K,
        azRate_mdeg: this.estimator.az.rate * K,
        elRate_mdeg: this.estimator.el.rate * K,
        innovation_mdeg:
          Math.hypot(this.estimator.az.innovation, this.estimator.el.innovation) * K,
        nis: Math.max(this.estimator.az.nis, this.estimator.el.nis),
        sigma_mdeg: Math.max(this.estimator.az.sigma, this.estimator.el.sigma) * K,
        coasting: this.estimator.coasting,
        coastFrames: this.estimator.coastFrames,
        valid: this.estimator.initialized,
      },
      control: {
        azCmdRate_mdeg: cmdAz * K,
        elCmdRate_mdeg: cmdEl * K,
        azSat: this.camera.azSaturated,
        elSat: this.camera.elSaturated,
        integratorAz: this.controller.out.iAz,
        integratorEl: this.controller.out.iEl,
      },
      track: {
        state,
        quality,
        inFov: this.proj.inFov,
        totalErr_mdeg: totalErr === 999 ? NaN : totalErr * K,
      },
      metrics: m,
      disturbance: {
        vibration: s.vibration,
        turbulence: s.turbulence,
        gustAz_mdeg: d.gustAz * K,
        gustEl_mdeg: d.gustEl * K,
        occluded: s.occlusion,
        glint: s.glint,
        scintillation: d.scintillation,
        psfSigmaPx: this.synth.lastPsfSigma,
      },
      alert,
    };

    // --- 13. telemetry ring ------------------------------------------------
    if (this.running && ++this.decim >= SIM.telemetryDecimation) {
      this.decim = 0;
      this.telemetry.push({
        t: this.t,
        azErr: errAz * K,
        elErr: errEl * K,
        totalErr: totalErr === 999 ? NaN : totalErr * K,
        snrDb: detection?.snrDb ?? NaN,
        quality,
        state,
        coasting: this.estimator.coasting,
        detected: !!detection,
      });
      if (this.telemetry.length > SIM.telemetryLength) this.telemetry.shift();
    }

    this.frame = frame;
    return frame;
  }

  /**
   * Truth-vs-detection residual, in pixels. Used ONLY for validation and for
   * the "detector accuracy" readout — it is computed after the fact and never
   * feeds the loop.
   */
  detectionResidualPx(): number | null {
    const f = this.frame;
    if (!f || !f.detection || !f.truth.visible) return null;
    return Math.hypot(f.detection.u - f.truth.u, f.detection.v - f.truth.v);
  }
}
