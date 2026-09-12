"use client";

/**
 * Virtual environment view — the outside-the-camera picture.
 *
 * Plots, in the world azimuth/elevation plane:
 *   - the beacon's true track (trail) and current position
 *   - the Kalman estimate of the beacon
 *   - the camera boresight and its finite field of view
 *
 * This is the view that makes "the camera is following the target" legible at
 * a glance: the FOV box chases the red track.
 */

import { useEffect, useRef } from 'react';
import { Painter } from '@/hooks/useTrackingSim';
import { TrackingEngine } from '@/sim/engine';
import { FSOCFrame } from '@/sim/types';
import { SENSOR } from '@/sim/config';
import { STATE_META } from '@/sim/stateMachine';

const W = 640;
const H = 300;
/** Half-width of the plotted window, in degrees, centred on the boresight. */
const SPAN = 7.5;

export default function WorldView({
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

    // Fixed-capacity trail, written in place — no per-frame allocation.
    const CAP = 900;
    const trailAz = new Float64Array(CAP);
    const trailEl = new Float64Array(CAP);
    let trailN = 0;
    let trailHead = 0;
    let lastSeq = -1;

    const paint: Painter = (frame: FSOCFrame, _eng: TrackingEngine) => {
      const meta = STATE_META[frame.track.state];
      const camAz = frame.camera.az_mdeg / 1000;
      const camEl = frame.camera.el_mdeg / 1000;
      const tAz = frame.truth.az_mdeg / 1000;
      const tEl = frame.truth.el_mdeg / 1000;

      if (frame.seq !== lastSeq) {
        lastSeq = frame.seq;
        if (frame.seq % 2 === 0) {
          trailAz[trailHead] = tAz;
          trailEl[trailHead] = tEl;
          trailHead = (trailHead + 1) % CAP;
          if (trailN < CAP) trailN++;
        }
      }

      const aspect = W / H;
      const spanY = SPAN / aspect;
      const sx = (az: number) => W / 2 + ((az - camAz) / SPAN) * (W / 2);
      const sy = (el: number) => H / 2 - ((el - camEl) / spanY) * (H / 2);

      ctx.fillStyle = '#05070f';
      ctx.fillRect(0, 0, W, H);

      // graticule at 1-degree spacing, anchored to world coordinates so the
      // grid slides as the gimbal slews
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      const a0 = Math.ceil(camAz - SPAN);
      const a1 = Math.floor(camAz + SPAN);
      for (let a = a0; a <= a1; a++) {
        const x = sx(a);
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
      }
      const e0 = Math.ceil(camEl - spanY);
      const e1 = Math.floor(camEl + spanY);
      for (let e = e0; e <= e1; e++) {
        const y = sy(e);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }

      // truth trail
      if (trailN > 1) {
        ctx.strokeStyle = 'rgba(255,45,85,0.5)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        let started = false;
        for (let i = 0; i < trailN; i++) {
          const j = (trailHead - trailN + i + CAP * 2) % CAP;
          const x = sx(trailAz[j]);
          const y = sy(trailEl[j]);
          if (x < -400 || x > W + 400) {
            started = false;
            continue;
          }
          if (!started) {
            ctx.moveTo(x, y);
            started = true;
          } else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      // field of view
      const fovW = (SENSOR.fovX / (2 * SPAN)) * W;
      const fovH = (SENSOR.fovY / (2 * spanY)) * H;
      ctx.strokeStyle = meta.color;
      ctx.lineWidth = 1.6;
      ctx.globalAlpha = 0.85;
      ctx.strokeRect(W / 2 - fovW / 2, H / 2 - fovH / 2, fovW, fovH);
      ctx.globalAlpha = 0.07;
      ctx.fillStyle = meta.color;
      ctx.fillRect(W / 2 - fovW / 2, H / 2 - fovH / 2, fovW, fovH);
      ctx.globalAlpha = 1;

      // boresight
      ctx.strokeStyle = 'rgba(232,230,240,0.8)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(W / 2 - 9, H / 2);
      ctx.lineTo(W / 2 + 9, H / 2);
      ctx.moveTo(W / 2, H / 2 - 9);
      ctx.lineTo(W / 2, H / 2 + 9);
      ctx.stroke();

      // Kalman estimate of the beacon
      if (frame.estimate.valid) {
        const eu = W / 2 + (frame.estimate.azErr_mdeg / 1000 / SPAN) * (W / 2);
        const ev = H / 2 - (frame.estimate.elErr_mdeg / 1000 / spanY) * (H / 2);
        ctx.strokeStyle = frame.estimate.coasting ? '#ff6b35' : '#00d4ff';
        ctx.lineWidth = 1.4;
        ctx.setLineDash(frame.estimate.coasting ? [5, 3] : []);
        ctx.beginPath();
        ctx.arc(eu, ev, 8, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // true beacon position
      const bu = sx(tAz);
      const bv = sy(tEl);
      if (bu > -20 && bu < W + 20 && bv > -20 && bv < H + 20) {
        ctx.fillStyle = '#ff2d55';
        ctx.beginPath();
        ctx.arc(bu, bv, 4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Off-plot: draw a bearing arrow at the edge so the operator knows
        // which way the beacon lies.
        const ang = Math.atan2(bv - H / 2, bu - W / 2);
        const ex = W / 2 + Math.cos(ang) * (W / 2 - 16);
        const ey = H / 2 + Math.sin(ang) * (H / 2 - 16);
        ctx.fillStyle = 'rgba(255,45,85,0.8)';
        ctx.beginPath();
        ctx.arc(ex, ey, 4, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.font = '11px ui-monospace, monospace';
      ctx.fillStyle = 'rgba(232,230,240,0.5)';
      ctx.fillText('WORLD FRAME · 1° grid · FOV box tracks boresight', 10, H - 10);
      ctx.fillText(
        `range ${frame.truth.rangeKm.toFixed(1)} km`,
        10,
        16,
      );
    };

    return register(paint);
  }, [register]);

  return (
    <canvas
      ref={canvasRef}
      width={W}
      height={H}
      className="w-full h-auto block rounded-lg border border-white/8"
    />
  );
}
