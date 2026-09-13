"use client";

/**
 * Orbital environment impact — the second decision layer.
 *
 * The verification panel above answers "is the protected spacecraft safe?".
 * This one answers the question that changes the choice: "and what does that
 * burn cost the neighbourhood it leaves behind?".
 *
 * Everything rendered here is backend-computed. The panel states the scope of
 * the analysis (the maneuvering object's own conjunctions, not the whole
 * catalog), labels every number as simulation-derived and relative, and shows
 * NOT EVALUATED as its own outcome — never as "no impact".
 */

import { useState } from "react";
import type {
  CandidateExternality,
  EnvironmentBaseline,
  EnvironmentalImpactReport,
  GlobalClassification,
} from "@/api/client";
import { Globe2, AlertTriangle, Info, ChevronDown, ChevronRight } from "lucide-react";

const CLASS_TONE: Record<GlobalClassification, string> = {
  LOCAL_WIN_GLOBAL_WIN: "text-lock-green border-lock-green/40 bg-lock-green/10",
  LOCAL_WIN_GLOBAL_NEUTRAL: "text-orbit-cyan border-orbit-cyan/35 bg-orbit-cyan/10",
  LOCAL_WIN_GLOBAL_LOSS: "text-warn-amber border-warn-amber/40 bg-warn-amber/10",
  FRAGILE_WIN: "text-signal-gold border-signal-gold/40 bg-signal-gold/10",
  REJECT: "text-alert-red border-alert-red/40 bg-alert-red/10",
};

const CLASS_SHORT: Record<GlobalClassification, string> = {
  LOCAL_WIN_GLOBAL_WIN: "GLOBAL WIN",
  LOCAL_WIN_GLOBAL_NEUTRAL: "NEUTRAL",
  LOCAL_WIN_GLOBAL_LOSS: "GLOBAL LOSS",
  FRAGILE_WIN: "FRAGILE",
  REJECT: "REJECT",
};

const DEBT_TONE: Record<string, string> = {
  LOW: "text-lock-green",
  MODERATE: "text-signal-gold",
  HIGH: "text-alert-red",
};

/** Short, stable label for a candidate: its burn family, not its full id. */
function shortId(id: string): string {
  const parts = id.split("-");
  const tail = parts.slice(-2).join(" ");
  return tail.length > 22 ? tail.slice(0, 22) : tail;
}

export default function EnvironmentalImpactPanel({
  impact,
  selectedCandidateId,
  onSelectCandidate,
}: {
  impact?: EnvironmentalImpactReport | null;
  /** Owned by the page, so the chart and the 3D scene can never disagree. */
  selectedCandidateId?: string | null;
  onSelectCandidate?: (candidateId: string) => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [openLimits, setOpenLimits] = useState(false);
  if (!impact) return null;

  /* Analysis could not run. This is its own outcome, not a clean bill. */
  if (impact.status === "NOT_EVALUATED" || !impact.baseline) {
    return (
      <section className="os-panel p-5 space-y-3">
        <Header model={impact.model} />
        <div className="flex items-start gap-3 rounded-lg border border-warn-amber/30 bg-warn-amber/10 px-4 py-3">
          <AlertTriangle size={18} className="mt-0.5 shrink-0 text-warn-amber" />
          <div className="min-w-0">
            <div className="font-orbitron text-sm tracking-wider text-warn-amber">
              ENVIRONMENTAL IMPACT — NOT EVALUATED
            </div>
            <p className="mt-1 text-[11px] font-mono leading-relaxed text-star-white/60">{impact.reason}</p>
            {impact.unavailable_reason && (
              <p className="mt-1 text-[10px] font-mono text-star-white/40">{impact.unavailable_reason}</p>
            )}
          </div>
        </div>
      </section>
    );
  }

  const base = impact.baseline;
  const candidates = impact.candidates;
  const picked =
    candidates.find((c) => c.candidate_id === selectedCandidateId) ??
    candidates.find((c) => c.candidate_id === impact.selected_candidate_id) ??
    candidates[0];

  return (
    <section className="os-panel p-5 space-y-4">
      <Header model={impact.model} />

      {/* The moment the feature exists for. */}
      {impact.disagrees_with_selection && (
        <div className="rounded-lg border border-warn-amber/40 bg-warn-amber/10 px-4 py-3">
          <div className="font-orbitron text-[13px] tracking-wider text-warn-amber">
            THE CHEAPEST VERIFIED MANEUVER IS NOT THE SAFEST
          </div>
          <p className="mt-1 text-[11px] font-mono leading-relaxed text-star-white/70">{impact.reason}</p>
        </div>
      )}
      {!impact.disagrees_with_selection && (
        <p className="text-[11px] font-mono leading-relaxed text-star-white/55">{impact.reason}</p>
      )}

      {/* Scope, stated rather than implied. */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="ENVIRONMENT ANALYZED" value={`${base.relevant_objects} objects`} />
        <Stat label="RELEVANT PAIRS" value={String(base.relevant_pairs)} />
        <Stat label="HORIZON" value={`${base.horizon_h.toFixed(0)} h @ ${base.screening_radius_km} km`} />
        <Stat label="BASELINE BURDEN" value={base.environment_risk_burden.toFixed(1)} />
      </div>
      <p className="text-[10px] font-mono leading-relaxed text-star-white/35">
        Scope is the maneuvering object&apos;s own conjunctions over the analysis horizon: a single burn cannot
        alter a pair between two other objects, so those pairs are identical in both worlds and are not
        re-simulated. Baseline burden is a sum of risk-v1 scores — a simulation-derived relative quantity, not a
        probability.
      </p>

      {/* Candidate comparison. */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[460px] text-left os-readout text-[11px]">
          <thead>
            <tr className="os-label">
              <th className="pb-1.5 font-normal">METRIC</th>
              {candidates.map((c) => (
                <th key={c.candidate_id} className="pb-1.5 pl-3 font-normal">
                  <button
                    onClick={() => onSelectCandidate?.(c.candidate_id)}
                    className={`text-left transition-colors hover:text-star-white ${
                      c.candidate_id === picked?.candidate_id ? "text-star-white" : ""
                    }`}
                  >
                    <span className={c.candidate_id === impact.best_candidate_id ? "text-lock-green" : ""}>
                      {shortId(c.candidate_id)}
                    </span>
                  </button>
                  {c.candidate_id === impact.selected_candidate_id && (
                    <span className="block text-[9px] text-star-white/35">SEARCH PICK</span>
                  )}
                  {c.candidate_id === impact.best_candidate_id && (
                    <span className="block text-[9px] text-lock-green/70">BEST GLOBAL</span>
                  )}
                  {c.candidate_id === picked?.candidate_id && (
                    <span className="block text-[9px] text-orbit-cyan/80">▼ SHOWN IN 3D</span>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <Row label="PRIMARY" cells={candidates.map((c) => (
              <span key={c.candidate_id} className={c.verified_safe ? "text-lock-green" : "text-alert-red"}>
                {c.verified_safe ? "VERIFIED" : c.verification_status}
              </span>
            ))} />
            <Row label="ΔV m/s" cells={candidates.map((c) => (
              <span key={c.candidate_id}>{c.delta_v_m_s.toFixed(3)}</span>
            ))} />
            <Row label="ENV BURDEN Δ" cells={candidates.map((c) => (
              <span key={c.candidate_id} className={c.environmental_risk_delta > 0 ? "text-warn-amber" : "text-lock-green"}>
                {c.environmental_risk_delta > 0 ? "+" : ""}
                {c.environmental_risk_delta.toFixed(2)}
                {c.environmental_risk_delta_pct != null && (
                  <span className="text-star-white/35">
                    {" "}
                    ({c.environmental_risk_delta_pct > 0 ? "+" : ""}
                    {c.environmental_risk_delta_pct.toFixed(0)}%)
                  </span>
                )}
              </span>
            ))} />
            <Row label="NEW EVENTS" cells={candidates.map((c) => (
              <span key={c.candidate_id} className={c.new_high_risk_count > 0 ? "text-alert-red" : c.new_conjunction_count > 0 ? "text-warn-amber" : "text-star-white/70"}>
                {c.new_conjunction_count > 0 ? `+${c.new_conjunction_count}` : "0"}
                {c.new_high_risk_count > 0 && (
                  <span className="text-alert-red"> ({c.new_high_risk_count} above limit)</span>
                )}
              </span>
            ))} />
            <Row label="RESOLVED" cells={candidates.map((c) => (
              <span key={c.candidate_id} className={c.resolved_conjunction_count > 0 ? "text-lock-green" : "text-star-white/50"}>
                {c.resolved_conjunction_count > 0 ? `−${c.resolved_conjunction_count}` : "0"}
              </span>
            ))} />
            <Row label="ROBUSTNESS" cells={candidates.map((c) => (
              <span key={c.candidate_id} className={c.robustness_score == null ? "text-star-white/35" : undefined}>
                {c.robustness_score == null ? "NOT EVALUATED" : `${c.robustness_score.toFixed(1)}/10`}
              </span>
            ))} />
            <Row label="SAFETY DEBT" cells={candidates.map((c) => (
              <span
                key={c.candidate_id}
                className={c.safety_debt_level == null ? "text-star-white/35" : DEBT_TONE[c.safety_debt_level]}
              >
                {c.safety_debt_level ?? "NOT EVALUATED"}
              </span>
            ))} />
            <Row label="GLOBAL BENEFIT" cells={candidates.map((c) => (
              <span key={c.candidate_id} className={c.candidate_id === impact.best_candidate_id ? "text-lock-green" : "text-star-white/75"}>
                {c.global_safety_benefit == null ? "—" : c.global_safety_benefit.toFixed(1)}
              </span>
            ))} />
            <tr className="os-rule">
              <td className="py-1.5 pr-3 os-label">DECISION</td>
              {candidates.map((c) => (
                <td key={c.candidate_id} className="py-1.5 pl-3">
                  <span className={`inline-block rounded border px-1.5 py-0.5 text-[9px] tracking-wider ${CLASS_TONE[c.classification]}`}>
                    {CLASS_SHORT[c.classification]}
                  </span>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      {/* Neighbourhood chart for the picked candidate. */}
      {picked && <NeighbourhoodChart base={base} candidate={picked} />}

      {/* Why, per candidate — deterministic sentences from the engine. */}
      <div className="space-y-1.5">
        {candidates.map((c) => (
          <div key={c.candidate_id} className="os-rule pt-2">
            <button
              onClick={() => setOpenId(openId === c.candidate_id ? null : c.candidate_id)}
              className="flex w-full items-center gap-1.5 os-label text-star-white/55 transition-colors hover:text-star-white"
            >
              {openId === c.candidate_id ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
              WHY · {shortId(c.candidate_id)} · {c.recommendation}
            </button>
            {openId === c.candidate_id && (
              <div className="mt-1.5 space-y-1 pl-4">
                {c.explanation.map((line, i) => (
                  <p key={i} className="text-[11px] font-mono leading-relaxed text-star-white/60">
                    {line}
                  </p>
                ))}
                <ChangedEvents candidate={c} />
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Honesty block. */}
      <div className="os-rule space-y-1.5 pt-3">
        <p className="flex items-start gap-1.5 text-[10px] font-mono leading-relaxed text-star-white/40">
          <Info size={11} className="mt-px shrink-0" />
          {impact.scoring_note}
        </p>
        <button
          onClick={() => setOpenLimits((o) => !o)}
          className="flex items-center gap-1.5 os-label text-star-white/45 transition-colors hover:text-star-white/80"
        >
          {openLimits ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          LIMITATIONS · {impact.limitations.length}
        </button>
        {openLimits &&
          impact.limitations.map((l) => (
            <p key={l} className="pl-4 text-[10px] font-mono leading-relaxed text-star-white/35">
              {l}
            </p>
          ))}
        <p className="pl-4 text-[10px] font-mono text-star-white/30">
          analysis computed in {impact.compute_time_s.toFixed(2)} s · {impact.model}
        </p>
      </div>
    </section>
  );
}

/* ---- pieces ---- */

function Header({ model }: { model: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className="flex items-center gap-1.5 font-orbitron text-sm tracking-[0.14em] text-star-white/90">
        <Globe2 size={13} className="text-orbit-cyan" />
        ORBITAL ENVIRONMENT IMPACT
      </h2>
      <span className="font-mono text-[10px] text-star-white/35">{model}</span>
    </div>
  );
}

function Row({ label, cells }: { label: string; cells: React.ReactNode[] }) {
  return (
    <tr className="os-rule">
      <td className="py-1.5 pr-3 os-label">{label}</td>
      {cells.map((cell, i) => (
        <td key={i} className="py-1.5 pl-3 text-star-white/80">
          {cell}
        </td>
      ))}
    </tr>
  );
}

/** The actual encounters a burn created or removed, named. */
function ChangedEvents({ candidate }: { candidate: CandidateExternality }) {
  if (!candidate.new_conjunctions.length && !candidate.resolved_conjunctions.length) return null;
  return (
    <div className="mt-1 space-y-0.5">
      {candidate.new_conjunctions.map((e) => (
        <p key={`n-${e.event_id}`} className="text-[10px] font-mono text-warn-amber/80">
          + {e.other_object_name} · {e.risk_level} · miss {e.miss_distance_km.toFixed(3)} km
        </p>
      ))}
      {candidate.resolved_conjunctions.map((e) => (
        <p key={`r-${e.event_id}`} className="text-[10px] font-mono text-lock-green/70">
          − {e.other_object_name} · {e.risk_level} · was miss {e.miss_distance_km.toFixed(3)} km
        </p>
      ))}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="os-label">{label}</div>
      <div className="os-readout text-[13px] text-star-white/85">{value}</div>
    </div>
  );
}

/**
 * ORBITAL ENVIRONMENT — the picked candidate's neighbourhood, before and after.
 *
 * Each mark is one real conjunction involving the maneuvering object, placed by
 * its time to closest approach and its miss distance. Nothing is interpolated,
 * smoothed or inferred: if a mark is drawn, the engine screened that encounter.
 *
 * This is deliberately NOT a probability field or a density cloud. It is a
 * scatter of discrete screened encounters plus a relative burden bar, and it is
 * labelled as such.
 */
function NeighbourhoodChart({
  base,
  candidate,
}: {
  base: EnvironmentBaseline;
  candidate: CandidateExternality;
}) {
  const W = 900;
  const H = 190;
  const PAD = { l: 46, r: 12, t: 14, b: 26 };
  const radius = base.screening_radius_km || 10;

  const resolvedIds = new Set(candidate.resolved_conjunctions.map((e) => e.event_id));

  // Kept = baseline encounters the burn did not remove.
  const kept = base.environment_events.filter((e) => !resolvedIds.has(e.event_id));
  const marks = [
    ...kept.map((e) => ({ e, kind: "kept" as const })),
    ...candidate.resolved_conjunctions.map((e) => ({ e, kind: "resolved" as const })),
    ...candidate.new_conjunctions.map((e) => ({ e, kind: "new" as const })),
  ];
  if (!marks.length) return null;

  const times = marks.map((m) => Date.parse(m.e.tca_utc));
  const t0 = Math.min(...times);
  const t1 = Math.max(...times);
  const span = Math.max(1, t1 - t0);
  const x = (iso: string) =>
    PAD.l + ((Date.parse(iso) - t0) / span) * (W - PAD.l - PAD.r);
  // Miss distance, clamped to the screening shell that produced these events.
  const y = (km: number) =>
    H - PAD.b - (Math.min(km, radius) / radius) * (H - PAD.t - PAD.b);

  const STYLE = {
    kept: { fill: "rgba(53,224,255,0.35)", stroke: "rgba(53,224,255,0.7)", r: 3 },
    new: { fill: "rgba(255,107,53,0.55)", stroke: "#ff6b35", r: 4 },
    resolved: { fill: "none", stroke: "rgba(0,255,136,0.85)", r: 4 },
  };

  const before = base.environment_risk_burden;
  const after = candidate.environment_risk_after;
  const barMax = Math.max(before, after, 1);

  return (
    <div className="os-rule pt-3">
      <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2">
        <span className="os-label">
          ORBITAL ENVIRONMENT · {shortId(candidate.candidate_id)}
        </span>
        <span className="font-mono text-[9px] text-star-white/35">
          SIMULATION-DERIVED RELATIVE BURDEN · not a probability field
        </span>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img"
           aria-label={`Neighbourhood of ${candidate.candidate_id}: ${candidate.new_conjunction_count} new and ${candidate.resolved_conjunction_count} resolved conjunctions`}>
        {/* screening shell bounds */}
        <line x1={PAD.l} y1={y(0)} x2={W - PAD.r} y2={y(0)} stroke="rgba(255,255,255,0.10)" />
        <line x1={PAD.l} y1={y(radius)} x2={W - PAD.r} y2={y(radius)} stroke="rgba(255,255,255,0.06)" />
        <line x1={PAD.l} y1={PAD.t} x2={PAD.l} y2={H - PAD.b} stroke="rgba(255,255,255,0.10)" />
        <text x={6} y={y(radius) + 3} className="fill-star-white/35" fontSize="9" fontFamily="monospace">
          {radius}km
        </text>
        <text x={14} y={y(0) + 3} className="fill-star-white/35" fontSize="9" fontFamily="monospace">
          0
        </text>
        <text x={PAD.l} y={H - 8} className="fill-star-white/30" fontSize="9" fontFamily="monospace">
          time to closest approach →
        </text>

        {marks.map(({ e, kind }, i) => {
          const st = STYLE[kind];
          return (
            <g key={`${kind}-${e.event_id}-${i}`}>
              <circle cx={x(e.tca_utc)} cy={y(e.miss_distance_km)} r={st.r} fill={st.fill} stroke={st.stroke} strokeWidth={1.2}>
                <title>
                  {kind.toUpperCase()} · {e.other_object_name} · {e.risk_level} · miss{" "}
                  {e.miss_distance_km.toFixed(3)} km
                </title>
              </circle>
              {kind === "resolved" && (
                <line
                  x1={x(e.tca_utc) - 3} y1={y(e.miss_distance_km) - 3}
                  x2={x(e.tca_utc) + 3} y2={y(e.miss_distance_km) + 3}
                  stroke="rgba(0,255,136,0.85)" strokeWidth={1.1}
                />
              )}
            </g>
          );
        })}
      </svg>

      {/* Relative burden, before vs after. */}
      <div className="mt-2 space-y-1">
        <BurdenBar label="BASELINE BURDEN" value={before} max={barMax} tone="rgba(255,255,255,0.28)" />
        <BurdenBar
          label="AFTER MANEUVER"
          value={after}
          max={barMax}
          tone={after > before ? "rgba(255,107,53,0.75)" : "rgba(0,255,136,0.6)"}
        />
      </div>

      <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[9px] text-star-white/45">
        <span><span className="text-orbit-cyan">●</span> kept ({kept.length})</span>
        <span><span className="text-warn-amber">●</span> new ({candidate.new_conjunction_count})</span>
        <span><span className="text-lock-green">⊘</span> resolved ({candidate.resolved_conjunction_count})</span>
        <span className="text-star-white/30">
          each mark is one screened encounter of the maneuvering object
        </span>
      </div>
    </div>
  );
}

function BurdenBar({ label, value, max, tone }: { label: string; value: number; max: number; tone: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="os-label w-[116px] shrink-0">{label}</span>
      <div className="h-2 flex-1 overflow-hidden rounded-sm bg-white/[0.06]">
        <div className="h-full rounded-sm" style={{ width: `${(value / max) * 100}%`, background: tone }} />
      </div>
      <span className="os-readout w-[64px] shrink-0 text-right text-[10px] text-star-white/70">
        {value.toFixed(1)}
      </span>
    </div>
  );
}
