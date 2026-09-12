/**
 * FSOC virtual tracking — shared types.
 *
 * UNITS
 *  - Internal simulation angles: degrees (deg), rates deg/s.
 *  - Wire/telemetry angles: millidegrees (`_mdeg`), rates mdeg/s.
 *  - Microradians are a *display* conversion only (1 deg = 17453.293 urad).
 *  - All angular quantities are SIMULATION UNITS. They are not calibrated
 *    against any physical FSOC terminal.
 */

export type TrackState =
  | 'IDLE'
  | 'SCANNING'
  | 'ACQUIRING'
  | 'TRACKING'
  | 'DEGRADED';

export type TrajectoryId =
  | 'linear-pass'
  | 'orbital-arc'
  | 'serpentine'
  | 'evasive';

export interface TruthState {
  /** Absolute target bearing in the world frame. */
  az: number;
  el: number;
  azRate: number;
  elRate: number;
  rangeKm: number;
}

export interface CameraState {
  /** Gimbal boresight commanded/actual pointing (includes base disturbance). */
  az: number;
  el: number;
  azRate: number;
  elRate: number;
}

/** Pixel-space detection. Produced from image pixels only. */
export interface Detection {
  u: number;
  v: number;
  peak: number;
  bgMean: number;
  bgStd: number;
  snrDb: number;
  areaPx: number;
  /** Intensity-weighted RMS radius — the PSF-consistency statistic. */
  blobSigmaPx: number;
  nCandidates: number;
  latencyMs: number;
  /** True when the winning candidate lay inside the predicted gate. */
  inGate: boolean;
}

export interface Gate {
  u: number;
  v: number;
  r: number;
}

export interface AxisEstimate {
  angle: number;
  rate: number;
  sigma: number;
  innovation: number;
  nis: number;
}

export interface DisturbanceSettings {
  vibration: number;
  turbulence: number;
  gust: number;
  glint: boolean;
  occlusion: boolean;
  /** Extra sensor gain noise (0..1) — raises read noise, lowers SNR. */
  sensorNoise: number;
}

export interface FSOCFrame {
  t: number;
  seq: number;
  dt: number;

  /**
   * GROUND TRUTH. Consumed by the world-view overlay and the scoring code only.
   * Never reaches the detector — see the boundary note in detector.ts.
   */
  truth: {
    az_mdeg: number;
    el_mdeg: number;
    azRate_mdeg: number;
    elRate_mdeg: number;
    rangeKm: number;
    /** Truth projected to pixels — overlay/scoring only. */
    u: number;
    v: number;
    visible: boolean;
  };

  camera: {
    az_mdeg: number;
    el_mdeg: number;
    azRate_mdeg: number;
    elRate_mdeg: number;
    fovX_mdeg: number;
    fovY_mdeg: number;
    width: number;
    height: number;
    focalPx: number;
  };

  detection: Detection | null;

  /** Angular offset recovered by inverse projection of the detected centroid. */
  measured: { azErr_mdeg: number; elErr_mdeg: number } | null;

  estimate: {
    azErr_mdeg: number;
    elErr_mdeg: number;
    azRate_mdeg: number;
    elRate_mdeg: number;
    innovation_mdeg: number;
    nis: number;
    sigma_mdeg: number;
    coasting: boolean;
    coastFrames: number;
    valid: boolean;
  };

  control: {
    azCmdRate_mdeg: number;
    elCmdRate_mdeg: number;
    azSat: boolean;
    elSat: boolean;
    integratorAz: number;
    integratorEl: number;
  };

  track: {
    state: TrackState;
    quality: number;
    inFov: boolean;
    totalErr_mdeg: number;
  };

  metrics: TrackingMetrics;

  disturbance: {
    vibration: number;
    turbulence: number;
    gustAz_mdeg: number;
    gustEl_mdeg: number;
    occluded: boolean;
    glint: boolean;
    /** Relative scintillation index of the received beacon amplitude. */
    scintillation: number;
    psfSigmaPx: number;
  };

  alert: {
    severity: 'INFO' | 'MODERATE' | 'HIGH' | 'CRITICAL';
    message: string;
    action: string;
  } | null;
}

export interface TrackingMetrics {
  rms1s_mdeg: number;
  rms10s_mdeg: number;
  rmsAll_mdeg: number;
  peakErr_mdeg: number;
  lockPercent: number;
  timeToFirstLock: number | null;
  lastReacqTime: number | null;
  detectionRate: number;
  meanSnrDb: number;
  meanDetectLatencyMs: number;
  saturationPercent: number;
  controlEffort: number;
  fps: number;
  framesTotal: number;
  elapsed: number;
}
