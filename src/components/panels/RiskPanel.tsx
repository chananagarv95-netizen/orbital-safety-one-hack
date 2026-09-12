"use client";

/**
 * Conjunction + risk. Answers "what makes this encounter risky?" with the backend's own
 * factor breakdown. Factor `bar` is an integer 0-10 from the backend — width = bar / 10.
 */

import type { CompetitionRunResult, RiskLevel } from "@/api/client";
import { AlertTriangle, Shield, ShieldAlert, ShieldCheck, Info } from "lucide-react";

/* Exactly the backend's risk levels — no invented tiers. */
const LEVEL_STYLE: Record<RiskLevel, { bg: string; border: string; text: string; icon: typeof Shield }> = {
  LOW: { bg: "bg-lock-green/10", border: "border-lock-green/30", text: "text-lock-green", icon: ShieldCheck },
  WATCH: { bg: "bg-signal-gold/10", border: "border-signal-gold/30", text: "text-signal-gold", icon: Shield },
  ELEVATED: { bg: "bg-warn-amber/10", border: "border-warn-amber/30", text: "text-warn-amber", icon: ShieldAlert },
  CRITICAL: { bg: "bg-alert-red/15", border: "border-alert-red/50", text: "text-alert-red", icon: AlertTriangle },
};

const NEUTRAL_STYLE = {
  bg: "bg-white/5",
  border: "border-white/10",
  text: "text-star-white/60",
  icon: Shield,
};

export default function RiskPanel({ result }: { result: CompetitionRunResult | null }) {
  if (!result) return null;

  const { conjunction, risk, uncertainty } = result;
  if (!conjunction && !risk) return null;

  const style = risk ? LEVEL_STYLE[risk.risk_level] : NEUTRAL_STYLE;
  const Icon = style.icon;

  return (
    <section className="glass-panel rounded-xl p-5 space-y-4">
      <h2 className="font-orbitron text-sm tracking-[0.14em] text-star-white/90">CONJUNCTION &amp; RISK</h2>

      {/* Level + score */}
      <div className={`flex items-center gap-3 px-3 py-2 rounded-lg ${style.bg} border ${style.border}`}>
        <Icon size={18} className={style.text} />
        <span className={`font-orbitron text-sm tracking-wider ${style.text}`}>
          {risk?.risk_level ?? "—"}
        </span>
        {risk && (
          <span className="ml-auto text-[10px] font-mono text-star-white/50">
            score {risk.risk_score.toFixed(1)} · confidence {risk.confidence_level.toLowerCase()}
          </span>
        )}
      </div>

      {/* Encounter geometry */}
      {conjunction && (
        <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs font-mono">
          <Stat label="TCA" value={formatUtc(conjunction.tca_utc)} />
          <Stat label="TIME TO TCA" value={`${(conjunction.time_to_tca_s / 3600).toFixed(1)} h`} />
          <Stat label="MISS DISTANCE" value={`${fmt(conjunction.miss_distance_km)} km`} />
          <Stat label="REL. VELOCITY" value={`${fmt(conjunction.relative_speed_km_s)} km/s`} />
          <Stat label="GEOMETRY" value={conjunction.encounter_class.replace(/_/g, "-").toLowerCase()} />
          <Stat label="SECONDARY" value={conjunction.secondary_name || conjunction.secondary_id} />
        </div>
      )}

      {/* Pc under an assumed covariance */}
      {risk && (
        <div className="text-xs font-mono text-star-white/70 space-y-0.5">
          <div>
            <span className="text-star-white/40">Pc (assumed covariance): </span>
            {risk.pc_used.toExponential(2)}
          </div>
          <div className="text-[10px] text-star-white/40">{risk.pc_basis}</div>
        </div>
      )}

      {/* Factor breakdown — the "why" */}
      {risk && risk.factors.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-[10px] font-mono tracking-widest text-star-white/40">
            WHAT MAKES THIS ENCOUNTER RISKY
          </h3>
          {risk.factors.map((f) => (
            <div key={f.name} className="space-y-1">
              <div className="flex items-baseline justify-between text-[10px] font-mono gap-2">
                {/* Truncate rather than wrap: a two-line factor name collided
                    with the right-aligned value in the narrow analysis column. */}
                <span className="text-star-white/70 truncate" title={f.name}>
                  {f.name}
                </span>
                <span className="text-star-white/35 shrink-0">
                  {fmt(f.raw_value)} {f.raw_unit} · {f.role}
                </span>
              </div>
              <div className="h-1.5 bg-white/5 rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${Math.min(Math.max(f.bar / 10, 0), 1) * 100}%`,
                    backgroundColor:
                      f.bar > 7
                        ? "var(--color-alert-red)"
                        : f.bar > 4
                          ? "var(--color-warn-amber)"
                          : "var(--color-orbit-cyan)",
                  }}
                />
              </div>
              <p className="text-[10px] font-mono text-star-white/40 leading-relaxed">{f.statement}</p>
            </div>
          ))}
        </div>
      )}

      {/* Uncertainty */}
      {uncertainty && (
        <div className="space-y-1 text-[10px] font-mono text-star-white/50 border-t border-white/5 pt-3">
          <h3 className="tracking-widest text-star-white/40">UNCERTAINTY</h3>
          <div>
            1σ encounter-plane ellipse {fmt(uncertainty.encounter_plane_sigma_major_km)} ×{" "}
            {fmt(uncertainty.encounter_plane_sigma_minor_km)} km · miss ={" "}
            {uncertainty.mahalanobis_miss.toFixed(2)}σ
          </div>
          {uncertainty.dilution_region && (
            <div className="text-warn-amber/80">
              Dilution region — a low Pc here reflects poor knowledge, not a safe geometry; the score uses
              the conservative bound.
            </div>
          )}
          {!uncertainty.short_encounter_valid && (
            <div className="text-warn-amber/80">
              Long/slow encounter — the straight-line Pc assumption is degraded.
            </div>
          )}
          <div className="text-star-white/35">{uncertainty.model}</div>
        </div>
      )}

      {/* Engine explanation */}
      {risk && risk.explanation.length > 0 && (
        <div className="space-y-1 text-xs font-mono text-star-white/60 border-t border-white/5 pt-3">
          <h3 className="text-[10px] tracking-widest text-star-white/40 flex items-center gap-1">
            <Info size={10} /> ENGINE EXPLANATION
          </h3>
          {risk.explanation.map((line, i) => (
            <p key={i} className="leading-relaxed">
              {line}
            </p>
          ))}
        </div>
      )}

      {/* Caveats */}
      {risk && risk.caveats.length > 0 && (
        <div className="space-y-1 text-[10px] font-mono text-star-white/40">
          <h3 className="tracking-widest">CAVEATS</h3>
          {risk.caveats.map((c, i) => (
            <p key={i}>⚠ {c}</p>
          ))}
        </div>
      )}
    </section>
  );
}

/* ---- helpers ---- */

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
