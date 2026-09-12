/**
 * Which visualisation variant the orbital viewport starts in.
 *
 * Both variants render the SAME backend geometry (see useSceneGeometry) — the
 * switch changes rendering only and can never change an orbital result. The
 * viewer can always toggle in the HUD; this only picks the default.
 *
 * Set at build time:
 *
 *     NEXT_PUBLIC_ORBITAL_VIEW_MODE=enhanced
 *     NEXT_PUBLIC_ORBITAL_VIEW_MODE=cinematic
 */

export type OrbitalViewMode = "enhanced" | "cinematic";

export const VARIANT_LABEL: Record<
  OrbitalViewMode,
  { short: string; name: string; blurb: string }
> = {
  enhanced: {
    short: "STANDARD",
    name: "Variant A — Enhanced",
    blurb:
      "The established scene primitives used properly for orbital safety: real Earth radius, sun-driven terminator, semantic track styling, uncertainty corridor. Fast and dependable.",
  },
  cinematic: {
    short: "CINEMATIC",
    name: "Variant B — Cinematic",
    blurb:
      "Adds an outer scattering shell, direction-of-travel colour ramps, travelling track heads and orbital shell reference rings. Every layer carries information; positions are identical.",
  },
};

function parse(value: string | undefined): OrbitalViewMode | null {
  return value === "enhanced" || value === "cinematic" ? value : null;
}

/**
 * `process.env.NEXT_PUBLIC_*` is inlined at build time, so this must be a
 * direct property access rather than a dynamic lookup.
 */
export const DEFAULT_VIEW_MODE: OrbitalViewMode =
  parse(process.env.NEXT_PUBLIC_ORBITAL_VIEW_MODE) ?? "cinematic";
