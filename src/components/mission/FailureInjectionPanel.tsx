"use client";

/**
 * Failure injection — the stress-test console.
 *
 * Every control writes into the real disturbance model through
 * `engine.setDisturbance` / `engine.triggerGust`; there is no separate
 * "presentation" copy of the settings. The status block beneath the controls
 * reports what the loop is doing about it, and each of its five rows is read
 * from an actual frame field:
 *
 *   EVENT     which disturbance signals are currently asserted
 *   SEVERITY  the injected intensity, or the measured gust magnitude
 *   RESPONSE  what the controller/estimator is doing right now
 *   IMPACT    the measured pointing error against the lock thresholds
 *   RECOVERY  whether the engine has recorded a real reacquisition
 *
 * Scintillation is deliberately shown as a readout, not a slider: the engine
 * derives it from the turbulence level, so there is no independent input to
 * expose and pretending otherwise would be a fake control.
 */

import {
  Activity,
  EyeOff,
  Radio,
  Sun,
  Waves,
  Wind,
  Zap,
} from "lucide-react";
import type { DisturbanceSettings, FSOCFrame } from "@/sim/types";
import { TRACK } from "@/sim/config";
import { ControlButton } from "@/components/ui/controls";

const n = (v: number | null | undefined, d = 2) =>
  v === null || v === undefined || !Number.isFinite(v) ? "—" : v.toFixed(d);

export default function FailureInjectionPanel({
  frame,
  settings,
  feedForward,
  onChange,
  onGust,
  onFeedForward,
}: {
  frame: FSOCFrame | null;
  settings: DisturbanceSettings;
  feedForward: boolean;
  onChange: (patch: Partial<DisturbanceSettings>) => void;
  onGust: () => void;
  onFeedForward: (on: boolean) => void;
}) {
  const d = frame?.disturbance;
  const gust = d ? Math.hypot(d.gustAz_mdeg, d.gustEl_mdeg) : 0;
  const err = frame?.track.totalErr_mdeg ?? NaN;

  const active: string[] = [];
  if (d?.occluded) active.push("OCCLUSION");
  if (d?.glint) active.push("GLINT");
  if ((d?.vibration ?? 0) > 0.001) active.push("VIBRATION");
  if ((d?.turbulence ?? 0) > 0.001) active.push("TURBULENCE");
  if (gust > 1) active.push("GUST");
  if (settings.sensorNoise > 0.001) active.push("SENSOR NOISE");

  const severity = Math.max(
    settings.vibration,
    settings.turbulence,
    settings.sensorNoise,
    Math.min(1, gust / 600),
    d?.occluded ? 1 : 0,
    d?.glint ? 0.6 : 0,
  );

  const response = !frame
    ? "waiting for first frame"
    : frame.estimate.coasting
      ? `coasting on the Kalman prediction (${frame.estimate.coastFrames} frames)`
      : frame.track.state === "SCANNING"
        ? "open-loop spiral search"
        : frame.control.azSat || frame.control.elSat
          ? "rate command on its limit — control authority exhausted"
          : frame.detection
            ? "closed loop, measurement accepted"
            : "closed loop, no measurement this frame";

  const impactTone = !Number.isFinite(err)
    ? "text-star-white/40"
    : err <= TRACK.lockEnter * 1000
      ? "text-lock-green"
      : err <= TRACK.lockExit * 1000
        ? "text-signal-gold"
        : "text-alert-red";

  const reacq = frame?.metrics.lastReacqTime ?? null;

  return (
    <div className="space-y-4">
      <Slider
        icon={<Activity size={13} className="text-warn-amber" />}
        label="Platform vibration"
        hint="Base angular motion on the mount. The encoder cannot observe it, so the loop must reject it as if it were target motion."
        value={settings.vibration}
        onChange={(v) => onChange({ vibration: v })}
        color="#f59e0b"
      />
      <Slider
        icon={<Wind size={13} className="text-signal-gold" />}
        label="Wind gust rate"
        hint="Rate of random transient steps on the mount, each decaying exponentially."
        value={settings.gust}
        onChange={(v) => onChange({ gust: v })}
        color="#fbbf24"
      />
      <Slider
        icon={<Waves size={13} className="text-plasma-blue" />}
        label="Atmospheric turbulence"
        hint="Angle-of-arrival wander, PSF broadening and log-normal scintillation of the received amplitude."
        value={settings.turbulence}
        onChange={(v) => onChange({ turbulence: v })}
        color="#38bdf8"
      />
      <Slider
        icon={<Radio size={13} className="text-purple-400" />}
        label="Sensor read noise"
        hint="Additional detector read noise — directly lowers detection SNR."
        value={settings.sensorNoise}
        onChange={(v) => onChange({ sensorNoise: v })}
        color="#a78bfa"
      />

      <div className="grid grid-cols-2 gap-2">
        <ControlButton
          size="sm"
          variant={settings.occlusion ? "danger" : "ghost"}
          selected={settings.occlusion}
          icon={<EyeOff size={13} />}
          onClick={() => onChange({ occlusion: !settings.occlusion })}
          title="Remove the beacon from the rendered frame entirely — forces the estimator to coast"
        >
          Occlusion
        </ControlButton>
        <ControlButton
          size="sm"
          variant={settings.glint ? "warn" : "ghost"}
          selected={settings.glint}
          icon={<Sun size={13} />}
          onClick={() => onChange({ glint: !settings.glint })}
          title="Render an extended specular distractor the detector must reject on PSF consistency"
        >
          Solar glint
        </ControlButton>
        <ControlButton
          size="sm"
          icon={<Zap size={13} />}
          onClick={onGust}
          title="Apply one gust impulse to the mount right now"
        >
          Gust now
        </ControlButton>
        <ControlButton
          size="sm"
          variant={feedForward ? "primary" : "ghost"}
          selected={feedForward}
          icon={<Activity size={13} />}
          onClick={() => onFeedForward(!feedForward)}
          title="Velocity feed-forward from the Kalman rate estimate. Turn it off to watch steady-state lag grow."
        >
          Feed-forward
        </ControlButton>
      </div>

      <div className="space-y-1.5 rounded-md border border-white/8 bg-black/25 p-3">
        <Row label="EVENT" value={active.length ? active.join(" · ") : "none injected"} />
        <Row
          label="SEVERITY"
          value={
            active.length
              ? `${n(severity)} of 1.00${gust > 1 ? ` · gust ${gust.toFixed(0)} mdeg` : ""}`
              : "—"
          }
        />
        <Row label="RESPONSE" value={response} />
        <Row
          label="IMPACT"
          valueClass={impactTone}
          value={
            Number.isFinite(err)
              ? `${err.toFixed(1)} mdeg · lock ${(TRACK.lockEnter * 1000).toFixed(0)} / release ${(TRACK.lockExit * 1000).toFixed(0)}`
              : "no track established"
          }
        />
        <Row
          label="RECOVERY"
          value={
            reacq !== null
              ? `reacquired ${reacq.toFixed(2)} s after the last loss`
              : frame?.metrics.timeToFirstLock !== null && frame?.metrics.timeToFirstLock !== undefined
                ? "no loss recorded in this run"
                : "no lock achieved yet"
          }
        />
        <Row
          label="SCINTILLATION"
          value={
            d
              ? `${(d.scintillation * 100).toFixed(0)}% of nominal amplitude · derived from turbulence, not separately injectable`
              : "—"
          }
        />
      </div>

      <p className="text-[10px] leading-relaxed text-star-white/30">
        Intensities are dimensionless simulation levels, not calibrated physical
        units.
      </p>
    </div>
  );
}

function Row({
  label,
  value,
  valueClass = "text-star-white/70",
}: {
  label: string;
  value: string;
  valueClass?: string;
}) {
  return (
    <div className="flex items-baseline gap-3 font-mono text-[10px]">
      <span className="w-[92px] shrink-0 tracking-[0.12em] text-star-white/30">
        {label}
      </span>
      <span className={`min-w-0 flex-1 ${valueClass}`}>{value}</span>
    </div>
  );
}

function Slider({
  icon,
  label,
  hint,
  value,
  onChange,
  color,
}: {
  icon: React.ReactNode;
  label: string;
  hint: string;
  value: number;
  onChange: (v: number) => void;
  color: string;
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <span className="flex items-center gap-2 text-[11px] font-medium text-star-white/75">
          {icon}
          {label}
        </span>
        <span className="flex items-center gap-2 font-mono text-[11px] tabular-nums text-star-white/50">
          <span
            className="h-2 w-2 rounded-full transition-opacity duration-150"
            style={{ background: color, opacity: 0.2 + value * 0.8 }}
          />
          {value.toFixed(2)}
        </span>
      </div>
      <input
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        aria-label={label}
        className="h-1.5 w-full accent-cyan-300"
      />
      <p className="mt-1 text-[10px] leading-snug text-star-white/35">{hint}</p>
    </div>
  );
}
