/**
 * Simulation configuration.
 *
 * Every value below is a *simulation parameter*. They are chosen to be
 * self-consistent and representative of a narrow-FOV coarse-acquisition
 * camera, not measured from any physical FSOC terminal.
 */

export const SENSOR = {
  /** Detector array size in pixels. Render resolution == detector resolution. */
  width: 384,
  height: 288,
  /** Full-angle field of view. */
  fovX: 6.0, // deg
  fovY: 4.5, // deg
  /** Frame integration/read parameters. */
  baseLevel: 16, // DN
  readNoiseSigma: 3.2, // DN
  wellDepth: 255, // 8-bit DN
} as const;

/** Pinhole focal length in pixels, derived from FOV. f = (W/2) / tan(FOVx/2). */
export const FOCAL_PX =
  SENSOR.width / 2 / Math.tan((SENSOR.fovX / 2) * (Math.PI / 180));

/** Instantaneous field of view of one pixel, at boresight. */
export const IFOV_DEG = (Math.atan(1 / FOCAL_PX) * 180) / Math.PI;

export const GIMBAL = {
  maxRate: 22, // deg/s
  maxAccel: 110, // deg/s^2
  /** First-order actuator lag: rate_dot = (cmd - rate)/tau. */
  tau: 0.055, // s
  /** Encoder quantisation applied to the reported boresight angle. */
  encoderLsb: 0.0015, // deg
} as const;

export const BEACON = {
  /**
   * Peak DN above background at the reference range, AT THE BASE PSF WIDTH.
   * The renderer conserves flux, so a PSF broadened by turbulence has a
   * proportionally lower peak — which is what makes turbulence degrade SNR
   * rather than merely blur the spot.
   */
  refAmplitude: 210,
  refRangeKm: 12,
  /** Diffraction/defocus limited spot size before turbulence. */
  basePsfSigma: 1.35, // px
  /** Additional PSF spread at full turbulence. */
  turbPsfSigma: 1.6, // px
} as const;

/**
 * Background field.
 *
 * A coarse-acquisition camera looks through a narrowband optical filter
 * centred on the beacon wavelength, which suppresses broadband sources by
 * orders of magnitude. That is modelled here simply by giving the background
 * field peak amplitudes well below the beacon's: stars remain visible and
 * remain genuine detection candidates, but they cannot out-compete the beacon
 * on SNR. Rejecting them is still the detector's job, not the renderer's.
 */
export const STARS = {
  count: 340,
  /** Angular half-extent of the generated background field around origin. */
  spreadAz: 26, // deg
  spreadEl: 16, // deg
  minAmp: 7,
  maxAmp: 24,
  sigma: 1.15, // px
} as const;

/** Solar glint / specular return: an extended, out-of-family bright source. */
export const GLINT = {
  amplitude: 150,
  sigma: 7.6, // px — deliberately inconsistent with the optical PSF
} as const;

export const DETECTOR = {
  /** Threshold = bgMean + k * bgStd. */
  kSigma: 5.0,
  /** Sigma-clipping pass for the background estimate. */
  clipSigma: 3.0,
  /** Background is sampled on a stride to keep the estimate cheap. */
  bgStride: 3,
  minAreaPx: 3,
  maxAreaPx: 900,
  /**
   * PSF-consistency test. The blob's intensity-weighted RMS radius must be
   * consistent with the optical point-spread function. This is what rejects an
   * extended source such as a solar glint, which is far too broad to be a
   * point beacon imaged through this optic.
   */
  minBlobSigma: 0.5,
  maxBlobSigma: 4.6,
  /** bbox aspect limits — generous, motion blur legitimately elongates the spot. */
  minAspect: 0.16,
  maxAspect: 6.2,
  /** Candidate scoring weights. */
  wPeak: 1.0,
  wArea: 0.35,
  wGate: 2.6,
  maxCandidates: 64,
  /** Extra pixels beyond the gate radius included in the search window. */
  roiMargin: 26,
} as const;

export const KALMAN = {
  /** Process noise (angular acceleration PSD), deg^2/s^3. */
  q: 2.4,
  /** Measurement noise floor, deg^2, scaled up as SNR falls. */
  rBase: 4.0e-6,
  rSnrRef: 26, // dB — R doubles roughly every 6 dB below this
  /** Initial covariance on acquisition. */
  p0Angle: 0.25,
  p0Rate: 9.0,
  /** Innovation gate: reject updates beyond this many sigma. */
  nisReject: 25,
} as const;

export const CONTROL = {
  kp: 4.6,
  ki: 0.55,
  kd: 0.42,
  /** Feed-forward from the estimated target angular rate. */
  kff: 0.96,
  integratorClamp: 1.6, // deg*s
} as const;

export const TRACK = {
  /** Hysteresis thresholds on total angular error. */
  lockEnter: 0.11, // deg
  lockExit: 0.30, // deg
  /** Consecutive-frame dwell counts, at nominal 60 Hz. */
  acquireDwell: 3,
  lockDwell: 8,
  unlockDwell: 12,
  reacquireDwell: 2,
  /** Maximum coast time before the track is abandoned. */
  maxCoast: 2.6, // s
  /**
   * Acquisition requires high confidence because no gate is available while
   * scanning; maintenance is far more permissive because the gate and the
   * innovation test are already constraining the association.
   */
  minAcquireSnrDb: 20,
  minTrackSnrDb: 9,
  /** Gate radius bounds, px. */
  gateMin: 14,
  gateMax: 70,
  gateSigmaK: 3.2,
} as const;

export const SCAN = {
  /**
   * Expanding-spiral search. The sweep must cover the initial uncertainty
   * volume faster than the beacon can traverse it, or a cold acquisition
   * never happens — see the acquisition-time measurements on /research.
   */
  rateDegPerS: 15,
  growth: 2.6, // deg per revolution
  maxRadius: 7.5, // deg
  omega: 2.4, // rad/s
} as const;

export const SIM = {
  /** Fixed physics step. The rAF loop accumulates real time into these. */
  fixedDt: 1 / 60,
  maxStepsPerFrame: 4,
  /** Telemetry ring length for charts. */
  telemetryLength: 420,
  /** Push one telemetry sample every N physics steps. */
  telemetryDecimation: 3,
} as const;
