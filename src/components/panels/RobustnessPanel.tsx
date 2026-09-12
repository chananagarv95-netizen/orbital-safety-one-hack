"use client";

/**
 * Bounded stress evidence for the selected maneuver.
 *
 * Sits directly under the verification badge because it is the second half of
 * the same question: nominal verification asks whether the burn works, this
 * asks whether it still works when it is not executed exactly as planned.
 *
 * Everything shown is backend-computed. The panel renders the engine's own
 * scenario rows, score, level and reason, and states plainly that the score is
 * an engineering metric across a fixed scenario set — not a probability, and
 * not an operational certification. A scenario the engine could not evaluate
 * is shown as UNSUPPORTED rather than given an invented outcome.
 */

import { useState } from "react";
import type { RobustnessSummary, RobustnessScenario } from "@/api/client";
import { ShieldCheck, ShieldAlert, ChevronDown, ChevronRight, Info } from "lucide-react";

const LEVEL_TONE: Record<string, string> = {
  HIGH: "text-lock-green border-lock-green/30 bg-lock-green/10",
  MEDIUM: "text-signal-gold border-signal-gold/30 bg-signal-gold/10",
  LOW: "text-alert-red border-alert-red/30 bg-alert-red/10",
};

export default function RobustnessPanel({ robustness }: { robustness?: RobustnessSummary | null }) {
  const [openScenarios, setOpenScenarios] = useState(false);
  const [openCandidates, setOpenCandidates] = useState(false);
  if (!robustness) return null;

  const r = robustness;
  const verified = r.robustness_verified;

  return (
    <section className="os-panel p-5 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-orbitron text-sm tracking-[0.14em] text-star-white/90">ROBUSTNESS</h2>
        <span className="text-[10px] font-mono text-star-white/35">{r.model}</span>
      </div>

      {/* Headline: scenarios survived and the level the engine assigned. */}
      <div
        className={`flex items-center gap-3 px-4 py-3 rounded-lg border ${
          LEVEL_TONE[r.robustness_level] ?? "border-white/10 text-star-white/70"
        }`}
      >
        {verified ? <ShieldCheck size={20} /> : <ShieldAlert size={20} />}
        <div className="min-w-0">
          <div className="font-orbitron text-sm tracking-wider">
            {r.passed_count} / {r.scenario_count} SCENARIOS PASSED · {r.robustness_level}
          </div>
          <div className="text-[10px] font-mono text-star-white/50 mt-0.5">
            score {r.robustness_score.toFixed(1)}/10 ·{" "}
            {verified ? "ROBUSTNESS VERIFIED" : "ROBUSTNESS NOT VERIFIED"}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Stat label="NOMINAL" value={km(r.nominal_miss_distance_km)} />
        <Stat
          label="WORST CASE"
          value={km(r.worst_case_miss_distance_km)}
          tone={
            r.worst_case_miss_distance_km != null &&
            r.worst_case_miss_distance_km < r.target_min_miss_km
              ? "bad"
              : undefined
          }
        />
        <Stat label="TARGET FLOOR" value={km(r.target_min_miss_km)} />
        <Stat
          label="NEW THREATS"
          value={String(r.new_conjunction_scenarios)}
          tone={r.new_conjunction_scenarios > 0 ? "bad" : "good"}
        />
      </div>

      <p className="text-[11px] font-mono text-star-white/55 leading-relaxed">{r.reason}</p>

      {/* Scenario matrix */}
      <Toggle open={openScenarios} onClick={() => setOpenScenarios((o) => !o)}>
        STRESS TEST · {r.scenario_count} scenarios
      </Toggle>
      {openScenarios && (
        <div className="overflow-x-auto">
          <table className="w-full text-left os-readout text-[11px]">
            <thead>
              <tr className="os-label">
                <th className="pb-1.5 font-normal">SCENARIO</th>
                <th className="pb-1.5 font-normal">RESULT</th>
                <th className="pb-1.5 font-normal text-right">MISS km</th>
                <th className="pb-1.5 font-normal">VERIFICATION</th>
              </tr>
            </thead>
            <tbody>
              {r.scenarios.map((s) => (
                <ScenarioRow key={s.id} s={s} floor={r.target_min_miss_km} />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Cost / robustness tradeoff across the candidates the search produced */}
      {r.candidates.length > 0 && (
        <>
          <Toggle open={openCandidates} onClick={() => setOpenCandidates((o) => !o)}>
            CANDIDATE TRADEOFF · {r.candidates.length} compared
          </Toggle>
          {openCandidates && (
            <div className="space-y-2">
              {r.candidates.map((c) => (
                <div
                  key={c.candidate_id}
                  className={`rounded-lg border px-3 py-2 ${
                    c.selected ? "border-orbit-cyan/35 bg-orbit-cyan/[0.07]" : "border-white/8"
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2 text-[11px] os-readout">
                    <span className={c.selected ? "text-orbit-cyan" : "text-star-white/75"}>
                      {c.selected && "▸ "}
                      {c.direction.replace(/_/g, " ").toLowerCase()} · Δv{" "}
                      {c.delta_v_magnitude_m_s.toFixed(3)} m/s
                    </span>
                    <span className="text-star-white/50 shrink-0">
                      {c.scenarios_passed}/{c.scenarios_passed + c.scenarios_failed} ·{" "}
                      {c.robustness_score.toFixed(1)}/10
                    </span>
                  </div>
                  <div className="mt-1 grid grid-cols-3 gap-2 text-[10px] font-mono text-star-white/45">
                    <span>nominal {km(c.nominal_miss_distance_km)}</span>
                    <span>worst {km(c.worst_case_miss_distance_km)}</span>
                    <span>new threats {c.new_conjunction_scenarios}</span>
                  </div>
                  <p className="mt-1 text-[10px] font-mono text-star-white/50 leading-relaxed">{c.note}</p>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* The honesty block: what this score is and is not. */}
      <div className="os-rule pt-3 space-y-1.5">
        <p className="flex items-start gap-1.5 text-[10px] font-mono text-star-white/40 leading-relaxed">
          <Info size={11} className="mt-px shrink-0" />
          {r.scoring_note}
        </p>
        {r.limitations.map((l) => (
          <p key={l} className="text-[10px] font-mono text-star-white/35 leading-relaxed pl-4">
            {l}
          </p>
        ))}
      </div>
    </section>
  );
}

/* ---- pieces ---- */

function ScenarioRow({ s, floor }: { s: RobustnessScenario; floor: number }) {
  const verdict = !s.supported ? "UNSUPPORTED" : s.passed ? "PASS" : "FAIL";
  const tone = !s.supported
    ? "text-star-white/40"
    : s.passed
      ? "text-lock-green"
      : "text-alert-red";
  const below = s.post_miss_distance_km != null && s.post_miss_distance_km < floor;
  return (
    <tr className="os-rule">
      <td className="py-1.5 pr-3 text-star-white/70">{s.label}</td>
      <td className={`py-1.5 pr-3 ${tone}`}>{verdict}</td>
      <td
        className={`py-1.5 text-right ${below ? "text-warn-amber" : "text-star-white/80"}`}
      >
        {s.post_miss_distance_km != null ? s.post_miss_distance_km.toFixed(3) : "—"}
      </td>
      <td className="py-1.5 pl-3 text-star-white/45">
        {s.supported ? (s.verification_status ?? "—") : (s.failure_reason ?? "not evaluable")}
      </td>
    </tr>
  );
}

function Toggle({
  open,
  onClick,
  children,
}: {
  open: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className="flex items-center gap-1.5 os-label text-star-white/55 hover:text-star-white transition-colors"
    >
      {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
      {children}
    </button>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "good" | "bad";
}) {
  const color =
    tone === "good" ? "text-lock-green" : tone === "bad" ? "text-alert-red" : "text-star-white/85";
  return (
    <div>
      <div className="os-label">{label}</div>
      <div className={`os-readout text-[13px] ${color}`}>{value}</div>
    </div>
  );
}

function km(v: number | null | undefined): string {
  return v == null || !Number.isFinite(v) ? "—" : `${v.toFixed(3)} km`;
}
