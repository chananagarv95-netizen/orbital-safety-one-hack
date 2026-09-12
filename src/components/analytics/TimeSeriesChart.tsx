"use client";

/**
 * Aerospace-instrumentation time-series chart.
 *
 * Drawn imperatively to canvas from the telemetry ring buffer on its own rAF,
 * so a 60 Hz data stream costs zero React renders. Styling follows the
 * mission palette: near-black ground, hairline grid, thin traces, restrained
 * glow, small mono type.
 *
 * Every series it plots is real simulation output — it has no synthetic or
 * placeholder mode. If a series value is null for a sample (e.g. the estimator
 * has no valid estimate yet) the trace breaks rather than interpolating a
 * value the simulation never produced.
 */

import { useEffect, useRef, useState } from "react";
import type { TelemetryStore, TelemetrySample } from "@/lib/telemetry/useTelemetryHistory";

export interface Series {
  key: string;
  label: string;
  color: string;
  /** Pull the plotted value; return null to break the trace. */
  value: (s: TelemetrySample) => number | null;
  unit: string;
}

export default function TimeSeriesChart({
  store,
  series,
  height = 150,
  windowSeconds = 20,
  zeroLine = false,
  paused = false,
  reduceMotion = false,
}: {
  store: React.RefObject<TelemetryStore>;
  series: Series[];
  height?: number;
  windowSeconds?: number;
  zeroLine?: boolean;
  paused?: boolean;
  reduceMotion?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [readout, setReadout] = useState<Record<string, number | null>>({});
  const hiddenRef = useRef(hidden);
  hiddenRef.current = hidden;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    let lastReadout = 0;

    const draw = () => {
      raf = requestAnimationFrame(draw);
      // Freezing holds the last painted frame for inspection. The engine and
      // the recorder are untouched — only this canvas stops updating.
      if (pausedRef.current) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = wrap.clientWidth;
      const h = height;
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
        canvas.style.width = `${w}px`;
        canvas.style.height = `${h}px`;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const padL = 46;
      const padR = 8;
      const padT = 10;
      const padB = 18;
      const plotW = Math.max(1, w - padL - padR);
      const plotH = Math.max(1, h - padT - padB);

      const all = store.current?.samples ?? [];
      const latest = all.length ? all[all.length - 1].t : 0;
      const tMin = latest - windowSeconds;
      const data = all.filter((s) => s.t >= tMin);

      // ---- vertical range from real data only -------------------------
      let min = Infinity;
      let max = -Infinity;
      for (const s of data) {
        for (const ser of series) {
          if (hiddenRef.current.has(ser.key)) continue;
          const v = ser.value(s);
          if (v === null || !Number.isFinite(v)) continue;
          if (v < min) min = v;
          if (v > max) max = v;
        }
      }
      if (!Number.isFinite(min) || !Number.isFinite(max)) {
        min = 0;
        max = 1;
      }
      if (zeroLine) {
        const m = Math.max(Math.abs(min), Math.abs(max)) || 1;
        min = -m;
        max = m;
      }
      if (max - min < 1e-6) {
        max = min + 1;
      }
      const pad = (max - min) * 0.12;
      min -= pad;
      max += pad;

      const x = (t: number) => padL + ((t - tMin) / windowSeconds) * plotW;
      const y = (v: number) => padT + (1 - (v - min) / (max - min)) * plotH;

      // ---- grid --------------------------------------------------------
      ctx.strokeStyle = "rgba(148,163,184,0.10)";
      ctx.lineWidth = 1;
      ctx.font = "9px ui-monospace, monospace";
      ctx.fillStyle = "rgba(148,163,184,0.55)";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      for (let i = 0; i <= 4; i++) {
        const v = min + ((max - min) * i) / 4;
        const yy = Math.round(y(v)) + 0.5;
        ctx.beginPath();
        ctx.moveTo(padL, yy);
        ctx.lineTo(w - padR, yy);
        ctx.stroke();
        ctx.fillText(v.toFixed(Math.abs(max - min) < 10 ? 2 : 0), padL - 6, yy);
      }
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      for (let i = 0; i <= 4; i++) {
        const xx = Math.round(padL + (plotW * i) / 4) + 0.5;
        ctx.strokeStyle = "rgba(148,163,184,0.07)";
        ctx.beginPath();
        ctx.moveTo(xx, padT);
        ctx.lineTo(xx, padT + plotH);
        ctx.stroke();
        const secsAgo = windowSeconds - (windowSeconds * i) / 4;
        ctx.fillStyle = "rgba(148,163,184,0.45)";
        ctx.fillText(secsAgo === 0 ? "now" : `-${secsAgo.toFixed(0)}s`, xx, padT + plotH + 4);
      }

      if (zeroLine) {
        const yy = Math.round(y(0)) + 0.5;
        ctx.strokeStyle = "rgba(148,163,184,0.28)";
        ctx.beginPath();
        ctx.moveTo(padL, yy);
        ctx.lineTo(w - padR, yy);
        ctx.stroke();
      }

      // ---- disturbance shading, from real flags -----------------------
      ctx.fillStyle = "rgba(251,113,133,0.10)";
      for (const s of data) {
        if (s.occluded) ctx.fillRect(x(s.t), padT, Math.max(1, plotW / windowSeconds / 60), plotH);
      }
      ctx.fillStyle = "rgba(167,139,250,0.10)";
      for (const s of data) {
        if (s.coasting) ctx.fillRect(x(s.t), padT, Math.max(1, plotW / windowSeconds / 60), plotH);
      }

      // ---- traces ------------------------------------------------------
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      for (const ser of series) {
        if (hiddenRef.current.has(ser.key)) continue;
        ctx.beginPath();
        let drawing = false;
        for (const s of data) {
          const v = ser.value(s);
          if (v === null || !Number.isFinite(v)) {
            drawing = false; // genuine gap — do not interpolate
            continue;
          }
          const px = x(s.t);
          const py = y(v);
          if (!drawing) {
            ctx.moveTo(px, py);
            drawing = true;
          } else {
            ctx.lineTo(px, py);
          }
        }
        ctx.strokeStyle = ser.color;
        ctx.lineWidth = 1.4;
        ctx.shadowColor = ser.color;
        ctx.shadowBlur = reduceMotion ? 0 : 5;
        ctx.globalAlpha = 0.95;
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.globalAlpha = 1;

        // leading dot on the newest real sample
        for (let i = data.length - 1; i >= 0; i--) {
          const v = ser.value(data[i]);
          if (v !== null && Number.isFinite(v)) {
            ctx.fillStyle = ser.color;
            ctx.beginPath();
            ctx.arc(x(data[i].t), y(v), 2.1, 0, Math.PI * 2);
            ctx.fill();
            break;
          }
        }
      }

      // throttle the numeric readout to ~6 Hz
      const nowMs = performance.now();
      if (nowMs - lastReadout > 160 && data.length) {
        lastReadout = nowMs;
        const last = data[data.length - 1];
        const next: Record<string, number | null> = {};
        for (const ser of series) next[ser.key] = ser.value(last);
        setReadout(next);
      }
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [store, series, height, windowSeconds, zeroLine, reduceMotion]);

  return (
    <div ref={wrapRef} className="w-full">
      <canvas ref={canvasRef} className="block w-full" />
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
        {series.map((ser) => {
          const off = hidden.has(ser.key);
          const v = readout[ser.key];
          return (
            <button
              key={ser.key}
              onClick={() =>
                setHidden((h) => {
                  const n = new Set(h);
                  if (n.has(ser.key)) n.delete(ser.key);
                  else n.add(ser.key);
                  return n;
                })
              }
              className="group flex items-center gap-1.5 font-mono text-[9px] tracking-[0.1em] transition-opacity active:translate-y-px"
              style={{ opacity: off ? 0.35 : 1 }}
              title={off ? "Show series" : "Hide series"}
            >
              <span
                className="inline-block h-[2px] w-3.5"
                style={{ background: ser.color }}
              />
              <span className="text-slate-400 group-hover:text-slate-200">
                {ser.label}
              </span>
              <span className="tabular-nums text-slate-200">
                {v === null || v === undefined || !Number.isFinite(v)
                  ? "—"
                  : v.toFixed(2)}
              </span>
              <span className="text-slate-500">{ser.unit}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
