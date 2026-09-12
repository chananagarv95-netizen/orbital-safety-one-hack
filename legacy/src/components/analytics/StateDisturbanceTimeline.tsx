"use client";

/**
 * State and disturbance timeline.
 *
 * Three lanes on one time axis, all from the telemetry ring:
 *
 *   1. the primary tracking state as a colour band — the five real states the
 *      state machine produces, and nothing else;
 *   2. condition ribbons, each driven by its own independent flag, so a
 *      condition can be read apart from the state it coincides with;
 *   3. the injected disturbance intensities and the decaying gust magnitude.
 *
 * Read together they answer "what was happening to the loop, and what did the
 * loop do about it" without needing another panel.
 */

import { useEffect, useRef, useState } from "react";
import type { TelemetryStore, TelemetrySample } from "@/lib/telemetry/useTelemetryHistory";
import { STATE_TONE, TRACK_STATES } from "@/lib/telemetry/selectors";

const RIBBONS: {
  label: string;
  color: string;
  test: (s: TelemetrySample) => boolean;
}[] = [
  { label: "DETECTED", color: "#34d399", test: (s) => s.detected },
  { label: "COASTING", color: "#a78bfa", test: (s) => s.coasting },
  { label: "OCCLUDED", color: "#fb7185", test: (s) => s.occluded },
  { label: "GLINT", color: "#fde047", test: (s) => s.glint },
  { label: "RATE SAT", color: "#f59e0b", test: (s) => s.saturated },
];

const PAD_L = 62;
const PAD_R = 10;
const PAD_T = 8;
const PAD_B = 18;
const STATE_H = 16;
const RIBBON_H = 8;
const RIBBON_GAP = 3;

/** Gust full-scale for the shared 0..1 lane, in mdeg. */
const GUST_FULL_SCALE = 600;

export default function StateDisturbanceTimeline({
  store,
  height = 190,
  windowSeconds = 30,
  paused = false,
}: {
  store: React.RefObject<TelemetryStore>;
  height?: number;
  windowSeconds?: number;
  paused?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const hoverRef = useRef<{ x: number } | null>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const [readout, setReadout] = useState<string>("");

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    let skip = 0;
    let lastReadout = 0;

    const draw = () => {
      raf = requestAnimationFrame(draw);
      if (pausedRef.current) return;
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
      ctx.font = "9px ui-monospace, monospace";
      if (all.length < 2) {
        ctx.fillStyle = "rgba(148,163,184,0.5)";
        ctx.textBaseline = "middle";
        ctx.fillText("awaiting telemetry", PAD_L, height / 2);
        return;
      }

      const latest = all[all.length - 1].t;
      const tMin = latest - windowSeconds;
      const data = all.filter((s) => s.t >= tMin);
      const plotW = Math.max(1, w - PAD_L - PAD_R);
      const x = (t: number) => PAD_L + ((t - tMin) / windowSeconds) * plotW;
      // One sample is one physics step; give each band at least a pixel.
      const bandW = Math.max(1, plotW / (windowSeconds * 60));

      ctx.textAlign = "right";
      ctx.textBaseline = "middle";

      // ---- lane 1: primary tracking state ---------------------------------
      for (const s of data) {
        ctx.fillStyle = STATE_TONE[s.state].color;
        ctx.globalAlpha = 0.72;
        ctx.fillRect(x(s.t), PAD_T, bandW, STATE_H);
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = "rgba(148,163,184,0.18)";
      ctx.lineWidth = 1;
      ctx.strokeRect(PAD_L + 0.5, PAD_T + 0.5, plotW - 1, STATE_H - 1);
      ctx.fillStyle = "rgba(148,163,184,0.6)";
      ctx.fillText("STATE", PAD_L - 6, PAD_T + STATE_H / 2);

      // ---- lane 2: condition ribbons --------------------------------------
      let y = PAD_T + STATE_H + 6;
      for (const r of RIBBONS) {
        ctx.fillStyle = "rgba(255,255,255,0.035)";
        ctx.fillRect(PAD_L, y, plotW, RIBBON_H);
        ctx.fillStyle = r.color;
        for (const s of data) {
          if (!r.test(s)) continue;
          ctx.fillRect(x(s.t), y, bandW, RIBBON_H);
        }
        ctx.fillStyle = "rgba(148,163,184,0.6)";
        ctx.fillText(r.label, PAD_L - 6, y + RIBBON_H / 2);
        y += RIBBON_H + RIBBON_GAP;
      }

      // ---- lane 3: disturbance intensities --------------------------------
      const distTop = y + 5;
      const distH = Math.max(18, height - PAD_B - distTop);
      ctx.strokeStyle = "rgba(148,163,184,0.12)";
      ctx.strokeRect(PAD_L + 0.5, distTop + 0.5, plotW - 1, distH - 1);
      const yy = (v: number) => distTop + distH - Math.max(0, Math.min(1, v)) * distH;

      const trace = (get: (s: TelemetrySample) => number, color: string) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        let drawing = false;
        for (const s of data) {
          const v = get(s);
          if (!Number.isFinite(v)) {
            drawing = false;
            continue;
          }
          const px = x(s.t);
          const py = yy(v);
          if (!drawing) {
            ctx.moveTo(px, py);
            drawing = true;
          } else ctx.lineTo(px, py);
        }
        ctx.stroke();
      };
      trace((s) => s.vibration, "#f59e0b");
      trace((s) => s.turbulence, "#38bdf8");
      trace((s) => s.gust / GUST_FULL_SCALE, "#fb923c");

      ctx.fillStyle = "rgba(148,163,184,0.5)";
      ctx.fillText("DISTURBANCE", PAD_L - 6, distTop + distH / 2);
      ctx.textAlign = "left";
      ctx.fillText("1.0", PAD_L + 3, distTop + 6);
      ctx.fillText("0", PAD_L + 3, distTop + distH - 6);

      // ---- time axis -------------------------------------------------------
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      for (let i = 0; i <= 4; i++) {
        const px = PAD_L + (plotW * i) / 4;
        const secsAgo = windowSeconds - (windowSeconds * i) / 4;
        ctx.fillStyle = "rgba(148,163,184,0.45)";
        ctx.fillText(secsAgo === 0 ? "now" : `-${secsAgo.toFixed(0)}s`, px, height - PAD_B + 3);
      }

      // ---- hover -----------------------------------------------------------
      const hv = hoverRef.current;
      if (hv && hv.x >= PAD_L && hv.x <= w - PAD_R) {
        const tHover = tMin + ((hv.x - PAD_L) / plotW) * windowSeconds;
        let best: TelemetrySample | null = null;
        let bestD = Infinity;
        for (const s of data) {
          const d = Math.abs(s.t - tHover);
          if (d < bestD) {
            bestD = d;
            best = s;
          }
        }
        ctx.strokeStyle = "rgba(226,242,255,0.35)";
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(hv.x, PAD_T);
        ctx.lineTo(hv.x, height - PAD_B);
        ctx.stroke();
        ctx.setLineDash([]);

        const now = performance.now();
        if (best && now - lastReadout > 120) {
          lastReadout = now;
          const conds = RIBBONS.filter((r) => r.test(best!) && r.label !== "DETECTED")
            .map((r) => r.label)
            .join(" / ");
          setReadout(
            `t ${best.t.toFixed(2)} s · ${best.state}${conds ? " / " + conds : ""} · ` +
              `vib ${best.vibration.toFixed(2)} · turb ${best.turbulence.toFixed(2)} · ` +
              `gust ${best.gust.toFixed(0)} mdeg · scint ${best.scintillation.toFixed(2)}`,
          );
        }
      }
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [store, height, windowSeconds]);

  return (
    <div ref={wrapRef} className="w-full">
      <canvas
        ref={canvasRef}
        className="block w-full"
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          hoverRef.current = { x: e.clientX - r.left };
        }}
        onMouseLeave={() => {
          hoverRef.current = null;
          setReadout("");
        }}
      />
      <div className="mt-1.5 min-h-[14px] font-mono text-[9.5px] text-slate-400">
        {readout || "hover the timeline for the exact state and disturbance at a moment"}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 font-mono text-[9px] text-slate-500">
        {TRACK_STATES.map((s) => (
          <span key={s} className="flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-2.5 rounded-sm"
              style={{ background: STATE_TONE[s].color, opacity: 0.75 }}
            />
            {s}
          </span>
        ))}
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-[2px] w-3.5" style={{ background: "#f59e0b" }} />
          vibration
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-[2px] w-3.5" style={{ background: "#38bdf8" }} />
          turbulence
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-[2px] w-3.5" style={{ background: "#fb923c" }} />
          gust / {GUST_FULL_SCALE} mdeg
        </span>
      </div>
    </div>
  );
}
