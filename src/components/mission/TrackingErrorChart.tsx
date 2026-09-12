"use client";

/**
 * Angular tracking error against time.
 *
 * Drawn imperatively on a canvas from the engine's telemetry ring rather than
 * through a charting library: at 60 Hz a React-managed chart would dominate
 * the frame budget, and the ring already holds exactly the samples needed.
 *
 * Shaded bands mark the lock-enter and lock-exit thresholds, and coasting
 * intervals are tinted so a dropout is visible in the error trace itself.
 */

import { useEffect, useRef } from 'react';
import { Painter } from '@/hooks/useTrackingSim';
import { TrackingEngine } from '@/sim/engine';
import { FSOCFrame } from '@/sim/types';
import { TRACK } from '@/sim/config';

const W = 900;
const H = 260;
const PAD_L = 54;
const PAD_R = 12;
const PAD_T = 14;
const PAD_B = 26;

export default function TrackingErrorChart({
  register,
}: {
  register: (p: Painter) => () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    let frameSkip = 0;

    const paint: Painter = (_frame: FSOCFrame, eng: TrackingEngine) => {
      // The chart does not need 60 Hz; every third frame is imperceptible and
      // leaves headroom for the camera view.
      if (++frameSkip % 3 !== 0) return;

      const tel = eng.telemetry;
      ctx.fillStyle = '#070a16';
      ctx.fillRect(0, 0, W, H);

      const pw = W - PAD_L - PAD_R;
      const ph = H - PAD_T - PAD_B;

      if (tel.length < 2) {
        ctx.fillStyle = 'rgba(232,230,240,0.35)';
        ctx.font = '13px ui-monospace, monospace';
        ctx.fillText('Awaiting telemetry…', PAD_L + 8, PAD_T + 20);
        return;
      }

      // Symmetric y-scale on the larger of the two axis errors, with a floor
      // so a well-behaved track does not look like noise amplification.
      let maxAbs = TRACK.lockExit * 1000 * 1.15;
      for (let i = 0; i < tel.length; i++) {
        const a = Math.abs(tel[i].azErr);
        const b = Math.abs(tel[i].elErr);
        if (Number.isFinite(a) && a > maxAbs) maxAbs = a;
        if (Number.isFinite(b) && b > maxAbs) maxAbs = b;
      }
      maxAbs = Math.min(maxAbs, 4000);
      // Round up to a readable axis limit rather than showing 998 / 499.
      const nice = [50, 100, 200, 400, 600, 1000, 1500, 2000, 3000, 4000];
      maxAbs = nice.find((v) => v >= maxAbs) ?? 4000;

      const t0 = tel[0].t;
      const t1 = Math.max(tel[tel.length - 1].t, t0 + 1);
      const sx = (t: number) => PAD_L + ((t - t0) / (t1 - t0)) * pw;
      const sy = (v: number) => PAD_T + ph / 2 - (v / maxAbs) * (ph / 2);

      // coasting intervals
      ctx.fillStyle = 'rgba(255,107,53,0.13)';
      let runStart = -1;
      for (let i = 0; i < tel.length; i++) {
        const c = tel[i].coasting;
        if (c && runStart < 0) runStart = i;
        if ((!c || i === tel.length - 1) && runStart >= 0) {
          const x0 = sx(tel[runStart].t);
          const x1 = sx(tel[i].t);
          ctx.fillRect(x0, PAD_T, Math.max(1, x1 - x0), ph);
          runStart = -1;
        }
      }

      // threshold bands
      const bandEnter = (TRACK.lockEnter * 1000) / maxAbs * (ph / 2);
      const bandExit = (TRACK.lockExit * 1000) / maxAbs * (ph / 2);
      ctx.fillStyle = 'rgba(0,255,136,0.055)';
      ctx.fillRect(PAD_L, PAD_T + ph / 2 - bandEnter, pw, bandEnter * 2);
      ctx.strokeStyle = 'rgba(0,255,136,0.28)';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1;
      for (const b of [bandEnter, -bandEnter]) {
        ctx.beginPath();
        ctx.moveTo(PAD_L, PAD_T + ph / 2 - b);
        ctx.lineTo(W - PAD_R, PAD_T + ph / 2 - b);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255,107,53,0.25)';
      for (const b of [bandExit, -bandExit]) {
        ctx.beginPath();
        ctx.moveTo(PAD_L, PAD_T + ph / 2 - b);
        ctx.lineTo(W - PAD_R, PAD_T + ph / 2 - b);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // zero line + axes
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.beginPath();
      ctx.moveTo(PAD_L, PAD_T + ph / 2);
      ctx.lineTo(W - PAD_R, PAD_T + ph / 2);
      ctx.moveTo(PAD_L, PAD_T);
      ctx.lineTo(PAD_L, PAD_T + ph);
      ctx.stroke();

      // y ticks
      ctx.font = '10px ui-monospace, monospace';
      ctx.fillStyle = 'rgba(232,230,240,0.45)';
      for (const f of [-1, -0.5, 0, 0.5, 1]) {
        const v = f * maxAbs;
        const y = sy(v);
        ctx.fillText(v.toFixed(0).padStart(6), 4, y + 3);
        if (f !== 0) {
          ctx.strokeStyle = 'rgba(255,255,255,0.05)';
          ctx.beginPath();
          ctx.moveTo(PAD_L, y);
          ctx.lineTo(W - PAD_R, y);
          ctx.stroke();
        }
      }

      const series = (
        key: 'azErr' | 'elErr',
        color: string,
      ) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        let started = false;
        for (let i = 0; i < tel.length; i++) {
          const v = tel[i][key];
          if (!Number.isFinite(v)) {
            started = false;
            continue;
          }
          const x = sx(tel[i].t);
          const y = sy(Math.max(-maxAbs, Math.min(maxAbs, v)));
          if (!started) {
            ctx.moveTo(x, y);
            started = true;
          } else ctx.lineTo(x, y);
        }
        ctx.stroke();
      };

      series('elErr', '#00d4ff');
      series('azErr', '#ffd700');

      // x label
      ctx.fillStyle = 'rgba(232,230,240,0.45)';
      ctx.font = '10px ui-monospace, monospace';
      ctx.fillText(`t = ${t0.toFixed(0)} s`, PAD_L, H - 8);
      const tr = `${t1.toFixed(0)} s`;
      ctx.fillText(tr, W - PAD_R - ctx.measureText(tr).width, H - 8);
      ctx.save();
      ctx.translate(12, PAD_T + ph / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText('mdeg', -18, 0);
      ctx.restore();
    };

    return register(paint);
  }, [register]);

  return (
    <div>
      <canvas
        ref={canvasRef}
        width={W}
        height={H}
        className="w-full h-auto block rounded-lg border border-white/8"
      />
      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px] font-mono text-star-white/55">
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-4 border-t-2" style={{ borderColor: '#ffd700' }} />
          azimuth error
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-4 border-t-2" style={{ borderColor: '#00d4ff' }} />
          elevation error
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-3 h-2.5 rounded-sm bg-lock-green/20 border border-lock-green/40" />
          lock band ±{(TRACK.lockEnter * 1000).toFixed(0)} mdeg
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-3 h-2.5 rounded-sm bg-warn-amber/20 border border-warn-amber/40" />
          coasting
        </span>
      </div>
    </div>
  );
}
