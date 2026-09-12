"use client";

/**
 * Analytics — the recorded history of the running loop.
 *
 * Every series below is a field the simulation publishes on its frame, read
 * through the telemetry ring in `useTelemetryHistory`. There is no chart for a
 * quantity the engine does not produce, and where a value is genuinely absent
 * for a frame (no detection, no valid estimate) the sample is `null` and the
 * trace breaks rather than drawing through the gap.
 *
 * The section controls act on the *view* only: FREEZE holds the canvases for
 * inspection while the loop keeps running, and CLEAR discards recorded history
 * so a new window starts from the current instant.
 */

import { useMemo, useState } from "react";
import { Eraser, LineChart, Pause, Play } from "lucide-react";
import TimeSeriesChart, { type Series } from "./TimeSeriesChart";
import StateDisturbanceTimeline from "./StateDisturbanceTimeline";
import { ControlButton } from "@/components/ui/controls";
import type { TelemetryStore } from "@/lib/telemetry/useTelemetryHistory";
import { SENSOR, TRACK } from "@/sim/config";

const WINDOWS = [10, 20, 40, 60];

const C = {
  total: "#34d399",
  az: "#fbbf24",
  el: "#38bdf8",
  cmd: "#fb7185",
  truth: "#f472b6",
  est: "#a78bfa",
  det: "#34d399",
  health: "#67e8f9",
} as const;

export default function AnalyticsDeck({
  store,
  clear,
}: {
  store: React.RefObject<TelemetryStore>;
  clear: () => void;
}) {
  const [windowSeconds, setWindowSeconds] = useState(20);
  const [frozen, setFrozen] = useState(false);

  // Series descriptors are stable: TimeSeriesChart keys its draw effect on the
  // array identity, and rebuilding it every render would restart the canvas
  // loop on every 10 Hz snapshot.
  const errorSeries = useMemo<Series[]>(
    () => [
      {
        key: "total",
        label: "TOTAL",
        color: C.total,
        unit: "mdeg",
        value: (s) => (Number.isFinite(s.totalErr_mdeg) ? s.totalErr_mdeg : null),
      },
      { key: "az", label: "AZ", color: C.az, unit: "mdeg", value: (s) => s.azErr_mdeg },
      { key: "el", label: "EL", color: C.el, unit: "mdeg", value: (s) => s.elErr_mdeg },
    ],
    [],
  );

  const gimbalSeries = useMemo<Series[]>(
    () => [
      {
        key: "cmdAz",
        label: "AZ CMD",
        color: C.cmd,
        unit: "°/s",
        value: (s) => s.cmdAzRate_mdeg / 1000,
      },
      {
        key: "actAz",
        label: "AZ ACTUAL",
        color: C.az,
        unit: "°/s",
        value: (s) => s.gimbalAzRate_mdeg / 1000,
      },
      {
        key: "cmdEl",
        label: "EL CMD",
        color: "#7dd3fc",
        unit: "°/s",
        value: (s) => s.cmdElRate_mdeg / 1000,
      },
      {
        key: "actEl",
        label: "EL ACTUAL",
        color: C.el,
        unit: "°/s",
        value: (s) => s.gimbalElRate_mdeg / 1000,
      },
    ],
    [],
  );

  const centroidUSeries = useMemo<Series[]>(
    () => [
      { key: "detU", label: "DETECTED u", color: C.det, unit: "px", value: (s) => s.detU },
      { key: "truthU", label: "TRUTH u", color: C.truth, unit: "px", value: (s) => s.truthU },
      { key: "estU", label: "ESTIMATE u", color: C.est, unit: "px", value: (s) => s.estU },
    ],
    [],
  );

  const centroidVSeries = useMemo<Series[]>(
    () => [
      { key: "detV", label: "DETECTED v", color: C.det, unit: "px", value: (s) => s.detV },
      { key: "truthV", label: "TRUTH v", color: C.truth, unit: "px", value: (s) => s.truthV },
      { key: "estV", label: "ESTIMATE v", color: C.est, unit: "px", value: (s) => s.estV },
    ],
    [],
  );

  const healthSeries = useMemo<Series[]>(
    () => [
      { key: "health", label: "DERIVED HEALTH", color: C.health, unit: "", value: (s) => s.health },
      { key: "quality", label: "ENGINE QUALITY", color: C.total, unit: "", value: (s) => s.quality },
      { key: "snr", label: "DETECTION SNR", color: C.az, unit: "dB", value: (s) => s.snrDb },
    ],
    [],
  );

  return (
    <div className="space-y-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <LineChart className="text-cyan-300" size={16} />
          <div>
            <div className="font-orbitron text-sm font-semibold text-star-white">
              Analytics
            </div>
            <p className="text-[11px] text-star-white/40">
              Rolling history of the running loop — every trace is engine output
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex overflow-hidden rounded border border-white/10">
            {WINDOWS.map((w) => (
              <button
                key={w}
                onClick={() => setWindowSeconds(w)}
                aria-pressed={windowSeconds === w}
                className={`px-2.5 py-1.5 font-mono text-[11px] transition-colors duration-150 ${
                  windowSeconds === w
                    ? "bg-cyan-300/14 text-cyan-200"
                    : "text-slate-400 hover:bg-white/5"
                }`}
              >
                {w}s
              </button>
            ))}
          </div>
          <ControlButton
            size="sm"
            variant={frozen ? "warn" : "ghost"}
            icon={frozen ? <Play size={12} /> : <Pause size={12} />}
            onClick={() => setFrozen((f) => !f)}
            title={
              frozen
                ? "Resume chart updates. The loop never stopped."
                : "Freeze the charts for inspection. The loop keeps running."
            }
          >
            {frozen ? "RESUME CHARTS" : "FREEZE CHARTS"}
          </ControlButton>
          <ControlButton
            size="sm"
            icon={<Eraser size={12} />}
            onClick={clear}
            title="Discard the recorded history and start a new window"
          >
            CLEAR HISTORY
          </ControlButton>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <ChartCard
          index="01"
          title="Tracking Error"
          source="track.totalErr_mdeg · estimate.azErr_mdeg · estimate.elErr_mdeg"
          note={`Total is a magnitude; AZ and EL are signed components. Lock is entered below ${(TRACK.lockEnter * 1000).toFixed(0)} mdeg and released above ${(TRACK.lockExit * 1000).toFixed(0)} mdeg. Tinted columns are real occlusion and coasting intervals.`}
        >
          <TimeSeriesChart
            store={store}
            series={errorSeries}
            windowSeconds={windowSeconds}
            paused={frozen}
            height={168}
          />
        </ChartCard>

        <ChartCard
          index="02"
          title="Gimbal Response"
          source="control.azCmdRate_mdeg · camera.azRate_mdeg (and the elevation pair)"
          note="Commanded rate against the rate the actuator actually delivered. The gap between them is the gimbal's first-order lag; a flat-topped command is rate saturation."
        >
          <TimeSeriesChart
            store={store}
            series={gimbalSeries}
            windowSeconds={windowSeconds}
            zeroLine
            paused={frozen}
            height={168}
          />
        </ChartCard>

        <ChartCard
          index="03"
          title="Centroid — column (u)"
          source="detection.u · truth.u · estimate projected to pixels"
          note={`Sensor column, 0–${SENSOR.width} px. The truth trace is an overlay computed after the fact — the detector never receives it. Gaps in the detected trace are frames with no detection at all.`}
        >
          <TimeSeriesChart
            store={store}
            series={centroidUSeries}
            windowSeconds={windowSeconds}
            paused={frozen}
            height={150}
          />
        </ChartCard>

        <ChartCard
          index="04"
          title="Centroid — row (v)"
          source="detection.v · truth.v · estimate projected to pixels"
          note={`Sensor row, 0–${SENSOR.height} px. Detected-versus-truth separation here is the detector's real centroid residual.`}
        >
          <TimeSeriesChart
            store={store}
            series={centroidVSeries}
            windowSeconds={windowSeconds}
            paused={frozen}
            height={150}
          />
        </ChartCard>

        <ChartCard
          index="05"
          title="Tracking Health"
          source="derived health · track.quality · detection.snrDb"
          note="Derived health is an explicit combination of loop signals — see the Tracking Health panel for the drivers behind the current value. Engine quality and detection SNR are plotted beside it so the derivation can be checked against its inputs."
        >
          <TimeSeriesChart
            store={store}
            series={healthSeries}
            windowSeconds={windowSeconds}
            paused={frozen}
            height={150}
          />
        </ChartCard>

        <ChartCard
          index="06"
          title={<>State &amp; Disturbance Timeline</>}
          source="track.state · disturbance.* · estimate.coasting · control.azSat/elSat"
          note="The five real state-machine states as a band, independent condition flags as ribbons, and injected disturbance intensity beneath them."
        >
          <StateDisturbanceTimeline
            store={store}
            windowSeconds={windowSeconds}
            paused={frozen}
          />
        </ChartCard>
      </div>
    </div>
  );
}

function ChartCard({
  index,
  title,
  source,
  note,
  children,
}: {
  index: string;
  title: React.ReactNode;
  source: string;
  note: string;
  children: React.ReactNode;
}) {
  return (
    <section className="console-panel p-3.5">
      <header className="mb-2.5">
        <h3 className="flex items-center gap-2 font-orbitron text-[12px] font-semibold tracking-wide text-star-white">
          <span className="font-mono text-[10px] text-cyan-300/60">{index}</span>
          <span>{title}</span>
        </h3>
        <p className="mt-1 truncate font-mono text-[9.5px] text-star-white/35" title={source}>
          {source}
        </p>
      </header>
      {children}
      <p className="mt-2 border-t border-white/6 pt-2 text-[10px] leading-relaxed text-star-white/35">
        {note}
      </p>
    </section>
  );
}
