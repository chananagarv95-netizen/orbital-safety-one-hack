"use client";

/**
 * SIMULATION CONFIGURATION — not live telemetry.
 *
 * Every value is imported directly from `@/sim/config` (and the derived
 * constants `FOCAL_PX` / `IFOV_DEG`), so this panel cannot drift from what the
 * engine is actually running. Nothing here is typed in by hand.
 */

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import {
  BEACON,
  CONTROL,
  DETECTOR,
  FOCAL_PX,
  GIMBAL,
  IFOV_DEG,
  KALMAN,
  SCAN,
  SENSOR,
  SIM,
  STARS,
  GLINT,
  TRACK,
} from "@/sim/config";
import { DEG_TO_URAD } from "@/sim/mathx";

type Row = [label: string, value: string, note?: string];

const GROUPS: { title: string; rows: Row[] }[] = [
  {
    title: "CAMERA",
    rows: [
      ["Resolution", `${SENSOR.width} × ${SENSOR.height} px`, "render == detector resolution"],
      ["Field of view", `${SENSOR.fovX}° × ${SENSOR.fovY}°`, "full angle"],
      ["Focal length", `${FOCAL_PX.toFixed(1)} px`, "pinhole, derived from FOV"],
      [
        "Pixel scale (IFOV)",
        `${(IFOV_DEG * 1000).toFixed(3)} mdeg`,
        `${(IFOV_DEG * DEG_TO_URAD).toFixed(0)} µrad per pixel`,
      ],
      ["Fixed timestep", `${(SIM.fixedDt * 1000).toFixed(2)} ms`, `${(1 / SIM.fixedDt).toFixed(0)} Hz nominal`],
      ["Bias level", `${SENSOR.baseLevel} DN`, `read noise σ ${SENSOR.readNoiseSigma} DN`],
    ],
  },
  {
    title: "BEACON & SCENE",
    rows: [
      ["Reference amplitude", `${BEACON.refAmplitude} DN`, `at ${BEACON.refRangeKm} km`],
      ["Base PSF σ", `${BEACON.basePsfSigma} px`, `+${BEACON.turbPsfSigma} px at full turbulence`],
      ["Background field", `${STARS.count} sources`, `peak ${STARS.minAmp}–${STARS.maxAmp} DN, σ ${STARS.sigma} px`],
      ["Glint distractor", `${GLINT.amplitude} DN`, `σ ${GLINT.sigma} px — deliberately out of family`],
    ],
  },
  {
    title: "DETECTION",
    rows: [
      ["Threshold", `bgMean + ${DETECTOR.kSigma}σ`, `sigma-clipped at ${DETECTOR.clipSigma}σ`],
      ["Blob area window", `${DETECTOR.minAreaPx}–${DETECTOR.maxAreaPx} px²`, ""],
      ["PSF consistency", `σ ${DETECTOR.minBlobSigma}–${DETECTOR.maxBlobSigma} px`, "rejects extended sources such as glint"],
      ["Aspect window", `${DETECTOR.minAspect}–${DETECTOR.maxAspect}`, "generous: motion blur elongates the spot"],
      ["Candidate cap", `${DETECTOR.maxCandidates}`, `ROI margin ${DETECTOR.roiMargin} px`],
    ],
  },
  {
    title: "ESTIMATION",
    rows: [
      ["Process noise q", `${KALMAN.q} deg²/s³`, "angular-acceleration PSD"],
      ["Measurement noise floor", `${KALMAN.rBase.toExponential(1)} deg²`, `scales with SNR below ${KALMAN.rSnrRef} dB`],
      ["Initial covariance", `angle ${KALMAN.p0Angle} · rate ${KALMAN.p0Rate}`, ""],
      ["Innovation gate", `NIS > ${KALMAN.nisReject} rejected`, ""],
    ],
  },
  {
    title: "CONTROL & GIMBAL",
    rows: [
      ["PID gains", `kp ${CONTROL.kp} · ki ${CONTROL.ki} · kd ${CONTROL.kd}`, ""],
      ["Feed-forward gain", `${CONTROL.kff}`, "from the Kalman rate estimate"],
      ["Integrator clamp", `${CONTROL.integratorClamp} deg·s`, ""],
      ["Rate limit", `${GIMBAL.maxRate} deg/s`, `acceleration ${GIMBAL.maxAccel} deg/s²`],
      ["Actuator lag τ", `${(GIMBAL.tau * 1000).toFixed(0)} ms`, "first order"],
      ["Encoder LSB", `${(GIMBAL.encoderLsb * 1000).toFixed(1)} mdeg`, "quantises the reported boresight"],
    ],
  },
  {
    title: "TRACKING & SEARCH",
    rows: [
      [
        "Lock thresholds",
        `enter ${(TRACK.lockEnter * 1000).toFixed(0)} / release ${(TRACK.lockExit * 1000).toFixed(0)} mdeg`,
        "hysteresis prevents badge chatter",
      ],
      ["Dwell counts", `acquire ${TRACK.acquireDwell} · lock ${TRACK.lockDwell} · unlock ${TRACK.unlockDwell}`, "frames at 60 Hz"],
      ["Coast limit", `${TRACK.maxCoast} s`, "before the track is abandoned"],
      ["SNR gates", `acquire ≥ ${TRACK.minAcquireSnrDb} dB · track ≥ ${TRACK.minTrackSnrDb} dB`, ""],
      ["Gate radius", `${TRACK.gateMin}–${TRACK.gateMax} px`, `${TRACK.gateSigmaK}σ`],
      ["Spiral search", `${SCAN.rateDegPerS} deg/s`, `growth ${SCAN.growth} deg/rev, max radius ${SCAN.maxRadius}°`],
    ],
  },
];

export default function SimConfigPanel() {
  const [open, setOpen] = useState<string | null>("CAMERA");

  return (
    <div className="space-y-2">
      <p className="text-[10px] leading-relaxed text-star-white/40">
        Configuration the engine is running, imported directly from{" "}
        <span className="code">src/sim/config.ts</span>. These are simulation
        parameters — they are not measurements, and they are not calibrated
        against physical FSOC hardware.
      </p>
      {GROUPS.map((group) => {
        const isOpen = open === group.title;
        return (
          <div key={group.title} className="rounded border border-white/8 bg-black/20">
            <button
              onClick={() => setOpen(isOpen ? null : group.title)}
              aria-expanded={isOpen}
              className="flex w-full items-center justify-between px-3 py-2 text-left transition-colors duration-150 hover:bg-white/[0.03] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-300/60"
            >
              <span className="font-mono text-[10px] tracking-[0.14em] text-star-white/55">
                {group.title}
              </span>
              <ChevronDown
                size={13}
                className={`text-star-white/35 transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}
              />
            </button>
            {isOpen && (
              <div className="border-t border-white/6 px-3 py-2">
                <table className="w-full">
                  <tbody>
                    {group.rows.map(([label, value, note]) => (
                      <tr key={label} className="align-baseline">
                        <td className="py-1 pr-3 text-[11px] text-star-white/55">
                          {label}
                        </td>
                        <td className="py-1 text-right font-mono text-[11px] text-star-white/85">
                          {value}
                          {note ? (
                            <div className="mt-0.5 font-sans text-[9.5px] text-star-white/30">
                              {note}
                            </div>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
