"use client";

import { Wind, Waves, Activity, EyeOff, Sun, Radio, Zap } from 'lucide-react';
import { DisturbanceSettings } from '@/sim/types';

export default function DisturbancePanel({
  settings,
  feedForward,
  onChange,
  onGust,
  onFeedForward,
}: {
  settings: DisturbanceSettings;
  feedForward: boolean;
  onChange: (p: Partial<DisturbanceSettings>) => void;
  onGust: () => void;
  onFeedForward: (on: boolean) => void;
}) {
  return (
    <div className="space-y-4">
      <GroupLabel label="PLATFORM" />
      <Slider
        icon={<Activity size={14} className="text-warn-amber" />}
        label="Platform vibration"
        hint="Base angular motion. The encoder cannot see it, so the loop must reject it as if it were target motion."
        value={settings.vibration}
        onChange={(v) => onChange({ vibration: v })}
        color="#ff6b35"
      />
      <Slider
        icon={<Wind size={14} className="text-signal-gold" />}
        label="Wind gust rate"
        hint="Random transient steps on the mount with exponential decay."
        value={settings.gust}
        onChange={(v) => onChange({ gust: v })}
        color="#ffd700"
      />

      <GroupLabel label="ATMOSPHERE" />
      <Slider
        icon={<Waves size={14} className="text-plasma-blue" />}
        label="Atmospheric turbulence"
        hint="Angle-of-arrival wander, PSF broadening and log-normal scintillation of the received amplitude."
        value={settings.turbulence}
        onChange={(v) => onChange({ turbulence: v })}
        color="#00d4ff"
      />

      <GroupLabel label="OPTICAL" />
      <Slider
        icon={<Radio size={14} className="text-purple-400" />}
        label="Sensor noise"
        hint="Additional detector read noise — directly lowers detection SNR."
        value={settings.sensorNoise}
        onChange={(v) => onChange({ sensorNoise: v })}
        color="#a78bfa"
      />

      <GroupLabel label="EVENTS" />
      <div className="grid grid-cols-2 gap-2">
        <Toggle
          icon={<EyeOff size={14} />}
          label="Occlusion"
          active={settings.occlusion}
          activeColor="text-alert-red border-alert-red/45 bg-alert-red/12"
          onClick={() => onChange({ occlusion: !settings.occlusion })}
          title="Remove the beacon entirely — forces the Kalman filter to coast"
        />
        <Toggle
          icon={<Sun size={14} />}
          label="Solar glint"
          active={settings.glint}
          activeColor="text-signal-gold border-signal-gold/45 bg-signal-gold/12"
          onClick={() => onChange({ glint: !settings.glint })}
          title="Inject an extended bright distractor the detector must reject"
        />
        <button
          onClick={onGust}
          className="flex items-center justify-center gap-2 px-3 py-2 rounded text-xs font-medium border border-white/10 text-star-white/70 hover:bg-white/5 transition-colors"
          title="Apply a single gust impulse now"
        >
          <Zap size={14} /> Gust now
        </button>
        <Toggle
          icon={<Activity size={14} />}
          label="Feed-forward"
          active={feedForward}
          activeColor="text-lock-green border-lock-green/45 bg-lock-green/12"
          onClick={() => onFeedForward(!feedForward)}
          title="Velocity feed-forward from the Kalman rate estimate. Turn off to see steady-state lag grow."
        />
      </div>

      <p className="text-[10px] leading-relaxed text-star-white/35 pt-1">
        Disturbance levels are dimensionless simulation intensities, not
        calibrated physical units.
      </p>
    </div>
  );
}

function GroupLabel({ label }: { label: string }) {
  return (
    <div className="text-[9px] tracking-[0.18em] font-medium text-star-white/25 pt-1">
      {label}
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
      <div className="flex items-center justify-between mb-1.5">
        <span className="flex items-center gap-2 text-xs font-medium text-star-white/75">
          {icon}
          {label}
        </span>
        <span className="flex items-center gap-2 text-xs font-mono text-star-white/50 tabular-nums">
          <span
            className="w-2 h-2 rounded-full"
            style={{
              background: color,
              opacity: 0.2 + value * 0.8,
            }}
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
        className="w-full accent-plasma-blue h-1.5"
      />
      <p className="mt-1 text-[10px] leading-snug text-star-white/35">{hint}</p>
    </div>
  );
}

function Toggle({
  icon,
  label,
  active,
  activeColor,
  onClick,
  title,
}: {
  icon: React.ReactNode;
  label: string;
  active: boolean;
  activeColor: string;
  onClick: () => void;
  title: string;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={`flex items-center justify-center gap-2 px-3 py-2 rounded text-xs font-medium border transition-colors ${
        active ? activeColor : 'border-white/10 text-star-white/60 hover:bg-white/5'
      }`}
    >
      {icon} {label}
    </button>
  );
}
