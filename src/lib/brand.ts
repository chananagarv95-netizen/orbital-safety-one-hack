/**
 * Product identity — the single source of truth for every user-facing name.
 *
 * One place, so a rename never leaves a stale string in a nav item, a page
 * title or a document <title>. Nothing here describes capability or makes a
 * claim; capability statements belong next to the data that backs them.
 */

export const PRODUCT = {
  /** Wordmark, rendered as two weights: "ORBITAL" + "SAFETY". */
  nameLead: "ORBITAL",
  nameTail: "SAFETY",
  name: "Orbital Safety",
  /** One line under the wordmark. */
  tagline: "Conjunction Analysis & Collision Avoidance",
  /** Long-form description for document metadata. */
  description:
    "Screening, risk assessment, avoidance-maneuver search and closed-loop verification for spacecraft conjunctions, computed from public orbital element sets.",
  /** The three-beat promise used on the landing hero. */
  promise: ["Know the encounter.", "Understand the risk.", "Find the safest maneuver."],
} as const;

export const ROUTES = [
  { href: "/", label: "Overview", blurb: "What the system does" },
  { href: "/dashboard", label: "Operations", blurb: "Engine status and analysis history" },
  { href: "/mission-control", label: "Mission Control", blurb: "Run a conjunction analysis" },
  { href: "/methodology", label: "Methodology", blurb: "How the science works" },
] as const;

/**
 * The standing honesty statement. Shown wherever results are presented.
 * Worded so it is true on every page, including when no run has happened.
 */
export const AUTHORITY_NOTE =
  "All orbital mechanics, risk scoring, maneuver search and verification are computed by the analysis backend. This interface is presentation only.";

export const SAFE_GATE_NOTE =
  "A maneuver is shown as VERIFIED SAFE only when the backend sets decision.safe_label_allowed.";
