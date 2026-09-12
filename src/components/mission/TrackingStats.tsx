"use client";

import { FSOCFrame } from '@/sim/types';
import { DEG_TO_URAD } from '@/sim/mathx';
import { IFOV_DEG } from '@/sim/config';

function Cell({
  label,
  value,
  sub,
  tone = 'default',
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: 'default' | 'good' | 'warn' | 'bad';
}) {
  const toneClass =
    tone === 'good'
      ? 'text-lock-green'
      : tone === 'warn'
        ? 'text-signal-gold'
        : tone === 'bad'
          ? 'text-alert-red'
          : 'text-star-white';
  return (
    <div className="px-3.5 py-3 border-r border-b border-white/6 last:border-r-0">
      <div className="text-[10px] tracking-[0.13em] text-star-white/40 mb-1.5 whitespace-nowrap">
        {label}
      </div>
      <div className={`font-mono text-lg leading-none tabular-nums ${toneClass}`}>
        {value}
      </div>
      {sub && (
        <div className="mt-1 text-[10px] text-star-white/35 whitespace-nowrap">{sub}</div>
      )}
    </div>
  );
}

const n = (v: number | null | undefined, d = 1, dash = '—') =>
  v === null || v === undefined || !Number.isFinite(v) ? dash : v.toFixed(d);

function SectionLabel({ label }: { label: string }) {
  return (
    <div className="col-span-full px-3.5 py-1.5 bg-white/[0.02] border-b border-white/6">
      <span className="text-[9px] tracking-[0.16em] font-medium text-star-white/30">
        {label}
      </span>
    </div>
  );
}

export default function TrackingStats({ frame }: { frame: FSOCFrame | null }) {
  if (!frame) {
    return (
      <div className="px-4 py-8 text-sm text-star-white/40 font-mono">
        Initialising simulation…
      </div>
    );
  }

  const m = frame.metrics;
  const err = frame.track.totalErr_mdeg;
  const errTone = !Number.isFinite(err)
    ? 'default'
    : err < 110
      ? 'good'
      : err < 300
        ? 'warn'
        : 'bad';
  const det = frame.detection;

  return (
    <div className="border-t border-l border-white/6">
      {/* POINTING */}
      <div className="grid grid-cols-2 md:grid-cols-2">
        <SectionLabel label="POINTING" />
        <Cell
          label="POINTING ERROR"
          value={Number.isFinite(err) ? `${err.toFixed(1)}` : '—'}
          sub={
            Number.isFinite(err)
              ? `mdeg · ${((err / 1000) * DEG_TO_URAD).toFixed(0)} µrad`
              : 'no track'
          }
          tone={errTone}
        />
        <Cell
          label="RMS (1 s)"
          value={n(m.rms1s_mdeg, 1)}
          sub={`mdeg · 10 s: ${n(m.rms10s_mdeg, 1)}`}
        />
      </div>

      {/* DETECTION */}
      <div className="grid grid-cols-2 md:grid-cols-4">
        <SectionLabel label="DETECTION" />
        <Cell
          label="DETECTION SNR"
          value={det ? `${det.snrDb.toFixed(1)}` : '—'}
          sub={det ? `dB · peak ${det.peak.toFixed(0)} DN` : 'no detection'}
          tone={det ? (det.snrDb > 20 ? 'good' : det.snrDb > 12 ? 'warn' : 'bad') : 'bad'}
        />
        <Cell
          label="CENTROID"
          value={det ? `${det.u.toFixed(1)},${det.v.toFixed(1)}` : '—'}
          sub={det ? `px · ${det.areaPx} px² blob` : 'px'}
        />
        <Cell
          label="BLOB σ / PSF σ"
          value={det ? `${det.blobSigmaPx.toFixed(2)}` : '—'}
          sub={`px · rendered ${frame.disturbance.psfSigmaPx.toFixed(2)}`}
        />
        <Cell
          label="CANDIDATES"
          value={det ? `${det.nCandidates}` : '0'}
          sub={det?.inGate ? 'winner in gate' : 'no gate lock'}
        />
      </div>

      {/* GIMBAL */}
      <div className="grid grid-cols-2 md:grid-cols-3">
        <SectionLabel label="GIMBAL" />
        <Cell
          label="GIMBAL AZ / EL"
          value={`${(frame.camera.az_mdeg / 1000).toFixed(2)}, ${(frame.camera.el_mdeg / 1000).toFixed(2)}`}
          sub="deg"
        />
        <Cell
          label="GIMBAL RATE"
          value={`${(frame.camera.azRate_mdeg / 1000).toFixed(2)}, ${(frame.camera.elRate_mdeg / 1000).toFixed(2)}`}
          sub="deg/s"
        />
        <Cell
          label="RATE COMMAND"
          value={`${(frame.control.azCmdRate_mdeg / 1000).toFixed(2)}, ${(frame.control.elCmdRate_mdeg / 1000).toFixed(2)}`}
          sub={frame.control.azSat || frame.control.elSat ? 'SATURATED' : 'deg/s · within limits'}
          tone={frame.control.azSat || frame.control.elSat ? 'warn' : 'default'}
        />
      </div>

      {/* ESTIMATION */}
      <div className="grid grid-cols-2 md:grid-cols-3">
        <SectionLabel label="ESTIMATION" />
        <Cell
          label="EST. TARGET RATE"
          value={`${(frame.estimate.azRate_mdeg / 1000).toFixed(2)}, ${(frame.estimate.elRate_mdeg / 1000).toFixed(2)}`}
          sub="deg/s · Kalman"
        />
        <Cell
          label="INNOVATION"
          value={n(frame.estimate.innovation_mdeg, 1)}
          sub={`mdeg · NIS ${n(frame.estimate.nis, 2)}`}
        />
        <Cell
          label="ESTIMATE σ"
          value={n(frame.estimate.sigma_mdeg, 1)}
          sub={`mdeg · ${(frame.estimate.sigma_mdeg / 1000 / IFOV_DEG).toFixed(2)} px`}
        />
      </div>

      {/* PERFORMANCE */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6">
        <SectionLabel label="PERFORMANCE" />
        <Cell
          label="LOCK"
          value={`${n(m.lockPercent, 1)}%`}
          sub={`detections ${n(m.detectionRate, 1)}%`}
          tone={m.lockPercent > 85 ? 'good' : m.lockPercent > 50 ? 'warn' : 'bad'}
        />
        <Cell
          label="TIME TO LOCK"
          value={n(m.timeToFirstLock, 2)}
          sub={`s · reacq ${n(m.lastReacqTime, 2)} s`}
        />
        <Cell
          label="COAST"
          value={frame.estimate.coasting ? `${(frame.estimate.coastFrames / 60).toFixed(2)}` : '0.00'}
          sub="s since last fix"
          tone={frame.estimate.coasting ? 'warn' : 'default'}
        />
        <Cell
          label="DETECT LATENCY"
          value={n(m.meanDetectLatencyMs, 2)}
          sub="ms/frame · mean"
        />
        <Cell
          label="CONTROL EFFORT"
          value={n(m.controlEffort, 2)}
          sub={`deg/s · sat ${n(m.saturationPercent, 1)}%`}
        />
        <Cell
          label="LOOP RATE"
          value={n(m.fps, 0)}
          sub={`fps · ${n(m.elapsed, 1)} s · ${m.framesTotal} frames`}
          tone={m.fps >= 45 ? 'good' : m.fps >= 28 ? 'warn' : 'bad'}
        />
      </div>
    </div>
  );
}
