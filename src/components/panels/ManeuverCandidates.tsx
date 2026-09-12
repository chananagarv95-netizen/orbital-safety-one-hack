"use client";

/**
 * The maneuver search space the backend actually evaluated: the selected candidate and the
 * ranked alternatives it returned. Nothing is generated here — if the backend returned no
 * candidates, this panel says so.
 */

import type { ManeuverSummary } from "@/api/client";
import { Check, Minus, Target } from "lucide-react";

interface Props {
  maneuver: ManeuverSummary | null | undefined;
  selectedId?: string | null;
}

export default function ManeuverCandidates({ maneuver, selectedId }: Props) {
  if (!maneuver) return null;

  const candidates = maneuver.top_candidates ?? [];
  const chosen = selectedId ?? maneuver.selected?.id ?? null;

  return (
    <section className="glass-panel rounded-xl p-5 space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-orbitron text-sm tracking-[0.14em] text-star-white/90">MANEUVER SEARCH</h2>
        <span className="text-[10px] font-mono text-star-white/40">
          {maneuver.evaluated_count} evaluated · {maneuver.compute_time_s.toFixed(1)} s
        </span>
      </div>

      {maneuver.maneuvering_object_id ? (
        <div className="text-[10px] font-mono text-star-white/45 leading-relaxed">
          {maneuver.maneuvering_object_rationale[0]}
        </div>
      ) : (
        <div className="flex items-start gap-2 text-xs font-mono text-warn-amber/80">
          <Minus size={12} className="mt-0.5 shrink-0" />
          {maneuver.maneuvering_object_rationale[0] ?? "No maneuverable object for this encounter."}
        </div>
      )}

      {candidates.length > 0 && (
        <>
          <div className="grid grid-cols-[1fr_auto_auto_auto] gap-x-3 gap-y-1 text-[10px] font-mono">
            <div className="tracking-widest text-star-white/35">OPTION</div>
            <div className="tracking-widest text-star-white/35 text-right">Δv m/s</div>
            <div className="tracking-widest text-star-white/35 text-right">MISS km</div>
            <div className="tracking-widest text-star-white/35 text-right">TARGET</div>

            {candidates.map((c) => {
              const isChosen = c.id === chosen;
              return (
                <div key={c.id} className="contents">
                  <div className={isChosen ? "text-plasma-blue" : "text-star-white/60"}>
                    {isChosen && <Target size={9} className="inline mb-0.5 mr-1" />}
                    {c.direction.replace(/_/g, " ").toLowerCase()} @ {c.lead_time_rev.toFixed(2)} rev
                  </div>
                  <div className={`text-right ${isChosen ? "text-plasma-blue" : "text-star-white/60"}`}>
                    {c.delta_v_magnitude_m_s.toFixed(3)}
                  </div>
                  <div className={`text-right ${isChosen ? "text-plasma-blue" : "text-star-white/60"}`}>
                    {c.predicted_miss_distance_km != null ? c.predicted_miss_distance_km.toFixed(3) : "—"}
                  </div>
                  <div className="text-right">
                    {c.meets_target && c.feasible ? (
                      <Check size={11} className="inline text-lock-green" />
                    ) : (
                      <Minus size={11} className="inline text-star-white/25" />
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="text-[10px] font-mono text-star-white/35 leading-relaxed border-t border-white/5 pt-2">
            {maneuver.meeting_target_count} of {maneuver.candidate_count} option(s) meet the target ·{" "}
            {maneuver.objective.split(".")[0]}.
          </div>
        </>
      )}

      {maneuver.selection_rationale.length > 0 && (
        <div className="space-y-1 text-[10px] font-mono text-star-white/50 leading-relaxed">
          {maneuver.selection_rationale.slice(0, 3).map((line, i) => (
            <p key={i}>{line}</p>
          ))}
        </div>
      )}
    </section>
  );
}
