"use client";

import type { RunStage } from "@/hooks/useMissionRun";
import type { SSEEvent } from "@/api/client";
import { CheckCircle2, Circle, Loader2, XCircle, AlertTriangle } from "lucide-react";

/* ---- stage definitions ---- */

interface StageDef {
  key: Exclude<RunStage, "idle" | "submitting" | "error">;
  label: string;
  /** Events that belong to this stage; the first is the marker that proves it ran. */
  sseTypes: string[];
  /** Event types that are diagnostics, not progress. */
  warnTypes?: string[];
}

const STAGES: StageDef[] = [
  {
    key: "ingesting",
    label: "DATA INGESTION",
    sseTypes: ["RUN_STARTED", "ORBIT_LOADED"],
    warnTypes: ["OBJECT_REJECTED"],
  },
  {
    key: "propagating",
    label: "PROPAGATION",
    sseTypes: ["PROPAGATION_STARTED", "PROPAGATION_COMPLETE"],
    warnTypes: ["PROPAGATION_FAILURE"],
  },
  {
    key: "screening",
    label: "CONJUNCTION SCREEN",
    sseTypes: ["CONJUNCTION_SCREEN_STARTED", "CONJUNCTION_DETECTED"],
  },
  { key: "assessing", label: "RISK ASSESSMENT", sseTypes: ["TCA_REFINED", "RISK_EVALUATED"] },
  {
    key: "searching_maneuver",
    label: "MANEUVER SEARCH",
    sseTypes: ["MANEUVER_SEARCH_STARTED", "MANEUVER_CANDIDATE_FOUND", "MANEUVER_SELECTED"],
    warnTypes: ["MANEUVER_NOT_POSSIBLE"],
  },
  { key: "verifying", label: "VERIFICATION", sseTypes: ["POST_MANEUVER_VERIFIED", "MISSION_STATE"] },
  { key: "complete", label: "COMPLETE", sseTypes: ["SCENARIO_COMPLETE"] },
];

const STAGE_ORDER = STAGES.map((s) => s.key) as RunStage[];

/** Per-stage counters shown next to the label, built from the events actually received. */
const COUNTED: Record<string, string> = {
  OBJECT_REJECTED: "rejected",
  PROPAGATION_FAILURE: "propagation failures",
  CONJUNCTION_DETECTED: "detected",
  RISK_EVALUATED: "assessed",
  MANEUVER_CANDIDATE_FOUND: "candidates",
};

type Status = "pending" | "active" | "done" | "failed";

interface Props {
  stage: RunStage;
  events: SSEEvent[];
  error: string | null;
}

export default function StageTimeline({ stage, events, error }: Props) {
  if (stage === "idle") return null;

  const counts = new Map<string, number>();
  for (const ev of events) counts.set(ev.type, (counts.get(ev.type) ?? 0) + 1);

  // The stage the run reached: on failure it is the last stage that produced an event.
  const seenIdx = STAGES.reduce((acc, s, i) => {
    const seen = s.sseTypes.some((t) => counts.has(t)) || (s.warnTypes ?? []).some((t) => counts.has(t));
    return seen ? i : acc;
  }, -1);
  const currentIdx = stage === "error" ? seenIdx : STAGE_ORDER.indexOf(stage);

  function statusOf(index: number): Status {
    if (stage === "error") {
      if (index < seenIdx) return "done";
      return index === seenIdx ? "failed" : "pending";
    }
    if (stage === "submitting") return "pending";
    if (index < currentIdx) return "done";
    if (index === currentIdx) return (stage === "complete" ? "done" : "active");
    return "pending";
  }

  const rejected = counts.get("OBJECT_REJECTED") ?? 0;
  const propFailures = counts.get("PROPAGATION_FAILURE") ?? 0;
  const maneuverImpossible = counts.get("MANEUVER_NOT_POSSIBLE") ?? 0;

  return (
    <section className="glass-panel rounded-xl p-5 space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-orbitron text-sm tracking-[0.14em] text-star-white/90">PIPELINE</h2>
        <span className="text-[10px] font-mono text-star-white/40">{events.length} events</span>
      </div>

      <ol className="space-y-1.5">
        {STAGES.map((s, i) => {
          const status = statusOf(i);
          const detail = s.sseTypes
            .concat(s.warnTypes ?? [])
            .filter((t) => COUNTED[t] && counts.has(t))
            .map((t) => `${counts.get(t)} ${COUNTED[t]}`)
            .join(" · ");
          return (
            <li key={s.key} className="flex items-center gap-2.5 text-xs font-mono">
              {status === "done" && <CheckCircle2 size={13} className="text-lock-green shrink-0" />}
              {status === "active" && <Loader2 size={13} className="text-plasma-blue shrink-0 animate-spin" />}
              {status === "failed" && <XCircle size={13} className="text-alert-red shrink-0" />}
              {status === "pending" && <Circle size={13} className="text-star-white/20 shrink-0" />}
              <span
                className={
                  status === "done"
                    ? "text-star-white/70"
                    : status === "active"
                      ? "text-plasma-blue"
                      : status === "failed"
                        ? "text-alert-red"
                        : "text-star-white/30"
                }
              >
                {s.label}
              </span>
              {detail && <span className="text-star-white/35 ml-auto text-[10px]">{detail}</span>}
            </li>
          );
        })}
      </ol>

      {/* Diagnostics — backend problems are never hidden behind a green stage */}
      {(rejected > 0 || propFailures > 0 || maneuverImpossible > 0) && (
        <div className="space-y-1 border-t border-white/5 pt-2">
          {rejected > 0 && (
            <Diagnostic
              text={`${rejected} element set(s) rejected during validation — excluded from screening`}
            />
          )}
          {propFailures > 0 && (
            <Diagnostic text={`${propFailures} object(s) failed to propagate — reported by SGP4, not screened`} />
          )}
          {maneuverImpossible > 0 && (
            <Diagnostic text="No avoidance maneuver could be recommended for the selected event" />
          )}
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 text-xs font-mono text-alert-red border-t border-alert-red/20 pt-2">
          <XCircle size={13} className="mt-0.5 shrink-0" />
          <span className="break-words">{error}</span>
        </div>
      )}
    </section>
  );
}

function Diagnostic({ text }: { text: string }) {
  return (
    <div className="flex items-start gap-1.5 text-[10px] font-mono text-warn-amber/80">
      <AlertTriangle size={10} className="mt-0.5 shrink-0" />
      {text}
    </div>
  );
}
