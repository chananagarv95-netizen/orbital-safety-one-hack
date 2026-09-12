import { DETECTOR, KALMAN, TRACK } from "@/sim/config";
import type { DisturbanceSettings, FSOCFrame } from "@/sim/types";

export type AutonomyPhase =
  | "IDLE"
  | "SEARCHING"
  | "ACQUIRING"
  | "HEALTHY"
  | "DEGRADED"
  | "COASTING"
  | "REACQUIRING"
  | "RECOVERED";

export type DriverTone = "good" | "warn" | "bad" | "neutral";

export interface HealthDriver {
  label: string;
  value: string;
  tone: DriverTone;
}

export interface TrackingHealth {
  score: number;
  label: "NO TRACK" | "POOR" | "MARGINAL" | "NOMINAL" | "STRONG";
  drivers: HealthDriver[];
}

export interface AutonomySupervisor {
  phase: AutonomyPhase;
  message: string;
  nextAction: string;
  tone: DriverTone;
}

export interface ErrorDriver {
  label: string;
  value: string;
  detail: string;
  tone: DriverTone;
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const finite = (value: number | null | undefined): value is number =>
  typeof value === "number" && Number.isFinite(value);

const fmt = (value: number | null | undefined, digits = 1, fallback = "—") =>
  finite(value) ? value.toFixed(digits) : fallback;

/**
 * Derived tracking health, 0-100.
 *
 * NOT a confidence output of any model — the simulation does not produce one,
 * and inventing one would be dishonest. This is an explicit, auditable
 * combination of signals the loop really publishes: the engine's own
 * `track.quality`, then penalties for the specific failure modes an operator
 * cares about (no detection, error above the lock thresholds, thin SNR margin,
 * estimator coasting, innovation gate pressure, gimbal saturation).
 *
 * `deriveTrackingHealth` returns the same score plus the driver list that
 * explains it; this function exists separately so the per-frame history can
 * record the score without allocating a driver array 60 times a second.
 */
export function trackingHealthScore(frame: FSOCFrame | null): number {
  if (!frame) return 0;
  let score = clamp(frame.track.quality, 0, 100);
  const err = frame.track.totalErr_mdeg;
  const snr = frame.detection?.snrDb ?? null;

  if (!frame.detection) score -= 24;

  if (finite(err)) {
    if (err > TRACK.lockExit * 1000) score -= 24;
    else if (err > TRACK.lockEnter * 1000) score -= 10;
  } else {
    score -= 18;
  }

  if (finite(snr) && snr < TRACK.minTrackSnrDb) score -= 14;
  else if (finite(snr) && snr < TRACK.minAcquireSnrDb) score -= 6;

  if (frame.estimate.coasting) score -= 18;
  if (frame.estimate.nis > KALMAN.nisReject * 0.7) score -= 10;
  if (frame.control.azSat || frame.control.elSat) score -= 8;

  return Math.round(clamp(score, 0, 100));
}

export function healthLabel(score: number): TrackingHealth["label"] {
  return score >= 86
    ? "STRONG"
    : score >= 68
      ? "NOMINAL"
      : score >= 42
        ? "MARGINAL"
        : score > 0
          ? "POOR"
          : "NO TRACK";
}

export function deriveTrackingHealth(
  frame: FSOCFrame | null,
  settings: DisturbanceSettings,
): TrackingHealth {
  if (!frame) {
    return {
      score: 0,
      label: "NO TRACK",
      drivers: [{ label: "Frame", value: "waiting", tone: "neutral" }],
    };
  }

  let score = clamp(frame.track.quality, 0, 100);
  const drivers: HealthDriver[] = [];
  const err = frame.track.totalErr_mdeg;
  const snr = frame.detection?.snrDb ?? null;

  if (frame.detection) {
    const tone = frame.detection.snrDb >= TRACK.minAcquireSnrDb ? "good" : "warn";
    drivers.push({ label: "Target detected", value: `${fmt(frame.detection.snrDb, 1)} dB`, tone });
  } else {
    score -= 24;
    drivers.push({ label: "Target detected", value: "no", tone: "bad" });
  }

  if (finite(err)) {
    if (err <= TRACK.lockEnter * 1000) {
      drivers.push({ label: "Pointing error", value: `${fmt(err)} mdeg`, tone: "good" });
    } else if (err <= TRACK.lockExit * 1000) {
      score -= 10;
      drivers.push({ label: "Pointing error", value: `${fmt(err)} mdeg`, tone: "warn" });
    } else {
      score -= 24;
      drivers.push({ label: "Pointing error", value: `${fmt(err)} mdeg`, tone: "bad" });
    }
  } else {
    score -= 18;
    drivers.push({ label: "Pointing error", value: "undefined", tone: "bad" });
  }

  if (finite(snr) && snr < TRACK.minTrackSnrDb) {
    score -= 14;
    drivers.push({ label: "SNR margin", value: `${fmt(snr, 1)} dB`, tone: "bad" });
  } else if (finite(snr) && snr < TRACK.minAcquireSnrDb) {
    score -= 6;
    drivers.push({ label: "SNR margin", value: `${fmt(snr, 1)} dB`, tone: "warn" });
  }

  if (frame.estimate.coasting) {
    score -= 18;
    drivers.push({ label: "Estimator coast", value: `${frame.estimate.coastFrames} frames`, tone: "warn" });
  }

  if (frame.estimate.nis > KALMAN.nisReject * 0.7) {
    score -= 10;
    drivers.push({ label: "Innovation gate", value: `NIS ${fmt(frame.estimate.nis, 2)}`, tone: "warn" });
  }

  if (frame.control.azSat || frame.control.elSat) {
    score -= 8;
    drivers.push({ label: "Gimbal saturation", value: "active", tone: "warn" });
  }

  const stress = Math.max(settings.vibration, settings.turbulence, settings.sensorNoise);
  if (stress > 0.55 || settings.occlusion || settings.glint) {
    drivers.push({ label: "Injected stress", value: stress > 0.55 ? fmt(stress, 2) : "event", tone: "warn" });
  }

  const finalScore = Math.round(clamp(score, 0, 100));
  return { score: finalScore, label: healthLabel(finalScore), drivers: drivers.slice(0, 6) };
}

export function deriveAutonomySupervisor(frame: FSOCFrame | null): AutonomySupervisor {
  if (!frame) {
    return {
      phase: "IDLE",
      message: "Waiting for first simulation frame.",
      nextAction: "Start the closed-loop engine.",
      tone: "neutral",
    };
  }

  if (frame.track.state === "IDLE") {
    return {
      phase: "IDLE",
      message: "Loop stopped. Camera holds the current boresight.",
      nextAction: "Start tracking or run the scripted stress demo.",
      tone: "neutral",
    };
  }

  if (frame.track.state === "SCANNING") {
    const hadLock = frame.metrics.timeToFirstLock !== null;
    return {
      phase: hadLock ? "REACQUIRING" : "SEARCHING",
      message: hadLock
        ? "Track lost. The supervisor is back in open-loop search."
        : "Cold acquisition: scanning for a beacon candidate.",
      nextAction: "Continue spiral search until a detector candidate passes the gate.",
      tone: hadLock ? "bad" : "warn",
    };
  }

  if (frame.estimate.coasting) {
    return {
      phase: "COASTING",
      message: "Detection is unavailable. Kalman prediction is carrying the track.",
      nextAction: `Abandon and search after ${TRACK.maxCoast.toFixed(1)} s of coast.`,
      tone: "warn",
    };
  }

  if (frame.track.state === "DEGRADED") {
    return {
      phase: "DEGRADED",
      message: "Degradation detected from detector/estimator signals.",
      nextAction: "Hold prediction, reject bad measurements, and attempt reacquisition.",
      tone: "bad",
    };
  }

  if (frame.track.state === "ACQUIRING") {
    return {
      phase: frame.metrics.timeToFirstLock === null ? "ACQUIRING" : "REACQUIRING",
      message: "Candidate accepted. The controller is driving toward lock thresholds.",
      nextAction: "Verify dwell count and enter TRACKING when error remains bounded.",
      tone: "warn",
    };
  }

  return {
    phase: frame.metrics.lastReacqTime !== null ? "RECOVERED" : "HEALTHY",
    message: frame.metrics.lastReacqTime !== null
      ? "Tracking restored after a real loss/reacquisition event."
      : "Closed-loop lock is active on the detected beacon.",
    nextAction: "Maintain lock and monitor error, SNR, coast and saturation.",
    tone: "good",
  };
}

export function deriveErrorDrivers(frame: FSOCFrame | null, settings: DisturbanceSettings): ErrorDriver[] {
  if (!frame) return [];
  const err = frame.track.totalErr_mdeg;
  const gust = Math.hypot(frame.disturbance.gustAz_mdeg, frame.disturbance.gustEl_mdeg);

  return [
    {
      label: "Total pointing error",
      value: finite(err) ? `${fmt(err)} mdeg` : "no track",
      detail: `Lock exits above ${(TRACK.lockExit * 1000).toFixed(0)} mdeg.`,
      tone: finite(err) && err <= TRACK.lockEnter * 1000 ? "good" : finite(err) && err <= TRACK.lockExit * 1000 ? "warn" : "bad",
    },
    {
      label: "Detection SNR",
      value: frame.detection ? `${fmt(frame.detection.snrDb, 1)} dB` : "not detected",
      detail: `Acquire needs ${TRACK.minAcquireSnrDb} dB; tracking accepts ${TRACK.minTrackSnrDb} dB.`,
      tone: frame.detection?.snrDb && frame.detection.snrDb >= TRACK.minAcquireSnrDb ? "good" : frame.detection ? "warn" : "bad",
    },
    {
      label: "Estimator uncertainty",
      value: `${fmt(frame.estimate.sigma_mdeg)} mdeg`,
      detail: `NIS gate rejects beyond ${DETECTOR.kSigma.toFixed(1)} sigma detection threshold and Kalman NIS ${KALMAN.nisReject}.`,
      tone: frame.estimate.valid ? "neutral" : "warn",
    },
    {
      label: "Platform disturbance",
      value: `vib ${fmt(settings.vibration, 2)} / gust ${fmt(gust)} mdeg`,
      detail: "Base motion enters the camera boresight and must be rejected by control.",
      tone: settings.vibration > 0.55 || gust > 80 ? "warn" : "neutral",
    },
    {
      label: "Atmospheric channel",
      value: `turb ${fmt(settings.turbulence, 2)} / scint ${fmt(frame.disturbance.scintillation, 2)}`,
      detail: `Rendered PSF sigma is ${fmt(frame.disturbance.psfSigmaPx, 2)} px.`,
      tone: settings.turbulence > 0.55 || settings.sensorNoise > 0.45 ? "warn" : "neutral",
    },
    {
      label: "Control authority",
      value: frame.control.azSat || frame.control.elSat ? "saturated" : "within limits",
      detail: `Command ${fmt(frame.control.azCmdRate_mdeg / 1000, 2)}, ${fmt(frame.control.elCmdRate_mdeg / 1000, 2)} deg/s.`,
      tone: frame.control.azSat || frame.control.elSat ? "bad" : "good",
    },
  ];
}
