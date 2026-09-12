"use client";

/**
 * Mission Control — the engineering surface.
 *
 * Ordered by operational priority: what the sensor sees, what was found in it,
 * what the loop concluded, how healthy that conclusion is, how far off it is,
 * what the estimator and gimbal did about it, what was being done to it, how
 * it recovered, and only then the recorded history and validation.
 *
 * Everything on this page is produced by the in-browser closed-loop tracking
 * engine and read from the frame it emitted. There is no network dependency:
 * the page works with no backend running, on a clean load.
 */

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Clock, Crosshair, Info } from "lucide-react";
import { useTrackingSim } from "@/hooks/useTrackingSim";
import { useTelemetryHistory } from "@/lib/telemetry/useTelemetryHistory";
import CameraView from "@/components/mission/CameraView";
import WorldView from "@/components/mission/WorldView";
import TrackingStats from "@/components/mission/TrackingStats";
import MissionControls from "@/components/mission/MissionControls";
import FailureInjectionPanel from "@/components/mission/FailureInjectionPanel";
import AutonomySupervisorPanel from "@/components/mission/AutonomySupervisorPanel";
import TrackingHealthPanel from "@/components/mission/TrackingHealthPanel";
import ErrorDriversPanel from "@/components/mission/ErrorDriversPanel";
import ValidationLabPanel from "@/components/mission/ValidationLabPanel";
import SimConfigPanel from "@/components/mission/SimConfigPanel";
import AnalyticsDeck from "@/components/analytics/AnalyticsDeck";
import {
  LockQualityMeter,
  StateBadge,
  StateExplainer,
} from "@/components/mission/LockQualityMeter";
import { secondaryConditions } from "@/lib/telemetry/selectors";
import { IFOV_DEG, SENSOR, TRACK } from "@/sim/config";
import { DEG_TO_URAD } from "@/sim/mathx";

export default function MissionControlPage() {
  const { engine, snapshot, register, controls } = useTrackingSim();
  const { store, clear } = useTelemetryHistory(register);
  const { frame } = snapshot;
  const [clock, setClock] = useState("");

  useEffect(() => {
    const tick = () =>
      setClock(
        new Date().toLocaleTimeString("en-IN", {
          timeZone: "Asia/Kolkata",
          hour12: false,
        }) + " IST",
      );
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  /**
   * `/dashboard?demo=1` starts the engine's own scripted stress sequence on
   * arrival, so the Mission page's "run the scripted demo" link lands on a
   * console that is already running it. `window.location` is read rather than
   * `useSearchParams` so the page needs no Suspense boundary.
   */
  const demoStartedRef = useRef(false);
  useEffect(() => {
    if (demoStartedRef.current) return;
    demoStartedRef.current = true;
    if (new URLSearchParams(window.location.search).get("demo") === "1") {
      controls.runDemo();
    }
  }, [controls]);

  const state = frame?.track.state ?? "IDLE";
  const alert = frame?.alert ?? null;
  const conditions = secondaryConditions(frame);

  return (
    <div className="relative z-10 mx-auto max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8">
      {/* ------------------------------------------------------------ header */}
      <header className="mb-5 flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div className="flex items-start gap-3">
          <Crosshair className="mt-1 shrink-0 text-plasma-blue" size={26} />
          <div>
            <h1 className="font-orbitron text-2xl font-bold leading-tight text-star-white">
              FSOC Mission Control
            </h1>
            <p className="mt-1 text-xs text-star-white/50">
              Vision-based coarse alignment · closed-loop virtual camera tracking ·
              SIH26169
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="rounded border border-signal-gold/30 bg-signal-gold/8 px-2.5 py-1.5 font-mono text-[10px] tracking-[0.13em] text-signal-gold">
            SIMULATION — NOT HARDWARE VALIDATED
          </span>
          <StateBadge state={state} />
          {conditions.map((c) => (
            <span
              key={c.id}
              className="rounded border px-2 py-1.5 font-mono text-[9.5px] tracking-[0.12em]"
              style={{ color: c.color, borderColor: `${c.color}55`, background: `${c.color}12` }}
              title="A condition signal, reported alongside the primary state — not a state of its own."
            >
              {c.label}
            </span>
          ))}
          <div className="flex items-center gap-2 rounded-md border border-white/8 bg-black/30 px-3 py-2">
            <Clock className="text-star-white/40" size={14} />
            <span className="font-mono text-xs tabular-nums text-star-white/70">
              {clock}
            </span>
          </div>
        </div>
      </header>

      {alert && (
        <div
          className={`mb-5 flex items-start gap-3 rounded-lg border px-4 py-3 ${
            alert.severity === "CRITICAL"
              ? "border-alert-red/40 bg-alert-red/8"
              : alert.severity === "HIGH"
                ? "border-warn-amber/40 bg-warn-amber/8"
                : "border-signal-gold/35 bg-signal-gold/8"
          }`}
        >
          <AlertTriangle
            size={17}
            className={`mt-0.5 shrink-0 ${
              alert.severity === "CRITICAL"
                ? "text-alert-red"
                : alert.severity === "HIGH"
                  ? "text-warn-amber"
                  : "text-signal-gold"
            }`}
          />
          <div className="min-w-0">
            <p className="text-sm text-star-white/90">{alert.message}</p>
            <p className="mt-0.5 text-xs text-star-white/50">{alert.action}</p>
          </div>
        </div>
      )}

      {/* ------------------- 1 synthetic camera · 2 detection · 3 state ----- */}
      <div className="mb-5 grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Panel
          index="01"
          title="Synthetic Camera"
          right={`${SENSOR.width}×${SENSOR.height} · ${SENSOR.fovX}°×${SENSOR.fovY}° · ${(IFOV_DEG * 1000).toFixed(1)} mdeg/px`}
          className="xl:col-span-8"
        >
          <CameraView register={register} engine={engine} />
          <p className="mt-3 border-t border-white/6 pt-3 text-[11px] leading-relaxed text-star-white/40">
            These are the exact pixels the detector consumed this frame —
            <span className="code mx-1">engine.synth.gray</span>— not a second,
            prettier rendering. The detector receives the image and the Kalman
            gate only; it is never given the beacon&apos;s true position. The red
            truth marker is drawn afterwards, for verification.
          </p>
        </Panel>

        <div className="flex flex-col gap-5 xl:col-span-4">
          <Panel index="03" title="Tracking State" right="state machine">
            <div className="flex flex-col items-center">
              <LockQualityMeter quality={frame?.track.quality ?? 0} state={state} />
              <div className="mt-3 w-full border-t border-white/6 pt-3">
                <StateExplainer state={state} />
              </div>
              <div className="mt-3 w-full">
                <div className="mb-1.5 font-mono text-[9px] tracking-[0.14em] text-star-white/30">
                  CONDITIONS ASSERTED
                </div>
                {conditions.length === 0 ? (
                  <div className="font-mono text-[10px] text-star-white/25">
                    none
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {conditions.map((c) => (
                      <span
                        key={c.id}
                        className="rounded border px-1.5 py-1 font-mono text-[9.5px]"
                        style={{ color: c.color, borderColor: `${c.color}55` }}
                      >
                        {c.label}
                        {c.level !== null ? ` ${c.level.toFixed(2)}` : ""}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <div className="mt-3 grid w-full grid-cols-2 gap-3 text-center">
                <MiniStat
                  label="LOCK THRESHOLD"
                  value={`${(TRACK.lockEnter * 1000).toFixed(0)} mdeg`}
                  sub={`${(TRACK.lockEnter * DEG_TO_URAD).toFixed(0)} µrad`}
                />
                <MiniStat
                  label="COAST LIMIT"
                  value={`${TRACK.maxCoast.toFixed(1)} s`}
                  sub="before search"
                />
              </div>
            </div>
          </Panel>

          <Panel title="Loop Control" right="transport">
            <MissionControls
              running={snapshot.running}
              trajectory={snapshot.trajectory}
              scriptRunning={snapshot.scriptRunning}
              scriptLabel={snapshot.scriptLabel}
              handlers={controls}
            />
          </Panel>
        </div>
      </div>

      {/* ------------------------- 4 health · 5 pointing error · 6 estimation */}
      <div className="mb-5 grid grid-cols-1 gap-5 lg:grid-cols-2 xl:grid-cols-12">
        <Panel
          index="04"
          title="Tracking Health"
          right="derived — see drivers"
          className="xl:col-span-4"
        >
          <TrackingHealthPanel frame={frame} settings={snapshot.settings} />
        </Panel>

        <Panel
          index="05"
          title="Pointing Error Drivers"
          right="not a fabricated error budget"
          className="xl:col-span-4"
        >
          <ErrorDriversPanel frame={frame} settings={snapshot.settings} />
        </Panel>

        <Panel
          index="06"
          title="Virtual Environment"
          right="world frame"
          className="xl:col-span-4"
        >
          <WorldView register={register} />
          <p className="mt-3 text-[11px] text-star-white/40">
            The field-of-view box is the camera. Watch it chase the red beacon
            track — that motion is the controller output, not an animation.
          </p>
        </Panel>
      </div>

      {/* ------------------------------- 7 gimbal / estimation full telemetry */}
      <Panel
        index="07"
        title="Estimation and Gimbal Telemetry"
        right="all values measured from the running loop"
        className="mb-5"
      >
        <div className="-mx-4 -mb-4 overflow-x-auto">
          <div className="min-w-[640px]">
            <TrackingStats frame={frame} />
          </div>
        </div>
      </Panel>

      {/* ------------------------- 8 disturbances · 9 autonomous recovery ---- */}
      <div className="mb-5 grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Panel
          index="08"
          title="Failure Injection"
          right="writes into the real disturbance model"
          className="xl:col-span-5"
        >
          <FailureInjectionPanel
            frame={frame}
            settings={snapshot.settings}
            feedForward={snapshot.feedForward}
            onChange={controls.setDisturbance}
            onGust={controls.triggerGust}
            onFeedForward={controls.setFeedForward}
          />
        </Panel>

        <Panel
          index="09"
          title="Autonomous Failure / Recovery"
          right="derived from real loop signals"
          className="xl:col-span-7"
        >
          <AutonomySupervisorPanel
            frame={frame}
            settings={snapshot.settings}
            scriptRunning={snapshot.scriptRunning}
            scriptLabel={snapshot.scriptLabel}
            onRunDemo={controls.runDemo}
            onStopDemo={controls.stopScript}
          />
        </Panel>
      </div>

      {/* ------------------------------------------------------ 10 analytics */}
      <section className="glass-panel mb-5 rounded-xl p-4">
        <AnalyticsDeck store={store} clear={clear} />
      </section>

      {/* -------------------------------------- validation + configuration */}
      <div className="mb-5 grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Panel
          title="Monte Carlo Validation Lab"
          right="browser-run trials over the validated engine"
          className="xl:col-span-7"
        >
          <ValidationLabPanel />
        </Panel>
        <Panel
          title="Simulation Configuration"
          right="parameters, not telemetry"
          className="xl:col-span-5"
        >
          <SimConfigPanel />
        </Panel>
      </div>

      <footer className="mt-6 flex items-start gap-2.5 border-t border-white/6 pt-4 text-[11px] leading-relaxed text-star-white/35">
        <Info size={14} className="mt-0.5 shrink-0" />
        <p>
          All angular quantities are simulation units produced by the virtual
          camera model described on the{" "}
          <a
            href="/research"
            className="text-plasma-blue/70 underline hover:text-plasma-blue"
          >
            methodology page
          </a>
          . They are not calibrated against, or validated on, physical FSOC
          hardware. The simulation runs entirely in this browser tab; no backend
          service is contacted.
        </p>
      </footer>
    </div>
  );
}

function Panel({
  index,
  title,
  right,
  className = "",
  children,
}: {
  index?: string;
  title: string;
  right?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={`glass-panel rounded-xl p-4 ${className}`}>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="flex items-center gap-2 font-orbitron text-sm font-semibold tracking-wide text-star-white">
          {index && (
            <span className="font-mono text-[10px] text-cyan-300/55">{index}</span>
          )}
          <span>{title}</span>
        </h2>
        {right && (
          <span className="shrink-0 text-right font-mono text-[10px] text-star-white/35">
            {right}
          </span>
        )}
      </div>
      {children}
    </section>
  );
}

function MiniStat({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <div className="rounded-md border border-white/6 py-2">
      <div className="text-[9px] tracking-[0.12em] text-star-white/35">{label}</div>
      <div className="mt-0.5 font-mono text-sm text-star-white/85">{value}</div>
      <div className="text-[9px] text-star-white/30">{sub}</div>
    </div>
  );
}
