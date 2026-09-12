"use client";

/**
 * Orbital Safety Mission Control.
 *
 * Composes: RunConfigurator, StageTimeline, OrbitalScene, RiskPanel, ManeuverCandidates,
 * VerificationPanel. Uses the existing OptiTrack glass-panel design system.
 * All orbital mechanics, risk, maneuver search and verification come from the backend.
 */

import dynamic from "next/dynamic";
import { useMissionRun, type RunStage } from "@/hooks/useMissionRun";
import RunConfigurator from "@/components/panels/RunConfigurator";
import StageTimeline from "@/components/panels/StageTimeline";
import RiskPanel from "@/components/panels/RiskPanel";
import ManeuverCandidates from "@/components/panels/ManeuverCandidates";
import VerificationPanel from "@/components/panels/VerificationPanel";
import type { MissionState, Narrative, SourceRecord } from "@/api/client";
import { Shield, Loader2, AlertTriangle, Database, Radio, Archive, FlaskConical } from "lucide-react";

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
    <div className="min-h-screen px-4 sm:px-6 lg:px-8 py-6 max-w-[1600px] mx-auto">
      {/* ---- Header: mission state first ---- */}
      <header className="mb-5">
        <div className="flex flex-wrap items-center gap-3 mb-1">
          <Shield className="h-6 w-6 text-plasma-blue" />
          <h1 className="font-orbitron text-lg tracking-[0.14em] text-star-white">
            ORBITAL SAFETY <span className="text-plasma-blue">MISSION CONTROL</span>
          </h1>

          <span
            className={`ml-auto flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[10px] font-mono tracking-widest ${
              state.stage === "error"
                ? "text-alert-red border-alert-red/30 bg-alert-red/10"
                : state.stage === "complete"
                  ? "text-lock-green border-lock-green/30 bg-lock-green/10"
                  : "text-plasma-blue border-plasma-blue/30 bg-plasma-blue/10"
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
        </div>
        <p className="text-xs font-mono text-star-white/40">
          AI-2 · Space Debris Detection &amp; Collision Avoidance ·{" "}
          <span className="text-warn-amber/60">
            ALL RESULTS ARE BACKEND-AUTHORITATIVE — NO ORBITAL MECHANICS IN FRONTEND
          </span>
        </p>
      </header>

      {/* ---- Event stream dropped: the run itself is unaffected, so poll for the result ---- */}
      {state.recovering && (
        <div className="mb-4 flex items-start gap-2.5 px-4 py-3 rounded-xl border border-warn-amber/30 bg-warn-amber/10">
          <Loader2 size={16} className="mt-0.5 text-warn-amber shrink-0 animate-spin" />
          <div className="min-w-0">
            <div className="font-orbitron text-xs tracking-wider text-warn-amber">EVENT STREAM LOST</div>
            <div className="text-xs font-mono text-star-white/70 mt-1">
              The run continues on the backend. Polling for the finished result — live progress events
              for this run are no longer being received.
            </div>
          </div>
        </div>
      )}

      {/* ---- Error banner ---- */}
      {state.error && (
        <div className="mb-4 flex items-start gap-2.5 px-4 py-3 rounded-xl border border-alert-red/30 bg-alert-red/10">
          <AlertTriangle size={16} className="mt-0.5 text-alert-red shrink-0" />
          <div className="min-w-0">
            <div className="font-orbitron text-xs tracking-wider text-alert-red">RUN FAILED</div>
            <div className="text-xs font-mono text-star-white/70 mt-1 break-words">{state.error}</div>
            <div className="text-[10px] font-mono text-star-white/40 mt-1">
              Check the tracked object id, the source group and that the backend is reachable, then run again.
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* ---- Left: configuration + pipeline + analysis ---- */}
        <div className="lg:col-span-4 space-y-4">
          <RunConfigurator stage={state.stage} onStart={startRun} onReset={reset} />
          <StageTimeline stage={state.stage} events={state.events} error={state.error} />
          <RiskPanel result={result} />
          <ManeuverCandidates maneuver={result?.maneuver} />
          <VerificationPanel result={result} />
        </div>

        {/* ---- Right: 3D situation + context ---- */}
        <div className="lg:col-span-8 space-y-4">
          <div className="glass-panel rounded-xl overflow-hidden" style={{ height: "520px" }}>
            <OrbitalScene
              scene={state.scene}
              emptyHint={
                state.resultPending
                  ? "Loading run result…"
                  : running
                    ? `${STAGE_LABEL[state.stage].toLowerCase()}…`
                    : state.stage === "complete"
                      ? "Run complete — no scene for this run (no conjunction selected)."
                      : "Select a tracked object and run analysis."
              }
            />
          </div>

          {/* Decision + why this conjunction */}
          {result && (
            <section className="glass-panel rounded-xl p-4 space-y-2">
              <h3 className="text-[10px] font-mono tracking-widest text-star-white/40">DECISION</h3>
              <p className="text-xs font-mono text-star-white/75 leading-relaxed">
                {result.run.decision.statement}
              </p>
              <h3 className="text-[10px] font-mono tracking-widest text-star-white/40 pt-1">
                WHY THIS CONJUNCTION
              </h3>
              <p className="text-xs font-mono text-star-white/55 leading-relaxed">{result.selection.reason}</p>
              {result.selection.considered.length > 1 && (
                <p className="text-[10px] font-mono text-star-white/35">
                  {result.selection.eligible_count} eligible · {result.selection.excluded_count} excluded of{" "}
                  {result.selection.considered.length} ranked
                </p>
              )}
            </section>
          )}

          {/* Grounded explanation from the backend run */}
          {result?.explanation?.conjunction && (
            <section className="glass-panel rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-[10px] font-mono tracking-widest text-star-white/40">BRIEFING</h3>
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

          {/* Tracked object */}
          {result?.tracked_object && (
            <section className="glass-panel rounded-xl p-4">
              <h3 className="text-[10px] font-mono tracking-widest text-star-white/40 mb-2">TRACKED OBJECT</h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
                <StatBox label="OBJECT ID" value={result.tracked_object.object_id} />
                <StatBox label="NAME" value={result.tracked_object.name} />
                <StatBox
                  label="ELEMENT AGE"
                  value={`${result.tracked_object.tle_age_days.toFixed(2)} days${
                    result.tracked_object.stale_elements ? " (stale)" : ""
                  }`}
                />
                <StatBox
                  label="REGIME"
                  value={`${result.tracked_object.regime ?? "—"}${
                    result.tracked_object.maneuverable ? " · maneuverable" : ""
                  }`}
                />
              </div>
            </section>
          )}

          {/* Data provenance — exactly what the backend reports */}
          {result?.data && (
            <section className="glass-panel rounded-xl p-4 space-y-2">
              <div className="flex items-center gap-2">
                <h3 className="text-[10px] font-mono tracking-widest text-star-white/40">DATA PROVENANCE</h3>
                <span className="text-[10px] font-mono text-star-white/70">{result.data.data_label}</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
                <StatBox label="ANALYSIS EPOCH" value={formatUtc(result.data.analysis_time_utc)} />
                <StatBox label="HORIZON" value={`${result.data.duration_h} h @ ${result.data.step_s} s`} />
                <StatBox label="SCREENING RADIUS" value={`${result.data.screening_radius_km} km`} />
                <StatBox
                  label="ELEMENT AGE (min/med/max)"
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

          {/* Screening summary */}
          {result?.catalog && (
            <section className="glass-panel rounded-xl p-4">
              <h3 className="text-[10px] font-mono tracking-widest text-star-white/40 mb-2">SCREENING SUMMARY</h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
                <StatBox label="OBJECTS SCREENED" value={String(result.catalog.object_count)} />
                <StatBox
                  label="PAIRS → SHELL → GATE"
                  value={`${result.catalog.screened_pair_count} → ${result.catalog.pairs_after_shell_filter_count} → ${result.catalog.pairs_after_gap_gate_count}`}
                />
                <StatBox label="EVENTS FOUND" value={String(result.catalog.event_count)} />
                <StatBox
                  label="REJECTED / FAILED"
                  value={`${result.catalog.rejected_count} / ${result.catalog.propagation_failure_count}`}
                />
                {Object.entries(result.catalog.events_by_level).map(([level, count]) => (
                  <StatBox key={level} label={level} value={String(count)} />
                ))}
              </div>
            </section>
          )}
        </div>
      </div>

      <footer className="mt-8 text-center text-[10px] font-mono text-star-white/25 pb-4">
        All orbital mechanics, risk scoring, maneuver search and verification are computed by the backend. This
        frontend is presentation only. SAFE status is displayed exclusively when the backend&apos;s
        decision.safe_label_allowed field is true.
      </footer>
    </div>
  );
}

/* ---- helpers ---- */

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
    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] font-mono border-t border-white/5 pt-1.5">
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
      {source.fetch_error && <span className="text-alert-red/80 basis-full">download failed: {source.fetch_error}</span>}
    </div>
  );
}

/* The backend reports which generator wrote the briefing. "template" is a deterministic
   generator over the engine's own numbers, not a language model — say so rather than
   letting a bare word imply either more or less than what actually ran. */
function describeNarrativeSource(source: string): string {
  if (source === "template") return "deterministic template";
  return `${source} (LLM)`;
}

function BriefingBody({ narrative }: { narrative: Narrative }) {
  return (
    <div className="space-y-1">
      <p className="text-xs font-mono text-star-white/75 leading-relaxed">{narrative.headline}</p>
      {narrative.body.map((line, i) => (
        <p key={i} className="text-[11px] font-mono text-star-white/50 leading-relaxed">
          {line}
        </p>
      ))}
      {narrative.note && (
        <p className="text-[10px] font-mono text-warn-amber/70 leading-relaxed">{narrative.note}</p>
      )}
    </div>
  );
}

function StatBox({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[10px] tracking-widest text-star-white/40">{label}</div>
      <div className="text-star-white/80 truncate">{value}</div>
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
