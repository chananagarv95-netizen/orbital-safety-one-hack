"use client";

/**
 * Overview — the front door.
 *
 * A judge has about fifteen seconds here. The page answers, in order: what
 * problem this solves, what it actually computes, what it refuses to claim,
 * and where to go next.
 *
 * The hero visual is explicitly labelled as an illustration. The only live
 * numbers on this page come from GET /health — what the engine reports about
 * ITSELF. No orbital result is shown here, because no analysis has been run.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  ArrowRight,
  Radar,
  ShieldCheck,
  Rocket,
  Binoculars,
  Sigma,
  GitCompareArrows,
  ScrollText,
} from "lucide-react";
import Wordmark from "@/components/brand/Wordmark";
import { PRODUCT, AUTHORITY_NOTE } from "@/lib/brand";
import { emitCompanionSignal, type CompanionSignal } from "@/components/companion/companionSignal";
import { healthCheck, type BackendHealth } from "@/api/client";
import {
  FOCUS_LABEL,
  type CinematicSceneHandle,
  type OrbitalFocus,
} from "@/components/orbital/cinematic/CinematicSceneMount";
import { FramingControls, HudToggle } from "@/components/orbital/ViewControls";

const CinematicSceneMount = dynamic(
  () => import("@/components/orbital/cinematic/CinematicSceneMount"),
  { ssr: false },
);

/** How long the scene holds the frame before the identity fades in. */
const HERO_REVEAL_MS = 10_000;

const PIPELINE = [
  { icon: <Binoculars size={15} />, title: "Screen", body: "Public element sets propagated with SGP4, then screened all-pairs through a conservative coarse gate." },
  { icon: <Radar size={15} />, title: "Refine", body: "Candidate minima refined to time of closest approach, with full encounter geometry." },
  { icon: <Sigma size={15} />, title: "Assess", body: "Collision probability under an assumed covariance, plus an explainable risk score with per-factor reasoning." },
  { icon: <Rocket size={15} />, title: "Solve", body: "A lead-time × direction × Δv grid searched for the smallest burn that clears the target miss distance." },
  { icon: <ShieldCheck size={15} />, title: "Verify", body: "The chosen burn re-propagated under two dynamics models and re-screened against the whole catalog." },
  { icon: <GitCompareArrows size={15} />, title: "Compare", body: "A do-nothing versus with-maneuver counterfactual, so the decision is auditable." },
];

export default function OverviewPage() {
  const [health, setHealth] = useState<BackendHealth | null>(null);
  const [probed, setProbed] = useState(false);
  const [focus, setFocus] = useState<OrbitalFocus>("orbit");
  // The page opens on the scene, not on the copy. The identity is revealed
  // after HERO_REVEAL_MS — see the reveal effect below.
  const [hudVisible, setHudVisible] = useState(false);
  const sceneRef = useRef<CinematicSceneHandle>(null);
  /** Set once the viewer takes control, so the timer never fights them. */
  const revealOverridden = useRef(false);
  /** Read by onSceneReady, which fires after this component has already rendered. */
  const hudVisibleRef = useRef(hudVisible);

  // Hiding the panel is not a CSS trick: the scene is told that the width is
  // now its own, so it re-composes and eases into the new framing.
  useEffect(() => {
    hudVisibleRef.current = hudVisible;
    sceneRef.current?.setComposition(hudVisible ? 1 : 0);
  }, [hudVisible]);

  /**
   * The scene is code-split, so it finishes loading AFTER the first
   * composition effect has run — that call lands on a null ref and is lost,
   * leaving the scene in its default panel-showing framing while the page is
   * actually showing no panel. Re-applying on ready is what makes the opening
   * frame the full-scene composition rather than the panel one.
   */
  const handleSceneReady = useCallback(() => {
    sceneRef.current?.setComposition(hudVisibleRef.current ? 1 : 0);
  }, []);

  /**
   * Cinematic introduction: the scene holds the frame alone, then the product
   * identity fades in.
   *
   * The timer only ever ADDS the panel, and only if the viewer has not already
   * taken control. Nothing here gates interaction — the scene owns its own
   * renderer and input handling and is live from the first frame, so a drag,
   * a zoom or a framing button at t = 1 s works exactly as it does at t = 30 s.
   */
  useEffect(() => {
    const id = setTimeout(() => {
      if (!revealOverridden.current) setHudVisible(true);
    }, HERO_REVEAL_MS);
    return () => clearTimeout(id);
  }, []);

  /** Any manual toggle takes ownership of the panel away from the timer. */
  const toggleHud = useCallback(() => {
    revealOverridden.current = true;
    setHudVisible((v) => !v);
  }, []);

  const selectFraming = useCallback((mode: OrbitalFocus) => {
    setFocus(mode);
    sceneRef.current?.setPerspective(mode);
    // Tell the HUD companion the framing changed; the camera move is unaffected.
    emitCompanionSignal(`focus-${mode}` as CompanionSignal);
  }, []);

  const resetView = useCallback(() => {
    revealOverridden.current = true;
    setHudVisible(true);
    setFocus("orbit");
    sceneRef.current?.setPerspective("orbit");
    emitCompanionSignal("focus-reset");
  }, []);

  useEffect(() => {
    let alive = true;
    healthCheck()
      .then((h) => alive && setHealth(h))
      .catch(() => alive && setHealth(null))
      .finally(() => alive && setProbed(true));
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="relative">
      {/* ---------------- hero ---------------- */}
      <section className="relative min-h-[calc(100vh-4rem)] flex items-center overflow-hidden">
        <div className="absolute inset-0 os-grid opacity-40" />

        {/* The scene IS the hero. It owns its own renderer and picking, so it
            stays interactive; only the gradient above it is pointer-transparent. */}
        <div className="absolute inset-0">
          <div className="h-full w-full">
            <CinematicSceneMount ref={sceneRef} onSelect={setFocus} onReady={handleSceneReady} />
          </div>
          {/* Legibility scrim over the copy column. Pointer-transparent, so the
              scene underneath stays draggable across the whole hero. */}
          <div
            className={`absolute inset-0 pointer-events-none transition-opacity duration-700 ${
              hudVisible ? "opacity-100" : "opacity-0"
            }`}
            style={{
              background:
                "linear-gradient(to right, rgba(4,6,15,0.94) 0%, rgba(4,6,15,0.88) 26%, rgba(4,6,15,0.55) 44%, rgba(4,6,15,0) 64%)",
            }}
          />
          <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-void to-transparent pointer-events-none" />
        </div>

        <div className="relative max-w-[1720px] mx-auto px-4 sm:px-6 lg:px-8 w-full pointer-events-none">
          <div
            aria-hidden={!hudVisible}
            /* Vertical padding is reduced on short viewports: at 720 px the
               copy block grew the hero past the fold and pushed the framing
               controls off screen. */
            className={`max-w-2xl py-8 xl:py-16 transition-all duration-700 ease-out ${
              hudVisible
                ? "opacity-100 translate-x-0"
                : "pointer-events-none -translate-x-6 opacity-0"
            }`}
          >
            <Wordmark size={40} showTagline />

            <h1 className="mt-9 font-orbitron text-3xl sm:text-4xl lg:text-[2.9rem] leading-[1.14] text-star-white">
              {PRODUCT.promise[0]}
              <br />
              {PRODUCT.promise[1]}
              <br />
              <span className="text-orbit-cyan">{PRODUCT.promise[2]}</span>
            </h1>

            <p className="mt-6 text-sm sm:text-[15px] leading-relaxed text-star-white/65 max-w-xl">
              Every operational satellite shares its orbit with tens of thousands of tracked
              objects. This system takes public orbital element sets, finds the encounters that
              matter, explains why they matter, searches for the smallest avoidance maneuver that
              resolves one — and then tries to prove that the maneuver actually works.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3 pointer-events-auto">
              <Link
                href="/mission-control"
                className="group flex items-center gap-2 px-5 py-3 rounded-lg bg-orbit-cyan/15 border border-orbit-cyan/40 text-orbit-cyan font-orbitron text-sm tracking-wider hover:bg-orbit-cyan/25 hover:border-orbit-cyan/60 transition-colors"
              >
                <Radar size={16} />
                OPEN MISSION CONTROL
                <ArrowRight size={15} className="group-hover:translate-x-0.5 transition-transform" />
              </Link>
              <Link
                href="/methodology"
                className="flex items-center gap-2 px-5 py-3 rounded-lg border border-white/12 text-star-white/75 font-orbitron text-sm tracking-wider hover:border-white/25 hover:text-star-white transition-colors"
              >
                <ScrollText size={16} />
                METHODOLOGY
              </Link>
            </div>

            {/* Engine self-report — the only live figures on this page */}
            <div className="mt-9 flex flex-wrap items-center gap-x-7 gap-y-3 os-readout text-[11px]">
              <EngineStat
                label="ANALYSIS ENGINE"
                value={!probed ? "checking…" : health ? `online · v${health.version}` : "offline"}
                tone={!probed ? "dim" : health ? "good" : "bad"}
              />
              <EngineStat
                label="SGP4"
                value={health ? (health.sgp4_accelerated ? "vectorised" : "scalar") : "—"}
                tone="dim"
              />
              <EngineStat
                label="OBJECTS RESIDENT"
                value={health ? String(health.catalog_object_count) : "—"}
                tone="dim"
              />
              {/* Mirrors the scene's own picking state — click an object in the
                  viewport and this follows it. */}
              <EngineStat label="VIEWPORT FRAMING" value={FOCUS_LABEL[focus]} tone="dim" />
            </div>

            <p className="mt-5 text-[10px] font-mono text-star-white/35 max-w-lg leading-relaxed">
              Illustrative orbital-safety scenario — drag to orbit, scroll to zoom, click an object
              to fly to it. The geometry here is chosen for legibility, not computed: real
              trajectories, conjunctions and maneuvers appear only in Mission Control, where they
              come from the backend.
            </p>
          </div>
        </div>

        {/* Viewport chrome. Sits above the scene, but only the controls
            themselves take pointer events, so the scene stays draggable
            everywhere around them. */}
        <div className="pointer-events-none absolute inset-0 z-20">
          <div className="pointer-events-auto absolute right-4 top-6 sm:right-6 lg:right-8">
            <HudToggle visible={hudVisible} onToggle={toggleHud} />
          </div>
          <div className="pointer-events-auto absolute bottom-6 left-1/2 -translate-x-1/2 sm:bottom-8">
            <FramingControls focus={focus} onSelect={selectFraming} onReset={resetView} />
          </div>
        </div>
      </section>

      {/* ---------------- what it computes ---------------- */}
      <section className="relative border-t border-white/[0.06] bg-void/60">
        <div className="max-w-[1720px] mx-auto px-4 sm:px-6 lg:px-8 py-16">
          <div className="os-label mb-2">THE PIPELINE</div>
          <h2 className="font-orbitron text-xl sm:text-2xl text-star-white mb-3">
            From public element sets to a verified decision
          </h2>
          <p className="text-sm text-star-white/55 max-w-2xl mb-10 leading-relaxed">
            Six stages, each of which reports its own intermediate result. Nothing is a black box:
            every number the interface shows can be traced to the stage that produced it.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-px bg-white/[0.06] rounded-xl overflow-hidden">
            {PIPELINE.map((s, i) => (
              <div key={s.title} className="bg-void p-6 hover:bg-graphite/60 transition-colors">
                <div className="flex items-center gap-2.5 mb-3">
                  <span className="flex items-center justify-center h-7 w-7 rounded-md bg-orbit-cyan/10 text-orbit-cyan">
                    {s.icon}
                  </span>
                  <span className="os-readout text-[10px] text-star-white/30">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <h3 className="font-orbitron text-sm tracking-wider text-star-white">{s.title}</h3>
                </div>
                <p className="text-[13px] leading-relaxed text-star-white/55">{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ---------------- what it refuses to claim ---------------- */}
      <section className="relative border-t border-white/[0.06]">
        <div className="max-w-[1720px] mx-auto px-4 sm:px-6 lg:px-8 py-16">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
            <div>
              <div className="os-label mb-2">SCIENTIFIC POSITION</div>
              <h2 className="font-orbitron text-xl sm:text-2xl text-star-white mb-4">
                What this system does not claim
              </h2>
              <p className="text-sm text-star-white/55 leading-relaxed mb-5">
                Public two-line element sets carry no covariance. Any collision probability computed
                from them is conditional on an assumed uncertainty model, and is a screening
                quantity — not an operational Pc. The interface says so wherever a probability
                appears, and the engine attaches its own caveats to every result.
              </p>
              <p className="text-sm text-star-white/55 leading-relaxed">
                Maneuvers are simulated. A maneuver is labelled{" "}
                <span className="text-lock-green">VERIFIED SAFE</span> only when the backend&apos;s
                verification stage clears it — never because a probability looked small or a request
                succeeded.
              </p>
            </div>

            <div className="os-panel p-6 space-y-4">
              <div className="os-label">STANDING NOTES</div>
              {[
                AUTHORITY_NOTE,
                "When no conjunction is found, the system reports NO EVENT FOUND. That is a result, not a failure.",
                "Data provenance is shown per source: live download, cached copy, stale cached copy, synthetic, or user-supplied. Cached data is never presented as live.",
                "Orbital distances are drawn to scale. Where a marker or an arrow is a symbol rather than a measurement, the view says so.",
              ].map((n) => (
                <p
                  key={n}
                  className="text-[12px] font-mono leading-relaxed text-star-white/50 pl-3 border-l border-orbit-cyan/25"
                >
                  {n}
                </p>
              ))}
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-white/[0.06] py-8">
        <div className="max-w-[1720px] mx-auto px-4 sm:px-6 lg:px-8 flex flex-wrap items-center justify-between gap-4">
          <Wordmark size={22} />
          <p className="text-[10px] font-mono text-star-white/30">{PRODUCT.tagline}</p>
        </div>
      </footer>
    </div>
  );
}

function EngineStat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: "good" | "bad" | "dim";
}) {
  const color =
    tone === "good" ? "text-lock-green" : tone === "bad" ? "text-alert-red" : "text-star-white/70";
  return (
    <span className="flex flex-col gap-1">
      <span className="os-label">{label}</span>
      <span className={color}>{value}</span>
    </span>
  );
}
