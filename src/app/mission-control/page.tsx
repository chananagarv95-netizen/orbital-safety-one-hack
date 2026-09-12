"use client";

/**
 * Mission Control — the flagship screen.
 *
 * Layout follows the pipeline: configuration and stage progress on the far
 * left, the orbital scene as the primary visual, the analysis readout beside
 * it, and the auditable material (timeline, counterfactual, provenance,
 * briefing) underneath.
 *
 * All orbital mechanics, risk, maneuver search and verification come from the
 * backend. The SAFE gate is a single backend boolean, read in VerificationPanel
 * and never inferred here.
 */

import dynamic from "next/dynamic";
import { useMissionRun, type RunStage } from "@/hooks/useMissionRun";
import RunConfigurator from "@/components/panels/RunConfigurator";
import StageTimeline from "@/components/panels/StageTimeline";
import RiskPanel from "@/components/panels/RiskPanel";
import ManeuverCandidates from "@/components/panels/ManeuverCandidates";
import VerificationPanel from "@/components/panels/VerificationPanel";
import RobustnessPanel from "@/components/panels/RobustnessPanel";
import { AUTHORITY_NOTE, SAFE_GATE_NOTE } from "@/lib/brand";
import type { MissionState, Narrative, SourceRecord } from "@/api/client";
import {
  Loader2,
  AlertTriangle,
  Database,
  Radio,
  Archive,
  FlaskConical,
  Radar,
} from "lucide-react";

const OrbitalScene = dynamic(() => import("@/components/orbital/OrbitalScene"), { ssr: false });

const STAGE_LABEL: Record<RunStage, string> = {
  idle: "IDLE",
  submitting: "SUBMITTING",
  ingesting: "INGESTING",
  propagating: "PROPAGATING",
  screening: "SCREENING",
  assessing: "ASSESSING",
  searching_maneuver: "SEARCHING MANEUVER",
  verifying: "VERIFYING",
  complete: "COMPLETE",
  error: "ERROR",
};

const MISSION_STATE_STYLE: Record<MissionState, string> = {
  SAFE: "text-lock-green border-lock-green/30 bg-lock-green/10",
  WATCH: "text-signal-gold border-signal-gold/30 bg-signal-gold/10",
  ELEVATED: "text-warn-amber border-warn-amber/30 bg-warn-amber/10",
  CRITICAL: "text-alert-red border-alert-red/40 bg-alert-red/10",
};

export default function MissionControlPage() {
  const { state, startRun, reset } = useMissionRun();
  const result = state.result;
  const running = state.stage !== "idle" && state.stage !== "complete" && state.stage !== "error";

  return (
    <div className="max-w-[1720px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
      {/* ---------------- header ---------------- */}
      <header className="mb-5 flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <div className="os-label mb-1.5 flex items-center gap-1.5">
            <Radar size={11} className="text-orbit-cyan" /> MISSION CONTROL
          </div>
          <h1 className="font-orbitron text-xl text-star-white leading-none">
            Conjunction Analysis
          </h1>
        </div>

        <span
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[10px] font-mono tracking-widest ${
            state.stage === "error"
              ? "text-alert-red border-alert-red/30 bg-alert-red/10"
              : state.stage === "complete"
                ? "text-lock-green border-lock-green/30 bg-lock-green/10"
                : "text-orbit-cyan border-orbit-cyan/30 bg-orbit-cyan/10"
          }`}
        >
          {running && <Loader2 size={11} className="animate-spin" />}
          {STAGE_LABEL[state.stage]}
        </span>

        {result?.mission && (
          <span
            className={`px-2.5 py-1 rounded-md border text-[10px] font-mono tracking-widest ${
              MISSION_STATE_STYLE[result.mission.after.state]
            }`}
            title={result.mission.after.rationale[0] ?? ""}
          >
            MISSION {result.mission.after.state}
            {result.mission.changed && (
              <span className="text-star-white/40"> (was {result.mission.before.state})</span>
            )}
          </span>
        )}

        {result?.data && (
          <span className="px-2.5 py-1 rounded-md border border-white/10 text-[10px] font-mono tracking-widest text-star-white/60">
            {result.data.data_label}
          </span>
        )}
      </header>

      {/* ---------------- stream lost ---------------- */}
      {state.recovering && (
        <Banner tone="warn" title="EVENT STREAM LOST" icon={<Loader2 size={15} className="animate-spin" />}>
          The run continues on the backend. Polling for the finished result — live progress events
          for this run are no longer being received.
        </Banner>
      )}

      {/* ---------------- error ---------------- */}
      {state.error && (
        <Banner tone="bad" title="RUN FAILED" icon={<AlertTriangle size={15} />}>
          <span className="break-words">{state.error}</span>
          <span className="block mt-1 text-star-white/40">
            Check the tracked object id, the source group and that the backend is reachable, then run
            again.
          </span>
        </Banner>
      )}

      {/* ---------------- main grid ---------------- */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* configuration + pipeline */}
        <div className="xl:col-span-3 space-y-4">
          <RunConfigurator stage={state.stage} onStart={startRun} onReset={reset} />
          <StageTimeline stage={state.stage} events={state.events} error={state.error} />
        </div>

        {/* primary visual */}
        <div className="xl:col-span-6">
          <div className="os-panel overflow-hidden h-[560px]">
            <OrbitalScene
              scene={state.scene}
              trackedObjectId={result?.tracked_object?.object_id ?? null}
              emptyHint={
                state.resultPending
                  ? "Loading run result…"
                  : running
                    ? `${STAGE_LABEL[state.stage].toLowerCase()}…`
                    : state.stage === "complete"
                      ? "Analysis complete — no conjunction was selected, so there is no encounter to draw."
                      : "Choose a tracked object and a data source, then run an analysis."
              }
            />
          </div>

          {/* decision sits directly under the scene it explains */}
          {result && (
            <section className="os-panel p-4 mt-4 space-y-2">
              <div className="os-label">DECISION</div>
              <p className="text-[13px] text-star-white/80 leading-relaxed">
                {result.run.decision.statement}
              </p>
              <div className="os-label pt-1">WHY THIS CONJUNCTION</div>
              <p className="text-[12.5px] text-star-white/55 leading-relaxed">
                {result.selection.reason}
              </p>
              {result.selection.considered.length > 1 && (
                <p className="text-[10px] font-mono text-star-white/35">
                  {result.selection.eligible_count} eligible · {result.selection.excluded_count}{" "}
                  excluded of {result.selection.considered.length} ranked
                </p>
              )}
            </section>
          )}
        </div>

        {/* analysis readout */}
        <div className="xl:col-span-3 space-y-4">
          <RiskPanel result={result} />
          <ManeuverCandidates maneuver={result?.maneuver} />
          <VerificationPanel result={result} />
          <RobustnessPanel robustness={result?.robustness} />
        </div>
      </div>

      {/* ---------------- auditable material ---------------- */}
      {result && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
          {result.explanation?.conjunction && (
            <section className="os-panel p-4 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <span className="os-label">BRIEFING</span>
                <span className="text-[10px] font-mono text-star-white/35 text-right">
                  {describeNarrativeSource(result.explanation.conjunction.source)}
                  {result.explanation.conjunction.grounded
                    ? " · every number taken from the engine output"
                    : " · NOT GROUNDED"}
                </span>
              </div>
              <BriefingBody narrative={result.explanation.conjunction} />
              {result.explanation.maneuver && (
                <div className="border-t border-white/5 pt-2">
                  <BriefingBody narrative={result.explanation.maneuver} />
                </div>
              )}
            </section>
          )}

          <div className="space-y-4">
            {result.tracked_object && (
              <section className="os-panel p-4">
                <div className="os-label mb-2.5">TRACKED OBJECT</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <Stat label="OBJECT ID" value={result.tracked_object.object_id} />
                  <Stat label="NAME" value={result.tracked_object.name} />
                  <Stat
                    label="ELEMENT AGE"
                    value={`${result.tracked_object.tle_age_days.toFixed(2)} d${
                      result.tracked_object.stale_elements ? " (stale)" : ""
                    }`}
                  />
                  <Stat
                    label="REGIME"
                    value={`${result.tracked_object.regime ?? "—"}${
                      result.tracked_object.maneuverable ? " · maneuverable" : ""
                    }`}
                  />
                </div>
              </section>
            )}

            {result.data && (
              <section className="os-panel p-4 space-y-2.5">
                <div className="os-label">DATA PROVENANCE</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <Stat label="ANALYSIS EPOCH" value={formatUtc(result.data.analysis_time_utc)} />
                  <Stat
                    label="HORIZON"
                    value={`${result.data.duration_h} h @ ${result.data.step_s} s`}
                  />
                  <Stat
                    label="SCREENING RADIUS"
                    value={`${result.data.screening_radius_km} km`}
                  />
                  <Stat
                    label="ELEMENT AGE MIN/MED/MAX"
                    value={`${fmtDays(result.data.min_tle_age_days)} / ${fmtDays(
                      result.data.median_tle_age_days,
                    )} / ${fmtDays(result.data.max_tle_age_days)} d`}
                  />
                </div>
                <div className="space-y-1">
                  {result.data.sources.map((src, i) => (
                    <SourceRow key={`${src.kind}-${src.descriptor}-${i}`} source={src} />
                  ))}
                </div>
              </section>
            )}

            {result.catalog && (
              <section className="os-panel p-4">
                <div className="os-label mb-2.5">SCREENING FUNNEL</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <Stat label="OBJECTS SCREENED" value={String(result.catalog.object_count)} />
                  <Stat
                    label="PAIRS → SHELL → GATE"
                    value={`${result.catalog.screened_pair_count} → ${result.catalog.pairs_after_shell_filter_count} → ${result.catalog.pairs_after_gap_gate_count}`}
                  />
                  <Stat label="EVENTS FOUND" value={String(result.catalog.event_count)} />
                  <Stat
                    label="REJECTED / FAILED"
                    value={`${result.catalog.rejected_count} / ${result.catalog.propagation_failure_count}`}
                  />
                  {Object.entries(result.catalog.events_by_level).map(([level, count]) => (
                    <Stat key={level} label={level} value={String(count)} />
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      )}

      <footer className="mt-7 pb-3 text-center text-[10px] font-mono text-star-white/25 leading-relaxed">
        {AUTHORITY_NOTE} {SAFE_GATE_NOTE}
      </footer>
    </div>
  );
}

/* ---------------- pieces ---------------- */

function Banner({
  tone,
  title,
  icon,
  children,
}: {
  tone: "warn" | "bad";
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  const cls =
    tone === "bad"
      ? "border-alert-red/30 bg-alert-red/10 text-alert-red"
      : "border-warn-amber/30 bg-warn-amber/10 text-warn-amber";
  return (
    <div className={`mb-4 flex items-start gap-2.5 px-4 py-3 rounded-lg border ${cls}`}>
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div className="min-w-0">
        <div className="font-orbitron text-xs tracking-wider">{title}</div>
        <div className="text-[12px] font-mono text-star-white/70 mt-1">{children}</div>
      </div>
    </div>
  );
}

/* The backend reports which generator wrote the briefing. "template" is a
   deterministic generator over the engine's own numbers, not a language model —
   say so rather than letting a bare word imply either more or less. */
function describeNarrativeSource(source: string): string {
  if (source === "template") return "deterministic template";
  return `${source} (LLM)`;
}

function BriefingBody({ narrative }: { narrative: Narrative }) {
  return (
    <div className="space-y-1">
      <p className="text-[12.5px] font-mono text-star-white/80 leading-relaxed">
        {narrative.headline}
      </p>
      {narrative.body.map((line, i) => (
        <p key={i} className="text-[11.5px] font-mono text-star-white/50 leading-relaxed">
          {line}
        </p>
      ))}
      {narrative.note && (
        <p className="text-[10px] font-mono text-warn-amber/70 leading-relaxed">{narrative.note}</p>
      )}
    </div>
  );
}

function SourceRow({ source }: { source: SourceRecord }) {
  const live = source.from_cache === false;
  const stale = source.stale_cache_used;
  const synthetic = source.provenance === "SYNTHETIC";
  const userSupplied = source.provenance === "USER_SUPPLIED";

  const { Icon, text, tone } = synthetic
    ? { Icon: FlaskConical, text: "SYNTHETIC / TEST DATA", tone: "text-warn-amber" }
    : userSupplied
      ? { Icon: Database, text: "USER-SUPPLIED", tone: "text-star-white/60" }
      : stale
        ? { Icon: Archive, text: "STALE CACHED COPY", tone: "text-warn-amber" }
        : live
          ? { Icon: Radio, text: "LIVE PUBLIC DATA", tone: "text-lock-green" }
          : { Icon: Archive, text: "CACHED PUBLIC DATA", tone: "text-signal-gold" };

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] font-mono os-rule pt-1.5">
      <span className={`flex items-center gap-1.5 ${tone}`}>
        <Icon size={11} /> {text}
      </span>
      <span className="text-star-white/60">
        {source.kind.replace(/_/g, " ").toLowerCase()}: {source.descriptor}
      </span>
      <span className="text-star-white/40">retrieved {formatUtc(source.retrieved_utc) || "—"}</span>
      <span className="text-star-white/40">
        {source.accepted_count} accepted · {source.rejected_count} rejected
      </span>
      {source.fetch_error && (
        <span className="text-alert-red/80 basis-full">download failed: {source.fetch_error}</span>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="os-label">{label}</div>
      <div className="os-readout text-[12px] text-star-white/85 truncate">{value}</div>
    </div>
  );
}

function fmtDays(v: number | null | undefined): string {
  return v == null || !Number.isFinite(v) ? "—" : v.toFixed(2);
}

function formatUtc(v: string | null | undefined): string {
  if (!v) return "";
  return v.replace("T", " ").replace(/\.\d+/, "");
}
