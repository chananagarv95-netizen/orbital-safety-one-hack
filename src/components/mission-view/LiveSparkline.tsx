"use client";

/**
 * Small live trace for the Mission status panel.
 *
 * It replaces a hard-coded SVG polyline that was in this slot: the shape had
 * nothing to do with the simulation. This draws the real
 * `track.totalErr_mdeg` history from the telemetry ring, and when the ring is
 * empty it says so instead of drawing a plausible-looking line.
 */

import { useEffect, useRef } from "react";
import type { TelemetryStore, TelemetrySample } from "@/lib/telemetry/useTelemetryHistory";

export default function LiveSparkline({
  store,
  value,
  color = "#67e8f9",
  windowSeconds = 24,
  height = 34,
  label,
}: {
  store: React.RefObject<TelemetryStore>;
  value: (s: TelemetrySample) => number | null;
  color?: string;
  windowSeconds?: number;
  height?: number;
  label?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const valueRef = useRef(value);
  valueRef.current = value;

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    let skip = 0;

    const draw = () => {
      raf = requestAnimationFrame(draw);
      // 20 Hz is plenty for a 34 px trace and leaves the frame to the scene.
      if (++skip % 3 !== 0) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, wrap.clientWidth);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(height * dpr);
        canvas.style.width = `${w}px`;
        canvas.style.height = `${height}px`;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, height);

      const all = store.current?.samples ?? [];
      if (all.length < 2) {
        ctx.font = "9px ui-monospace, monospace";
        ctx.fillStyle = "rgba(148,163,184,0.45)";
        ctx.textBaseline = "middle";
        ctx.fillText("awaiting telemetry", 2, height / 2);
        return;
      }

      const latest = all[all.length - 1].t;
      const tMin = latest - windowSeconds;
      const data = all.filter((s) => s.t >= tMin);

      let min = Infinity;
      let max = -Infinity;
      for (const s of data) {
        const v = valueRef.current(s);
        if (v === null || !Number.isFinite(v)) continue;
        if (v < min) min = v;
        if (v > max) max = v;
      }
      if (!Number.isFinite(min) || !Number.isFinite(max)) {
        ctx.font = "9px ui-monospace, monospace";
        ctx.fillStyle = "rgba(148,163,184,0.45)";
        ctx.textBaseline = "middle";
        ctx.fillText("no valid samples", 2, height / 2);
        return;
      }
      if (max - min < 1e-6) max = min + 1;
      const pad = (max - min) * 0.18;
      min -= pad;
      max += pad;

      const x = (t: number) => ((t - tMin) / windowSeconds) * w;
      const y = (v: number) => (1 - (v - min) / (max - min)) * (height - 2) + 1;

      ctx.beginPath();
      let drawing = false;
      for (const s of data) {
        const v = valueRef.current(s);
        if (v === null || !Number.isFinite(v)) {
          drawing = false;
          continue;
        }
        const px = x(s.t);
        const py = y(v);
        if (!drawing) {
          ctx.moveTo(px, py);
          drawing = true;
        } else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      for (let i = data.length - 1; i >= 0; i--) {
        const v = valueRef.current(data[i]);
        if (v !== null && Number.isFinite(v)) {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(x(data[i].t), y(v), 1.7, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
      }
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [store, color, windowSeconds, height]);

  return (
    <div ref={wrapRef} className="w-full">
      {label && (
        <div className="mb-1 font-mono text-[9px] tracking-[0.12em] text-slate-500">
          {label}
        </div>
      )}
      <canvas ref={canvasRef} className="block w-full" />
    </div>
  );
}
