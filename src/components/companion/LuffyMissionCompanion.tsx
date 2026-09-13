"use client";

/**
 * Luffy Mission Companion — a persistent, viewport-level HUD companion.
 *
 * ---------------------------------------------------------------------------
 * Why the layout here is inline instead of in globals.css
 * ---------------------------------------------------------------------------
 * Two bugs were reported from real Chrome: he sat at the bottom-LEFT of the
 * document, and he vanished on hover. Both had a single cause — the stylesheet
 * carrying his layout was not applied (the dev server served a CSS chunk with
 * no `luffy-*` rules at all). With those rules missing the wrapper falls back
 * to `position: static`, which puts him in document flow at the foot of the
 * page, and the five frames lose `position: absolute` so they stack vertically
 * at full size instead of overlapping — switching to the wink frame then moves
 * the opaque image far down that stack and he appears to disappear.
 *
 * So everything load-bearing — fixed positioning, stacking, size, frame
 * overlap, pointer-events — is an inline style, which ships with this
 * component's own JS and cannot go stale independently of it. globals.css now
 * carries only decoration (float, bounce, cheer, glow). If that ever goes
 * stale again the worst case is a companion that does not bob: still fixed,
 * still lower-right, still visible, still reacting.
 *
 * He is also rendered through a portal into <body>, so no ancestor's
 * transform/filter/contain can ever redefine the containing block for
 * `position: fixed`.
 *
 * ---------------------------------------------------------------------------
 * State
 * ---------------------------------------------------------------------------
 * Everything he expresses is derived from the single run held by
 * `MissionRunProvider`. No second state system, no polling, no scroll
 * listener, no rAF loop — native fixed positioning does the anchoring.
 *
 * Priority, highest first — a warning is never overridden by the mouse:
 *
 *   1 WARNING      run failed · robustness not verified · unresolved high risk
 *   2 CELEBRATION  safe_label_allowed is true (transient, once per run)
 *   3 SEQUENCE     the double/triple-click Easter egg (transient)
 *   4 REACTION     a mission event just arrived (transient)
 *   5 CAMERA       a short acknowledgement of a 3D camera interaction
 *   6 HOVER        pointer or keyboard focus
 *   7 IDLE ACTION  an autonomous micro-expression (lowest; yields to everything)
 *   8 PROGRESS     the current pipeline stage
 *   9 RESTING
 *
 * The click sequences are pure presentation: they never touch the run, the
 * result, the safety gate or the router, and they always hand the expression
 * back to mission state when they finish. A warning or the SAFE beat outranks
 * them, so an Easter egg can never mask a safety state.
 */

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import type { CSSProperties } from "react";
import type { MissionRunState } from "@/hooks/useMissionRun";
import { useMissionRunContext } from "@/hooks/MissionRunProvider";
import { subscribeCompanionSignal, type CompanionSignal } from "./companionSignal";

type Mood = "happy" | "excited" | "winking" | "surprised" | "angry";

/** The five supplied expressions, matted and scale-normalised at build time. */
const FRAMES: Record<Mood, string> = {
  happy: "/luffy/happy.webp",
  excited: "/luffy/excited.webp",
  winking: "/luffy/winking.webp",
  surprised: "/luffy/surprised.webp",
  angry: "/luffy/angry.webp",
};
const MOODS = Object.keys(FRAMES) as Mood[];

/** Only five drawings exist, so "focused" and "concerned" both borrow the angry frame. */
const MOOD_WORD: Record<Mood, string> = {
  happy: "content",
  excited: "excited",
  winking: "winking",
  surprised: "surprised",
  angry: "focused",
};

interface Look {
  mood: Mood;
  say: string;
}

const REACTION_MS = 3600;
const CELEBRATION_MS = 6000;
const BOUNCE_MS = 420;
const ANTICIPATE_MS = 650;

/**
 * Click aggregation window. One click still just bounces; the sequence is
 * dispatched once, after the window closes, from the final count — so a triple
 * click can never run the double sequence on its way past two.
 */
const CLICK_WINDOW_MS = 300;

interface Step {
  mood: Mood;
  ms: number;
  /** Optional one-liner; steps without one show no bubble. */
  say?: string;
}

/** Deterministic. No randomness, no mission-state mutation, no navigation. */
const DOUBLE_SEQUENCE: Step[] = [
  { mood: "surprised", ms: 500, say: "Huh?!" },
  { mood: "excited", ms: 600, say: "Shishishi!" },
  { mood: "happy", ms: 600 },
];

const TRIPLE_SEQUENCE: Step[] = [
  { mood: "surprised", ms: 420, say: "Oi oi!" },
  { mood: "excited", ms: 460, say: "Shishishi!" },
  { mood: "angry", ms: 440 },
  { mood: "happy", ms: 440 },
  { mood: "winking", ms: 520, say: "Nice." },
];

/** Reduced motion keeps the interaction, but as two short beats, not a show. */
const DOUBLE_REDUCED: Step[] = [
  { mood: "surprised", ms: 260, say: "Huh?!" },
  { mood: "happy", ms: 300 },
];
const TRIPLE_REDUCED: Step[] = [
  { mood: "surprised", ms: 260, say: "Oi oi!" },
  { mood: "winking", ms: 340, say: "Nice." },
];

/**
 * Camera acknowledgements. Short, expression-only, no bubble — the companion
 * notices what you did to the view and then gets out of the way.
 */
const CAMERA_HOLD_MS = 900;
/** One reaction per cooldown, so a drag or a wheel burst cannot cause churn. */
const CAMERA_COOLDOWN_MS = 1100;

const CAMERA_MOODS: Record<CompanionSignal, Mood> = {
  "camera-drag": "surprised",
  "camera-zoom": "surprised",
  // EARTH — calm acknowledgement. Deliberately not "happy": happy is also the
  // resting expression, so that mapping produced no visible reaction at all.
  "focus-orbit": "winking",
  "focus-spacecraft": "excited", // SPACECRAFT — focused interest
  "focus-asteroid": "surprised", // DEBRIS — concern
  "focus-beacon": "angry",       // CONJUNCTION — alert
  "focus-reset": "happy",        // RESET — relieved
};

/**
 * Idle micro-actions: he should read as waiting, not as a static PNG.
 *
 * Deterministic, irregular-looking cadence rather than a metronome, and the
 * lowest priority thing the companion can be doing — anything else outranks it.
 */
const IDLE_DELAYS_MS = [5200, 7100, 4600, 6300];
const IDLE_MOODS: Mood[] = ["winking", "surprised", "winking", "happy"];
const IDLE_HOLD_MS = 620;

/** Read on demand — no subscription, no global listener. */
function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

/* ---- load-bearing layout, deliberately inline ---- */

/** Anchored to the viewport's lower-right, clear of notches and home indicators. */
const HUD: CSSProperties = {
  position: "fixed",
  right: "max(18px, env(safe-area-inset-right, 0px))",
  bottom: "max(18px, env(safe-area-inset-bottom, 0px))",
  zIndex: 40, // above content and the WebGL canvas, below the z-50 navbar
  pointerEvents: "none", // click-through; only the figure takes the pointer
  lineHeight: 0,
};

const ANCHOR: CSSProperties = { position: "relative", pointerEvents: "none" };

/**
 * Scales with the viewport but never leaves the 88-150px band (~17% larger
 * again). The height grows the box upward and leftward from the unchanged
 * bottom-right anchor, so the insets — and therefore the anchor — are untouched
 * by the size change.
 */
const FIGURE: CSSProperties = {
  position: "relative",
  display: "block",
  height: "clamp(88px, 10vw, 150px)",
  width: "auto",
  margin: 0,
  padding: 0,
  border: 0,
  background: "transparent",
  cursor: "pointer",
  outline: "none",
  pointerEvents: "auto", // the one element that is hoverable
  WebkitTapHighlightColor: "transparent",
};

const ART: CSSProperties = {
  position: "relative",
  display: "block",
  height: "100%",
  aspectRatio: "255 / 342",
};

/**
 * Every frame occupies the identical box, so a mood change can never move him.
 *
 * Opacity is layered, not crossfaded, and the current frame never fades IN.
 *
 * Independent per-frame fades do not compose. Measured under real back-to-back
 * reactions, a plain crossfade dropped total painted alpha to 0.28, and a
 * fade-in-over-held-outgoing dropped it to 0 — because a third mood arriving
 * mid-transition leaves the previous frames at low opacity with nothing fully
 * opaque underneath. Any scheme where the incoming frame ramps from 0 can be
 * starved by a fast enough sequence.
 *
 * So the current frame is painted at opacity 1 immediately, on top. That makes
 * "total coverage >= 1" true by construction at every instant, at any reaction
 * rate — he cannot thin out or blink. The outgoing frame dissolves underneath
 * it, which is what softens the change where the new artwork is transparent.
 */
const FRAME: CSSProperties = {
  position: "absolute",
  inset: 0,
  height: "100%",
  width: "100%",
  objectFit: "contain",
  userSelect: "none",
  WebkitUserSelect: "none",
};

const FADE_OUT_MS = 220;

const BUBBLE: CSSProperties = {
  position: "absolute",
  bottom: "62%",
  right: "100%",
  marginRight: 6,
  whiteSpace: "nowrap",
  pointerEvents: "none",
};

/** Transient reactions, keyed by the SSE event type that triggers them. */
const REACTIONS: Record<string, Look> = {
  RUN_STARTED: { mood: "excited", say: "Let's go!" },
  CONJUNCTION_DETECTED: { mood: "surprised", say: "Whoa!" },
  MANEUVER_SEARCH_STARTED: { mood: "angry", say: "Find a way!" },
  MANEUVER_SELECTED: { mood: "excited", say: "Got one!" },
  MANEUVER_NOT_POSSIBLE: { mood: "angry", say: "No way out." },
  ROBUSTNESS_EVALUATED: { mood: "angry", say: "Break the plan." },
};

/** A state serious enough that hover must not override it. */
function warningLook(state: MissionRunState): Look | null {
  if (state.stage === "error" || state.error) {
    return { mood: "angry", say: "Something went wrong." };
  }
  const result = state.result;
  if (!result) return null;

  const robustness = result.robustness;
  if (robustness && !robustness.robustness_verified) {
    return { mood: "angry", say: "The plan broke." };
  }
  // A high-risk conjunction stops being a warning only once the gate clears it.
  if (!result.run.decision.safe_label_allowed) {
    const level = result.risk?.risk_level;
    if (level === "ELEVATED" || level === "CRITICAL") {
      return { mood: "angry", say: "That's close..." };
    }
    if (
      result.run.decision.action === "MANEUVER_INSUFFICIENT" ||
      result.run.decision.action === "NO_MANEUVER_POSSIBLE"
    ) {
      return { mood: "angry", say: "Not good enough." };
    }
  }
  return null;
}

/** The expression when nothing transient is playing. */
function restingLook(state: MissionRunState): Look {
  const result = state.result;
  if (result) {
    // Never celebratory unless the backend gate actually allows the SAFE label.
    if (result.run.decision.safe_label_allowed) return { mood: "happy", say: "We're safe!" };
    switch (result.run.decision.action) {
      case "NO_EVENT_FOUND":
        return { mood: "happy", say: "Nothing out there." };
      case "MONITOR":
        return { mood: "surprised", say: "Watching it." };
      default:
        return { mood: "surprised", say: "Still checking." };
    }
  }
  switch (state.stage) {
    case "submitting":
    case "ingesting":
    case "propagating":
      return { mood: "excited", say: "Let's go!" };
    case "screening":
    case "assessing":
      return { mood: "surprised", say: "Whoa!" };
    case "searching_maneuver":
      return { mood: "angry", say: "Find a way!" };
    // Verification and the robustness stress test both run in this stage.
    case "verifying":
      return { mood: "angry", say: "Break the plan." };
    default:
      return { mood: "happy", say: "Ready?" };
  }
}

/** True only on the client, without a setState-in-effect. */
const subscribeNoop = () => () => {};
const onClient = () => true;
const onServer = () => false;

export default function LuffyMissionCompanion() {
  const mounted = useSyncExternalStore(subscribeNoop, onClient, onServer);
  const { state } = useMissionRunContext();
  const [hovered, setHovered] = useState(false);
  const [bounce, setBounce] = useState(false);
  /** One anticipation beat once the pointer has rested on him a moment. */
  const [anticipate, setAnticipate] = useState(false);
  /** The click Easter egg currently playing, if any. */
  const [sequence, setSequence] = useState<{ steps: Step[]; i: number } | null>(null);
  /** Short acknowledgement of a camera interaction. */
  const [cameraMood, setCameraMood] = useState<Mood | null>(null);
  /** The lowest-priority thing he can be doing: a brief idle micro-action. */
  const [idleMood, setIdleMood] = useState<Mood | null>(null);
  /** Keys of transients whose window has elapsed. */
  const [spentReaction, setSpentReaction] = useState<string | null>(null);
  const [spentCelebration, setSpentCelebration] = useState<string | null>(null);

  /* ---- transient 1: the most recent reactable mission event ---- */

  const reactionEvent = useMemo(() => {
    for (let i = state.events.length - 1; i >= 0; i--) {
      if (REACTIONS[state.events[i].type]) return state.events[i];
    }
    return null;
  }, [state.events]);

  const reactionKey = reactionEvent ? `${reactionEvent.run_id}#${reactionEvent.seq}` : null;

  useEffect(() => {
    if (!reactionKey) return;
    const id = setTimeout(() => setSpentReaction(reactionKey), REACTION_MS);
    return () => clearTimeout(id);
  }, [reactionKey]);

  const reaction =
    reactionEvent && reactionKey !== spentReaction ? REACTIONS[reactionEvent.type] : null;

  /* ---- transient 2: the VERIFIED SAFE moment ---- */

  const safeRun =
    state.result?.run.decision.safe_label_allowed === true ? state.result.run.run_id : null;

  useEffect(() => {
    if (!safeRun) return;
    const id = setTimeout(() => setSpentCelebration(safeRun), CELEBRATION_MS);
    return () => clearTimeout(id);
  }, [safeRun]);

  const celebrating = safeRun !== null && safeRun !== spentCelebration;

  /* ---- resolve ---- */

  const warning = useMemo(() => warningLook(state), [state]);
  const resting = useMemo(() => restingLook(state), [state]);

  /* The click Easter egg sits below every mission-critical beat and above
     hover, so it can never mask a warning or the SAFE moment, and the mouse
     can never interrupt it. */
  const step = sequence ? sequence.steps[sequence.i] : null;
  const sequenceLook: Look | null = step
    ? { mood: step.mood, say: step.say ?? resting.say }
    : null;

  const look: Look = warning
    ? warning
    : celebrating
      ? { mood: "excited", say: "We're safe!" }
      : sequenceLook
        ? sequenceLook
        : reaction
          ? reaction
          : cameraMood
            ? { mood: cameraMood, say: resting.say }
            : hovered
              ? { mood: "winking", say: resting.say }
              : idleMood
                ? { mood: idleMood, say: resting.say }
                : resting;

  // The bubble is an Easter egg: a transient beat or a hover, never permanent.
  const bubble = celebrating || reaction || (step && step.say) || hovered ? look : null;

  /* Which frame is on top and which is still dissolving underneath. Adjusted
     during render (not in an effect) so the layers never lag a frame behind. */
  const [layers, setLayers] = useState<{ curr: Mood; prev: Mood | null }>({
    curr: look.mood,
    prev: null,
  });
  if (layers.curr !== look.mood) setLayers({ curr: look.mood, prev: layers.curr });

  /* ---- interaction ---- */

  useEffect(() => {
    if (!hovered) return;
    const id = setTimeout(() => setAnticipate(true), ANTICIPATE_MS);
    return () => clearTimeout(id);
  }, [hovered]);

  const bounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clickTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seqTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clickCount = useRef(0);

  // Every timer this component owns is cleared on unmount, so a route change
  // mid-sequence cannot leave a stale timer updating an unmounted component.
  useEffect(
    () => () => {
      if (bounceTimer.current) clearTimeout(bounceTimer.current);
      if (clickTimer.current) clearTimeout(clickTimer.current);
      if (seqTimer.current) clearTimeout(seqTimer.current);
    },
    [],
  );

  /** Walks a sequence; a new sequence cancels whatever is still playing. */
  const runSequence = useCallback((steps: Step[]) => {
    if (seqTimer.current) clearTimeout(seqTimer.current);
    let i = 0;
    setSequence({ steps, i });
    const advance = () => {
      i += 1;
      if (i >= steps.length) {
        seqTimer.current = null;
        setSequence(null); // hand the expression back to mission state
        return;
      }
      setSequence({ steps, i });
      seqTimer.current = setTimeout(advance, steps[i].ms);
    };
    seqTimer.current = setTimeout(advance, steps[0].ms);
  }, []);

  const onClick = useCallback(() => {
    // Immediate tactile feedback on every click, independent of the count.
    setBounce(true);
    if (bounceTimer.current) clearTimeout(bounceTimer.current);
    bounceTimer.current = setTimeout(() => setBounce(false), BOUNCE_MS);

    clickCount.current += 1;
    if (clickTimer.current) clearTimeout(clickTimer.current);
    clickTimer.current = setTimeout(() => {
      const n = clickCount.current;
      clickCount.current = 0;
      clickTimer.current = null;
      const reduced = prefersReducedMotion();
      if (n >= 3) runSequence(reduced ? TRIPLE_REDUCED : TRIPLE_SEQUENCE);
      else if (n === 2) runSequence(reduced ? DOUBLE_REDUCED : DOUBLE_SEQUENCE);
      // n === 1 keeps the original behaviour: the bounce, nothing more.
    }, CLICK_WINDOW_MS);
  }, [runSequence]);

  const leave = useCallback(() => {
    setHovered(false);
    setAnticipate(false);
  }, []);

  /* ---- camera acknowledgement ----
     One subscription for the life of the component. setState happens inside the
     callback (an external event), never synchronously in the effect body, and a
     cooldown means a drag or a wheel burst yields one reaction, not fifty. */
  useEffect(() => {
    let holdTimer: ReturnType<typeof setTimeout> | null = null;
    let readyAt = 0;
    const stop = subscribeCompanionSignal((signal) => {
      const now = Date.now();
      if (now < readyAt) return;
      readyAt = now + CAMERA_COOLDOWN_MS;
      setCameraMood(CAMERA_MOODS[signal]);
      if (holdTimer) clearTimeout(holdTimer);
      holdTimer = setTimeout(() => setCameraMood(null), CAMERA_HOLD_MS);
    });
    return () => {
      stop();
      if (holdTimer) clearTimeout(holdTimer);
    };
  }, []);

  /* ---- idle life ----
     Only scheduled while nothing else is happening; any real interaction makes
     `idleBusy` true, which tears the pending timer down through the effect's
     own cleanup. Nothing here can outrank a mission, click or camera state. */
  const idleBusy =
    Boolean(warning) || celebrating || sequence !== null || reaction !== null ||
    cameraMood !== null || hovered;
  const idleStep = useRef(0);

  useEffect(() => {
    if (idleBusy || idleMood !== null || prefersReducedMotion()) return;
    const i = idleStep.current;
    const id = setTimeout(() => {
      setIdleMood(IDLE_MOODS[i % IDLE_MOODS.length]);
      idleStep.current = i + 1;
    }, IDLE_DELAYS_MS[i % IDLE_DELAYS_MS.length]);
    return () => clearTimeout(id);
  }, [idleBusy, idleMood]);

  useEffect(() => {
    if (idleMood === null) return;
    const id = setTimeout(() => setIdleMood(null), IDLE_HOLD_MS);
    return () => clearTimeout(id);
  }, [idleMood]);

  // Portalled into <body> so the fixed element is anchored to the viewport and
  // no ancestor can redefine its containing block.
  if (!mounted) return null;

  return createPortal(
    <div
      className="luffy-companion"
      style={HUD}
      data-celebrating={celebrating ? "true" : undefined}
    >
      <div style={ANCHOR}>
        {/* Placed to the left because he lives on the right edge. */}
        {bubble && (
          <div className="luffy-bubble" style={BUBBLE}>
            {bubble.say}
          </div>
        )}

        <button
          type="button"
          onClick={onClick}
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={leave}
          onFocus={() => setHovered(true)}
          onBlur={leave}
          aria-label={`Luffy mission companion — ${MOOD_WORD[look.mood]}. ${look.say}`}
          className={`luffy-figure ${bounce || anticipate ? "luffy-bounce" : ""}`}
          style={FIGURE}
        >
          <span className="luffy-art" style={ART}>
            {/* All five frames stay mounted, identically positioned, and
                crossfade — no remount, no decode pause, and no way for a mood
                change to shift the character's position. */}
            {MOODS.map((mood) => {
              const isCurrent = mood === layers.curr;
              const isOutgoing = mood === layers.prev && layers.prev !== layers.curr;
              return (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={mood}
                  src={FRAMES[mood]}
                  alt=""
                  aria-hidden="true"
                  draggable={false}
                  decoding="async"
                  className="luffy-frame"
                  style={{
                    ...FRAME,
                    // never a partial value for the frame being shown
                    opacity: isCurrent ? 1 : 0,
                    zIndex: isCurrent ? 2 : isOutgoing ? 1 : 0,
                    transition: isOutgoing ? `opacity ${FADE_OUT_MS}ms linear` : "none",
                  }}
                />
              );
            })}
          </span>
        </button>
      </div>
    </div>,
    document.body,
  );
}
