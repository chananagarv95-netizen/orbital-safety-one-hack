"use client";

import { useState } from "react";
import type { CompetitionRunConfig } from "@/api/client";
import type { RunStage } from "@/hooks/useMissionRun";
import { Play, Loader2, RotateCcw } from "lucide-react";

/* Public CelesTrak groups, smallest first. The default is deliberately a small group: cost and
   memory grow with catalog size x horizon / step. The operator picks the real one at runtime. */
const CELESTRAK_GROUPS = [
  { value: "stations", label: "Space Stations (small)" },
  { value: "weather", label: "Weather (small)" },
  { value: "noaa", label: "NOAA (small)" },
  { value: "science", label: "Science (small)" },
  { value: "last-30-days", label: "Last 30 Days (medium)" },
  { value: "starlink", label: "Starlink (large)" },
  { value: "active", label: "Active Satellites (very large)" },
];

interface Props {
  stage: RunStage;
  onStart: (config: CompetitionRunConfig) => void;
  onReset: () => void;
}

export default function RunConfigurator({ stage, onStart, onReset }: Props) {
  const [objectId, setObjectId] = useState("");
  const [group, setGroup] = useState("stations");
  const [durationH, setDurationH] = useState(24);
  const [screeningKm, setScreeningKm] = useState(10);
  const [stepS, setStepS] = useState(60);
  const [catnr, setCatnr] = useState("");

  const busy = stage !== "idle" && stage !== "complete" && stage !== "error";
  const canSubmit = objectId.trim().length > 0 && !busy;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    onStart({
      tracked_object_id: objectId.trim(),
      // A tracked object that is not inside the chosen group is fetched as its own CATNR source.
      sources: catnr.trim() ? [{ group }, { catnr: catnr.trim() }] : [{ group }],
      duration_h: durationH,
      step_s: stepS,
      screening_radius_km: screeningKm,
      tracked_object_maneuverable: true,
      run_maneuver_search: true,
    });
  }

  return (
    <section className="glass-panel rounded-xl p-5">
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-orbitron text-sm tracking-[0.14em] text-star-white/90">
          RUN CONFIGURATION
        </h2>
        {(stage === "complete" || stage === "error") && (
          <button
            onClick={onReset}
            className="flex items-center gap-1.5 text-xs font-mono text-star-white/60 hover:text-plasma-blue transition-colors"
          >
            <RotateCcw size={12} /> RESET
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Tracked Object */}
        <div>
          <label className="block text-[10px] font-mono tracking-widest text-star-white/50 mb-1">
            TRACKED OBJECT ID (NORAD){" "}
            <span className="text-alert-red">* REQUIRED</span>
          </label>
          <input
            type="text"
            value={objectId}
            onChange={(e) => setObjectId(e.target.value)}
            placeholder="NORAD catalog number — you choose this at runtime"
            disabled={busy}
            className="w-full bg-space-deep/80 border border-white/10 rounded-lg px-3 py-2 text-sm font-mono text-star-white placeholder:text-star-white/25 focus:border-plasma-blue/50 focus:outline-none disabled:opacity-40 transition-colors"
          />
          <p className="mt-1 text-[10px] font-mono text-star-white/35">
            No object is preselected. It must be present in the source group below.
          </p>
        </div>

        {/* CelesTrak Group */}
        <div>
          <label className="block text-[10px] font-mono tracking-widest text-star-white/50 mb-1">
            CELESTRAK SOURCE GROUP
          </label>
          <select
            value={group}
            onChange={(e) => setGroup(e.target.value)}
            disabled={busy}
            className="w-full bg-space-deep/80 border border-white/10 rounded-lg px-3 py-2 text-sm font-mono text-star-white focus:border-plasma-blue/50 focus:outline-none disabled:opacity-40 transition-colors"
          >
            {CELESTRAK_GROUPS.map((g) => (
              <option key={g.value} value={g.value}>
                {g.label}
              </option>
            ))}
          </select>
        </div>

        {/* Optional CATNR recovery source */}
        <div>
          <label className="block text-[10px] font-mono tracking-widest text-star-white/50 mb-1">
            ADDITIONAL CATNR SOURCE (OPTIONAL)
          </label>
          <input
            type="text"
            value={catnr}
            onChange={(e) => setCatnr(e.target.value)}
            placeholder="fetch one catalog number as a second source"
            disabled={busy}
            className="w-full bg-space-deep/80 border border-white/10 rounded-lg px-3 py-2 text-sm font-mono text-star-white placeholder:text-star-white/25 focus:border-plasma-blue/50 focus:outline-none disabled:opacity-40 transition-colors"
          />
          <p className="mt-1 text-[10px] font-mono text-star-white/35">
            Use when the tracked object is not inside the selected group — the backend loads both
            sources and keeps the maneuverable designation.
          </p>
        </div>

        {/* Duration + Screening + Step */}
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="block text-[10px] font-mono tracking-widest text-star-white/50 mb-1">
              DURATION (HOURS)
            </label>
            <input
              type="number"
              value={durationH}
              onChange={(e) => setDurationH(Number(e.target.value))}
              min={1}
              max={168}
              disabled={busy}
              className="w-full bg-space-deep/80 border border-white/10 rounded-lg px-3 py-2 text-sm font-mono text-star-white focus:border-plasma-blue/50 focus:outline-none disabled:opacity-40 transition-colors"
            />
          </div>
          <div>
            <label className="block text-[10px] font-mono tracking-widest text-star-white/50 mb-1">
              SCREENING RADIUS (KM)
            </label>
            <input
              type="number"
              value={screeningKm}
              onChange={(e) => setScreeningKm(Number(e.target.value))}
              min={1}
              max={100}
              disabled={busy}
              className="w-full bg-space-deep/80 border border-white/10 rounded-lg px-3 py-2 text-sm font-mono text-star-white focus:border-plasma-blue/50 focus:outline-none disabled:opacity-40 transition-colors"
            />
          </div>
          <div>
            <label className="block text-[10px] font-mono tracking-widest text-star-white/50 mb-1">
              STEP (SECONDS)
            </label>
            <input
              type="number"
              value={stepS}
              onChange={(e) => setStepS(Number(e.target.value))}
              min={10}
              max={600}
              step={10}
              disabled={busy}
              className="w-full bg-space-deep/80 border border-white/10 rounded-lg px-3 py-2 text-sm font-mono text-star-white focus:border-plasma-blue/50 focus:outline-none disabled:opacity-40 transition-colors"
            />
          </div>
        </div>

        <p className="text-[10px] font-mono text-star-white/35 leading-relaxed">
          Backend cost grows with catalog size x horizon / step. Large groups need a coarser step
          (e.g. 300 s); the screening gate widens with the step, so detection is not traded away.
        </p>

        {/* Submit */}
        <button
          type="submit"
          disabled={!canSubmit}
          className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg font-orbitron text-sm tracking-wider transition-all
            bg-plasma-blue/20 border border-plasma-blue/40 text-plasma-blue
            hover:bg-plasma-blue/30 hover:border-plasma-blue/60
            disabled:opacity-30 disabled:cursor-not-allowed"
        >
          {busy ? (
            <>
              <Loader2 size={16} className="animate-spin" /> RUNNING…
            </>
          ) : (
            <>
              <Play size={16} /> RUN ANALYSIS
            </>
          )}
        </button>
      </form>
    </section>
  );
}
