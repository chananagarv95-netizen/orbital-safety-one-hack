"use client";

/**
 * Verification + the safety decision.
 *
 * SAFE GATE: the badge is driven ONLY by decision.safe_label_allowed, which the backend sets
 * exclusively when verification_status is VERIFIED_SAFE and safe is true. Low Pc, a larger miss,
 * an existing maneuver, or a successful HTTP call never imply SAFE here.
 */

import type { CompetitionRunResult, ConjunctionSnapshot } from "@/api/client";
import {
  CheckCircle2,
  XCircle,
  ShieldCheck,
  ShieldX,
  ShieldQuestion,
  AlertTriangle,
  Info,
  ArrowRight,
} from "lucide-react";

export default function VerificationPanel({ result }: { result: CompetitionRunResult | null }) {
  if (!result) return null;

  const { verification, counterfactual, maneuver } = result;
  const decision = result.run?.decision;
  if (!verification && !decision) return null;

  // The single source of truth. Never inferred from risk, Pc, miss distance or HTTP success.
  const safeAllowed = decision?.safe_label_allowed === true;
  const selected = maneuver?.selected ?? null;
  /* Three honest states: verified safe, verified-but-not-cleared, or nothing verified yet.
     "Nothing verified" is neutral, not an alarm — but it is never green either. */
  const badge = safeAllowed
    ? {
        tone: "bg-lock-green/10 border-lock-green/30",
        text: "text-lock-green",
        label: "VERIFIED SAFE",
        icon: <ShieldCheck size={22} className="text-lock-green" />,
      }
    : verification
      ? {
          tone: "bg-alert-red/10 border-alert-red/30",
          text: "text-alert-red",
          label: "NOT VERIFIED SAFE",
          icon: <ShieldX size={22} className="text-alert-red" />,
        }
      : {
          tone: "bg-white/5 border-white/10",
          text: "text-star-white/70",
          label: "NO VERIFIED MANEUVER",
          icon: <ShieldQuestion size={22} className="text-star-white/50" />,
        };

  return (
    <section className="glass-panel rounded-xl p-5 space-y-4">
      <h2 className="font-orbitron text-sm tracking-[0.14em] text-star-white/90">VERIFICATION &amp; SAFETY</h2>

      {/* SAFE / NOT SAFE — authoritative */}
      <div className={`flex items-center gap-3 px-4 py-3 rounded-lg border ${badge.tone}`}>
        {badge.icon}
        <div className="min-w-0">
          <div className={`font-orbitron text-sm tracking-wider ${badge.text}`}>{badge.label}</div>
          <div className="text-[10px] font-mono text-star-white/50 mt-0.5">
            {decision?.action?.replace(/_/g, " ") ?? "—"}
            {verification ? ` · ${verification.verification_status}` : ""}
          </div>
        </div>
      </div>

      {decision?.statement && (
        <p className="text-xs font-mono text-star-white/60 leading-relaxed">{decision.statement}</p>
      )}

      {/* Counterfactual: do nothing vs act */}
      {counterfactual && (
        <div className="space-y-2 border-t border-white/5 pt-3">
          <h3 className="text-[10px] font-mono tracking-widest text-star-white/40">
            WITHOUT MANEUVER → WITH MANEUVER
          </h3>
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            <SnapshotBox snapshot={counterfactual.do_nothing} title="DO NOTHING" tone="bad" />
            <ArrowRight size={14} className="text-star-white/30" />
            {counterfactual.with_maneuver ? (
              <SnapshotBox
                snapshot={counterfactual.with_maneuver}
                title="WITH MANEUVER"
                tone={safeAllowed ? "good" : "warn"}
              />
            ) : (
              <div className="rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-[10px] font-mono text-star-white/40">
                No verified maneuver
              </div>
            )}
          </div>
        </div>
      )}

      {/* Selected maneuver */}
      {selected && (
        <div className="space-y-2 border-t border-white/5 pt-3">
          <h3 className="text-[10px] font-mono tracking-widest text-star-white/40">SELECTED MANEUVER</h3>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs font-mono">
            <Stat label="DIRECTION" value={selected.direction.replace(/_/g, " ").toLowerCase()} />
            <Stat label="Δv" value={`${fmt(selected.delta_v_magnitude_m_s)} m/s`} />
            <Stat label="BURN TIME" value={formatUtc(selected.maneuver_time_utc)} />
            <Stat label="LEAD TIME" value={`${(selected.lead_time_s / 60).toFixed(0)} min`} />
            <Stat label="PREDICTED MISS" value={`${fmt(selected.predicted_miss_distance_km)} km`} />
            <Stat label="PROPELLANT" value={`${fmt(selected.cost.delta_v_m_s)} m/s · ${fmt(selected.cost.propellant_kg)} kg`} />
          </div>
          <p className="text-[10px] font-mono text-star-white/35">{selected.model_fidelity}</p>
        </div>
      )}

      {/* Verification checks */}
      {verification && (
        <div className="space-y-2 border-t border-white/5 pt-3">
          <div className="flex items-center justify-between text-[10px] font-mono">
            <h3 className="tracking-widest text-star-white/40">VERIFICATION CHECKS</h3>
            <span className="text-star-white/40">
              {verification.passed_check_count}/{verification.checks.length} passed
            </span>
          </div>
          {verification.checks.map((check) => (
            <div key={check.name} className="flex items-start gap-2 text-xs font-mono">
              {check.passed ? (
                <CheckCircle2 size={13} className="mt-0.5 text-lock-green shrink-0" />
              ) : (
                <XCircle size={13} className="mt-0.5 text-alert-red shrink-0" />
              )}
              <div className="min-w-0">
                <span className="text-star-white/70">{check.name.replace(/_/g, " ")}</span>
                {check.detail && <span className="text-star-white/40 ml-1">— {check.detail}</span>}
              </div>
            </div>
          ))}

          {verification.risk_reduction && (
            <div className="text-[10px] font-mono text-star-white/55">
              risk {verification.risk_reduction.risk_score_before.toFixed(1)} →{" "}
              {verification.risk_reduction.risk_score_after.toFixed(1)} · Pc{" "}
              {verification.risk_reduction.pc_before.toExponential(2)} →{" "}
              {verification.risk_reduction.pc_after.toExponential(2)}
            </div>
          )}

          <div className="text-[10px] font-mono text-star-white/55">
            post-maneuver re-screen: {verification.new_event_count} new conjunction(s) above the allowed level
            {verification.post_horizon_worst_level
              ? ` · worst remaining ${verification.post_horizon_worst_level}`
              : ""}
          </div>

          <div className="text-[10px] font-mono text-star-white/45 flex items-start gap-1.5">
            <Info size={11} className="mt-0.5 shrink-0" />
            {verification.catalog_rescreen_statement}
          </div>
        </div>
      )}

      {/* Disclaimers */}
      {result.run?.disclaimers?.length > 0 && (
        <div className="border-t border-white/5 pt-3 space-y-1">
          {result.run.disclaimers.map((d, i) => (
            <div key={i} className="flex items-start gap-1.5 text-[10px] font-mono text-star-white/35">
              <AlertTriangle size={10} className="mt-0.5 shrink-0 text-warn-amber/50" />
              {d}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/* ---- helpers ---- */

function SnapshotBox({
  snapshot,
  title,
  tone,
}: {
  snapshot: ConjunctionSnapshot;
  title: string;
  tone: "good" | "warn" | "bad";
}) {
  const color =
    tone === "good" ? "text-lock-green" : tone === "warn" ? "text-warn-amber" : "text-alert-red";
  const border =
    tone === "good" ? "border-lock-green/25" : tone === "warn" ? "border-warn-amber/25" : "border-alert-red/25";
  return (
    <div className={`rounded-lg border ${border} bg-white/5 px-2.5 py-1.5 space-y-0.5`}>
      <div className="text-[9px] font-mono tracking-widest text-star-white/40">{title}</div>
      <div className={`text-xs font-mono ${color}`}>{fmt(snapshot.miss_distance_km)} km</div>
      <div className="text-[10px] font-mono text-star-white/50">
        Pc {snapshot.pc_used.toExponential(2)} · {snapshot.risk_level}
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[10px] tracking-widest text-star-white/40">{label}</div>
      <div className="text-star-white/80 truncate">{value}</div>
    </div>
  );
}

function fmt(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "—";
  if (v === 0) return "0";
  return Math.abs(v) < 0.01 ? v.toExponential(2) : v.toFixed(3);
}

function formatUtc(v: string | null | undefined): string {
  if (!v) return "—";
  return v.replace("T", " ").replace(/\.\d+/, "");
}
