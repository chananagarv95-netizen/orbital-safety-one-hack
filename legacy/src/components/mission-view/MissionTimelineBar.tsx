"use client";

/**
 * Mission timeline.
 *
 * This slot previously held four decorative markers at fixed percentages and a
 * "NEXT EVENT" caption that was not connected to anything. Both are replaced
 * here by the real record: the bar spans the last `windowSeconds` of
 * simulation time, and every marker is a genuine transition captured by
 * `useTelemetryHistory` — a tracking-state change or a disturbance onset, at
 * the simulation time it actually occurred.
 *
 * The right-hand caption reports the most recent real event. When the scripted
 * demo is running it reports the demo's current phase label instead, because
 * that is a real scheduled step the engine is about to execute.
 */

import { useEffect, useRef, useState } from "react";
import type { TelemetryStore, TimelineEvent } from "@/lib/telemetry/useTelemetryHistory";

const KIND_COLOR: Record<TimelineEvent["kind"], string> = {
  state: "#67e8f9",
  condition: "#fbbf24",
};

export default function MissionTimelineBar({
  store,
  windowSeconds = 60,
  running,
  scriptRunning,
  scriptLabel,
}: {
  store: React.RefObject<TelemetryStore>;
  windowSeconds?: number;
  running: boolean;
  scriptRunning: boolean;
  scriptLabel: string;
}) {
  const [view, setView] = useState<{
    now: number;
    events: TimelineEvent[];
    latest: TimelineEvent | null;
  }>({ now: 0, events: [], latest: null });

  // The bar only needs to move at reading speed; sampling the ring at 5 Hz
  // keeps it off the simulation's frame budget entirely.
  useEffect(() => {
    const id = setInterval(() => {
      const s = store.current;
      if (!s || s.samples.length === 0) return;
      const now = s.samples[s.samples.length - 1].t;
      const events = s.events.filter((e) => e.t >= now - windowSeconds);
      setView({
        now,
        events,
        latest: s.events.length ? s.events[s.events.length - 1] : null,
      });
    }, 200);
    return () => clearInterval(id);
  }, [store, windowSeconds]);

  const tMin = Math.max(0, view.now - windowSeconds);
  const span = Math.max(1, view.now - tMin);
  const trackRef = useRef<HTMLDivElement>(null);

  return (
    <>
      <div className="w-28 shrink-0 font-mono text-[11px] text-slate-400">
        TIMELINE
        <div className={`mt-1 ${running ? "text-emerald-300" : "text-amber-300"}`}>
          {running ? "REAL-TIME" : "HOLD"}
        </div>
      </div>

      <div className="min-w-0 flex-1">
        <div ref={trackRef} className="relative h-px w-full bg-cyan-400/25">
          {view.events.map((e, i) => {
            const left = ((e.t - tMin) / span) * 100;
            if (left < 0 || left > 100) return null;
            return (
              <span
                key={`${e.t}-${e.label}-${i}`}
                title={`t=${e.t.toFixed(2)} s · ${e.label}${e.detail ? ` (${e.detail})` : ""}`}
                className="absolute top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full transition-transform duration-150 hover:scale-150"
                style={{ left: `${left}%`, background: KIND_COLOR[e.kind] }}
              />
            );
          })}
          <span
            className="absolute top-1/2 h-3 w-[2px] -translate-y-1/2 bg-cyan-200"
            style={{ left: "100%" }}
            title="now"
          />
        </div>
        <div className="mt-2 flex justify-between font-mono text-[9px] text-slate-600">
          <span>t−{windowSeconds}s</span>
          <span className="text-slate-400">
            SIM CLOCK {view.now.toFixed(1)} s
          </span>
          <span>now</span>
        </div>
      </div>

      <div className="w-[230px] shrink-0 border-l border-white/10 pl-5 font-mono text-[11px] text-slate-400">
        {scriptRunning ? "DEMO PHASE" : "LAST EVENT"}
        <div className="mt-1 truncate text-cyan-200" title={scriptRunning ? scriptLabel : view.latest?.label}>
          {scriptRunning
            ? scriptLabel || "running"
            : view.latest
              ? `${view.latest.label} @ ${view.latest.t.toFixed(1)}s`
              : "none recorded"}
        </div>
      </div>
    </>
  );
}
