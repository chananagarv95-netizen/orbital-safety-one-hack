"use client";

import { useState } from "react";
import type { CompetitionRunConfig } from "@/api/client";
import type { RunStage } from "@/hooks/useMissionRun";
import { Play, Loader2, RotateCcw } from "lucide-react";

/* Public CelesTrak groups, smallest first. Every name here was verified against the live
   CelesTrak GP endpoint on 2026-09-12 (the previous list contained two names the endpoint
   rejects). Catalog sizes drift daily, so the band is indicative, not a promise.
   `minStepS` keeps a large group from being submitted at a step that exhausts memory:
   cost and memory grow with catalog size x horizon / step. */
/**
 * How old a cached copy of the public catalogue may be and still be used.
 *
 * The backend has always supported this per source (`max_cache_age_h` /
 * `allow_stale_cache`) and defaults to 2 h; Mission Control simply never sent
 * it, so a venue without outbound HTTPS failed at ingestion even though a
 * perfectly good 9-hour-old copy of the catalogue was on disk.
 *
 * Nothing here fabricates or relabels data: the backend still reports
 * from_cache / stale_cache_used / retrieved_utc / fetch_error, and the result
 * is labelled "cached" rather than "live" whenever the cache is used. The
 * last entry is the only one that will accept a copy older than the chosen
 * window, it is opt-in, and the backend marks anything it returns that way as
 * STALE with the upstream fetch_error attached.
 */
const CACHE_POLICIES = [
  { value: "live", label: "Live only — refuse cache older than 2 h", maxAgeH: 2, allowStale: false },
  { value: "day", label: "Accept cached public data up to 24 h", maxAgeH: 24, allowStale: false },
  { value: "demo", label: "Accept cached public data up to 72 h", maxAgeH: 72, allowStale: false },
  { value: "stale", label: "Last resort — any cached copy, marked STALE", maxAgeH: 72, allowStale: true },
] as const;

const CELESTRAK_GROUPS = [
  { value: "stations", label: "Space Stations (~20)", minStepS: 10 },
  { value: "gps-ops", label: "GPS Operational (~30)", minStepS: 10 },
  { value: "science", label: "Science (~45)", minStepS: 10 },
  { value: "weather", label: "Weather (~70)", minStepS: 10 },
  { value: "sarsat", label: "Search & Rescue (~85)", minStepS: 10 },
  { value: "cubesat", label: "CubeSats (~85)", minStepS: 10 },
  { value: "visual", label: "Brightest (~155)", minStepS: 10 },
  { value: "resource", label: "Earth Resources (~165)", minStepS: 10 },
  { value: "geo", label: "Geostationary (~565)", minStepS: 60 },
  { value: "starlink", label: "Starlink (~10 700 — very large)", minStepS: 300 },
  { value: "active", label: "All Active (~16 000 — very large)", minStepS: 300 },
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
  const [cachePolicy, setCachePolicy] = useState<string>("day");
  const [tleText, setTleText] = useState("");

  const busy = stage !== "idle" && stage !== "complete" && stage !== "error";
  const offline = tleText.trim().length > 0;
  const canSubmit = objectId.trim().length > 0 && !busy;

  const minStepS = offline ? 10 : (CELESTRAK_GROUPS.find((g) => g.value === group)?.minStepS ?? 10);
  // Submitting a 16 000-object catalog at a 60 s step is what exhausts backend memory, so the
  // step is raised to the group's floor rather than letting the run die mid-demo.
  const effectiveStepS = Math.max(stepS, minStepS);
  const stepRaised = effectiveStepS > stepS;

  const policy = CACHE_POLICIES.find((p) => p.value === cachePolicy) ?? CACHE_POLICIES[1];
  const cacheOptions = { max_cache_age_h: policy.maxAgeH, allow_stale_cache: policy.allowStale };

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    onStart({
      tracked_object_id: objectId.trim(),
      // Pasted element sets replace the download entirely — no network call, provenance
      // is reported by the backend as user-supplied.
      ...(offline
        ? { sources: [], tle_text: tleText.trim() }
        : {
            // A tracked object outside the chosen group is fetched as its own CATNR source.
            // Both carry the same explicitly chosen cache policy.
            sources: catnr.trim()
              ? [
                  { group, ...cacheOptions },
                  { catnr: catnr.trim(), ...cacheOptions },
                ]
              : [{ group, ...cacheOptions }],
          }),
      duration_h: durationH,
      step_s: effectiveStepS,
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
        <div className={offline ? "opacity-40 pointer-events-none" : undefined}>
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

        {/* Cache policy — the venue network is not guaranteed */}
        <div className={offline ? "opacity-40 pointer-events-none" : undefined}>
          <label className="block text-[10px] font-mono tracking-widest text-star-white/50 mb-1">
            PUBLIC DATA CACHE POLICY
          </label>
          <select
            value={cachePolicy}
            onChange={(e) => setCachePolicy(e.target.value)}
            disabled={busy}
            className="w-full bg-space-deep/80 border border-white/10 rounded-lg px-3 py-2 text-sm font-mono text-star-white focus:border-plasma-blue/50 focus:outline-none disabled:opacity-40 transition-colors"
          >
            {CACHE_POLICIES.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
          <p className="mt-1 text-[10px] font-mono text-star-white/35">
            {policy.allowStale
              ? "A copy older than 72 h may be used if CelesTrak cannot be reached. The result is labelled STALE CACHED COPY and carries the download error."
              : `CelesTrak is contacted only when the cached copy is older than ${policy.maxAgeH} h. Anything served from cache is labelled CACHED PUBLIC DATA, never live.`}
          </p>
        </div>

        {/* Optional CATNR recovery source */}
        <div className={offline ? "opacity-40 pointer-events-none" : undefined}>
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

        {/* Offline / user-supplied element sets — the venue network is not guaranteed */}
        <div>
          <label className="block text-[10px] font-mono tracking-widest text-star-white/50 mb-1">
            ELEMENT SETS — OFFLINE FALLBACK (OPTIONAL)
          </label>
          <textarea
            value={tleText}
            onChange={(e) => setTleText(e.target.value)}
            placeholder={"Paste TLE text to run without a download.\nNAME\n1 ...\n2 ..."}
            rows={offline ? 5 : 2}
            spellCheck={false}
            disabled={busy}
            className="w-full bg-space-deep/80 border border-white/10 rounded-lg px-3 py-2 text-[11px] font-mono text-star-white placeholder:text-star-white/25 focus:border-plasma-blue/50 focus:outline-none disabled:opacity-40 transition-colors resize-y"
          />
          <p className="mt-1 text-[10px] font-mono text-star-white/35">
            {offline ? (
              <span className="text-warn-amber/80">
                Using pasted element sets — no data will be downloaded, and the backend reports the
                provenance as user-supplied.
              </span>
            ) : (
              "Leave empty to download from CelesTrak. Paste element sets when the network is unavailable or when analysing a supplied catalog."
            )}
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

        {stepRaised && (
          <p className="text-[10px] font-mono text-warn-amber/80 leading-relaxed">
            Step raised to {effectiveStepS} s for this group — {stepS} s over a catalog this size
            exhausts backend memory. The screening gate widens with the step, so detection is not
            traded away.
          </p>
        )}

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
