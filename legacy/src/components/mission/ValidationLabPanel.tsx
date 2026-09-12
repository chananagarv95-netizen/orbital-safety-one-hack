"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BarChart3, Play, Square } from "lucide-react";
import { RESULTS } from "@/sim/results.generated";
import {
  DEMO_TRIALS,
  runValidationTrial,
  summariseValidation,
  type ValidationSummary,
  type ValidationTrialResult,
} from "@/lib/telemetry/validationHarness";
import { ControlButton } from "@/components/ui/controls";

const n = (value: number | null | undefined, digits = 1) =>
  value === null || value === undefined || !Number.isFinite(value) ? "—" : value.toFixed(digits);

export default function ValidationLabPanel() {
  const [summary, setSummary] = useState<ValidationSummary | null>(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);

  const generated = useMemo(() => {
    const successful = RESULTS.filter((result) => result.finalState === "TRACKING").length;
    const sortedLock = RESULTS
      .map((result) => result.timeToFirstLock)
      .filter((value): value is number => value !== null && Number.isFinite(value))
      .sort((a, b) => a - b);
    return {
      count: RESULTS.length,
      success: (100 * successful) / RESULTS.length,
      medianLock: sortedLock.length ? sortedLock[Math.floor(sortedLock.length / 2)] : null,
      worst: RESULTS.reduce((max, result) => (result.peak_mdeg > max.peak_mdeg ? result : max), RESULTS[0]),
    };
  }, []);

  /**
   * Trials run one per animation frame rather than in a single synchronous
   * burst. Each trial is a full headless engine run (~1,800 steps of real
   * image formation, detection, estimation and control), so twelve of them
   * back-to-back would lock the tab for several seconds. Yielding between them
   * keeps the console responsive and lets the progress bar be truthful about
   * how far through the suite it is.
   */
  const cancelRef = useRef(false);

  useEffect(() => () => {
    cancelRef.current = true;
  }, []);

  const run = () => {
    if (running) {
      cancelRef.current = true;
      return;
    }
    cancelRef.current = false;
    setRunning(true);
    setSummary(null);
    setProgress(0);
    const collected: ValidationTrialResult[] = [];

    const step = (index: number) => {
      if (cancelRef.current) {
        setRunning(false);
        if (collected.length) setSummary(summariseValidation(collected));
        return;
      }
      if (index >= DEMO_TRIALS.length) {
        setSummary(summariseValidation(collected));
        setProgress(DEMO_TRIALS.length);
        setRunning(false);
        return;
      }
      collected.push(runValidationTrial(DEMO_TRIALS[index]));
      setProgress(index + 1);
      requestAnimationFrame(() => step(index + 1));
    };

    requestAnimationFrame(() => step(0));
  };

  const active = summary;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Metric label="GENERATED MATRIX" value={generated.count} sub="checked scenarios" />
        <Metric label="TRACKING FINAL" value={`${n(generated.success)}%`} sub="generated file" />
        <Metric label="MEDIAN LOCK" value={n(generated.medianLock, 2)} sub="s, generated" />
        <Metric label="WORST PEAK" value={n(generated.worst.peak_mdeg, 0)} sub={generated.worst.name} />
      </div>

      <div className="rounded-md border border-white/8 bg-black/25 p-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[10px] font-mono text-star-white/35">
              <BarChart3 size={14} />
              MONTE CARLO DEMO HARNESS
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-star-white/45">
              Runs {DEMO_TRIALS.length} real headless engine trials with varied trajectories and disturbances.
            </p>
          </div>
          <ControlButton
            onClick={run}
            variant={running ? "danger" : "primary"}
            icon={running ? <Square size={13} /> : <Play size={13} />}
            title={
              running
                ? "Stop after the current trial and summarise what has completed"
                : `Run ${DEMO_TRIALS.length} headless engine trials in this browser`
            }
          >
            {running ? `Stop (${progress}/${DEMO_TRIALS.length})` : "Run Trials"}
          </ControlButton>
        </div>
        {running && (
          <div className="mt-3">
            <div className="h-1 overflow-hidden rounded-full bg-white/8">
              <div
                className="h-full rounded-full bg-cyan-300/80 transition-[width] duration-200 ease-out"
                style={{ width: `${(progress / DEMO_TRIALS.length) * 100}%` }}
              />
            </div>
            <div className="mt-1.5 font-mono text-[10px] text-star-white/40">
              trial {Math.min(progress + 1, DEMO_TRIALS.length)} of {DEMO_TRIALS.length}
              {DEMO_TRIALS[Math.min(progress, DEMO_TRIALS.length - 1)]
                ? ` · ${DEMO_TRIALS[Math.min(progress, DEMO_TRIALS.length - 1)].name}`
                : ""}
            </div>
          </div>
        )}
      </div>

      {active && (
        <>
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
            <Metric label="TRIALS RUN" value={active.trialCount} sub="this browser" />
            <Metric label="ACQUISITION" value={`${n(active.acquisitionSuccess)}%`} sub="time-to-lock exists" />
            <Metric label="RECOVERY" value={`${n(active.recoverySuccess)}%`} sub="final TRACKING" />
            <Metric label="P95 RMS" value={n(active.p95Rms_mdeg)} sub="mdeg" />
            <Metric label="P95 PEAK" value={n(active.p95Peak_mdeg, 0)} sub="mdeg" />
          </div>

          <div className="max-h-[210px] overflow-auto rounded-md border border-white/7">
            <table className="w-full min-w-[620px] text-left font-mono text-[10px]">
              <thead className="sticky top-0 bg-[#05070d] text-star-white/35">
                <tr>
                  <th className="px-3 py-2 font-medium">TRIAL</th>
                  <th className="px-3 py-2 font-medium">FINAL</th>
                  <th className="px-3 py-2 font-medium">LOCK</th>
                  <th className="px-3 py-2 font-medium">DETECT</th>
                  <th className="px-3 py-2 font-medium">RMS</th>
                  <th className="px-3 py-2 font-medium">REACQ</th>
                </tr>
              </thead>
              <tbody>
                {active.results.map((result) => (
                  <tr key={result.name} className="border-t border-white/6 text-star-white/65">
                    <td className="px-3 py-2">{result.name}</td>
                    <td className="px-3 py-2">{result.finalState}</td>
                    <td className="px-3 py-2">{n(result.lockPercent)}%</td>
                    <td className="px-3 py-2">{n(result.detectionRate)}%</td>
                    <td className="px-3 py-2">{n(result.rms_mdeg)}</td>
                    <td className="px-3 py-2">{n(result.lastReacqTime, 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function Metric({
  label,
  value,
  sub,
}: {
  label: string;
  value: string | number;
  sub: string;
}) {
  return (
    <div className="rounded-md border border-white/7 bg-white/[0.02] px-3 py-2.5">
      <div className="text-[9px] font-mono text-star-white/35">{label}</div>
      <div className="mt-1 font-mono text-lg text-star-white/90">{value}</div>
      <div className="mt-0.5 truncate text-[9px] text-star-white/30">{sub}</div>
    </div>
  );
}
