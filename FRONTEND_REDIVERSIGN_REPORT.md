# Frontend Redesign Report — Orbital Safety

**Date:** 2026-09-12
**Repository:** `OptiTrack-HACKATHON-FINAL` (canonical frontend, the only tree written to)
**Backend:** `orbital-safety-foundation` — frozen, read-only, **zero modifications**
**Commit before:** `125f76e`
**Commit after:** `0aba2aa` — *feat: rebuild the product as one Orbital Safety system*

---

## 1. Executive summary

The frontend read as *"OptiTrack plus an orbital safety tab"*. The landing page and dashboard were
a free-space-optical-communications tracking simulator — boresight angles, gimbal telemetry, beacon
lock, synthetic camera feed — and the methodology page documented that simulator. Only one of four
routes was about orbital safety at all.

It is now a single coherent product. All four routes are orbital-safety-first, the legacy simulator
is unreachable from any route, and the 3D visualisation was rebuilt around one shared geometry
derivation with two rendering variants.

What did **not** change: the backend, the reference copies, the dependency set, the package scripts,
and the scientific contract. The SAFE gate is still a single backend boolean, and the frontend still
computes no orbital mechanics.

Verified in a real browser: both variants, both camera framings, the synthetic path through to
`VERIFIED_SAFE`, and the live public-data path through to `NO_EVENT_FOUND` — zero console errors,
zero page errors.

---

## 2. Product transformation

| | Before | After |
|---|---|---|
| Identity | OptiTrack · SIH26169 | **Orbital Safety** — *Conjunction Analysis & Collision Avoidance* |
| Navigation | Mission / Mission Control / Methodology / Orbital Safety (the last one being the actual product) | Overview / Operations / Mission Control / Methodology |
| Front door | FSOC tracking simulator viewport | The problem, the pipeline, and what the system refuses to claim |
| Dashboard | FSOC Mission Control: synthetic camera, gimbal telemetry, Monte Carlo lab | Analysis Engine Status: real engine counters, stage timings, configuration, run history |
| Methodology | FSOC optical tracking | Element sets → screening → risk → maneuver → verification, with limitations |
| Mission Control | Panels left, 3D right | 3D as the primary visual, decision beneath it, auditable material below |
| 3D | Earth + polylines + sprite markers | Two variants over one geometry source, semantic object language, encounter camera |

A naming hierarchy now lives in one file (`src/lib/brand.ts`), so the product name, tagline, route
labels and the two standing honesty notes cannot drift between pages.

---

## 3. Old → new user experience

**Overview (`/`)** — Hero states the promise in three lines: *Know the encounter. Understand the
risk. Find the safest maneuver.* Beneath it, the six-stage pipeline, then a section titled "What
this system does not claim". The hero globe is explicitly captioned as an illustration; the only
live numbers are what the engine reports about **itself** (version, SGP4 mode, objects resident)
from `/health`. No orbital result appears, because none has been computed.

**Operations (`/dashboard`)** — Engine strip (status, uptime, objects resident, propagator mode,
narrative generator), cumulative work counters, engine configuration, stage timings, analysis
history. Every figure is read live. When the engine is unreachable the page renders an explicit
offline state and **no numbers at all** — it never shows stale or placeholder values.

**Mission Control (`/mission-control`)** — Configuration and pipeline on the left, the orbital
scene as the primary visual, the analysis readout (conjunction, risk factors, uncertainty, maneuver
candidates, verification) on the right, and the auditable material — briefing, tracked object,
provenance, screening funnel — underneath. The decision statement sits directly under the scene it
explains.

**Methodology (`/research`)** — Thirteen sections from the problem statement through to provenance,
with a sticky table of contents. Threshold values marked *engine default* are fetched from
`/config` at page load, so the page documents the engine that is actually running rather than a
transcription of it.

---

## 4. Branding / content cleanup

Swept the entire `src/` tree for `SIH`, `SIH26169`, `FSOC`, `OptiTrack`, `boresight`, `gimbal`,
`beacon`, `Artemis`, and optical-communications terminology.

**Result: zero occurrences in any user-facing surface** — `src/app/**`, `src/components/layout`,
`src/components/brand`, `src/components/panels`, `src/components/orbital`, `src/components/landing`,
`src/lib/brand.ts`.

Remaining occurrences are internal identifiers inside the legacy simulator (`src/sim/*`,
`src/lib/telemetry/*`, `src/components/mission/*`, `src/components/three/Codex*`). These are
harmless internal code names and were deliberately left intact rather than risking damage to
working modules. **They are unreachable from any route** — verified by walking the import graph from
all four page entry points:

```
legacy FSOC modules reachable from a route: NONE
```

`OptiTrackLogo.tsx` was deleted once nothing referenced it. Document metadata, the navbar, every
page title and every badge are Orbital Safety themed.

---

## 5. Files modified (14)

| File | Change |
|---|---|
| `src/app/layout.tsx` | Orbital Safety metadata with a title template; brand-driven |
| `src/app/page.tsx` | Rebuilt as Overview |
| `src/app/dashboard/page.tsx` | Rebuilt as Operations, backend-driven |
| `src/app/research/page.tsx` | Rewritten as Methodology for this system |
| `src/app/mission-control/page.tsx` | Restructured; 3D primary, new design language |
| `src/app/globals.css` | Added palette tokens (`void`, `graphite`, `orbit-cyan`, `electric`, `violet`) and the `os-*` utility set |
| `src/components/layout/Navbar.tsx` | New wordmark, four-route hierarchy, engine pill |
| `src/components/orbital/OrbitalScene.tsx` | Rebuilt as the viewport shell hosting both variants |
| `src/components/panels/RiskPanel.tsx` | Factor name truncates instead of wrapping into the value; palette |
| `src/api/client.ts` | Added typed read-only engine endpoints (`/health`, `/runs`, `/telemetry`, `/config`) |
| *(deleted)* `src/components/brand/OptiTrackLogo.tsx` | Unreferenced after rebrand |
| *(deleted)* `src/components/orbital/TrajectoryTrack.tsx` | Superseded by `variants/` + `markers/` |
| *(deleted)* `src/components/orbital/EncounterMarker.tsx` | Superseded by `markers/ConjunctionMarker` |
| *(deleted)* `src/components/orbital/ManeuverMarker.tsx` | Superseded by `markers/BurnMarker` |

Net across `src/`: **+3032 / −2456** over 28 source files. Substantially more code was deleted than a retheme would have touched.

## 6. Files created (13)

| File | Purpose |
|---|---|
| `src/lib/brand.ts` | Single source of truth for product naming and standing notes |
| `src/components/brand/OrbitalSafetyMark.tsx` | Product mark — a shielded orbit, inline SVG |
| `src/components/brand/Wordmark.tsx` | Mark + wordmark lockup |
| `src/components/layout/BackendStatusPill.tsx` | Live engine reachability in the navbar |
| `src/components/landing/HeroGlobe.tsx` | Decorative hero visual, explicitly labelled |
| `src/hooks/useOperations.ts` | Read-only polling feed for Operations |
| `src/components/orbital/useSceneGeometry.ts` | **The single interpretation of the backend scene payload** |
| `src/components/orbital/semantics.ts` | The visual language: role → geometry, weight, dash, opacity, label |
| `src/components/orbital/viewMode.ts` | Variant selection and env default |
| `src/components/orbital/markers/ObjectMarker.tsx` | Object body; silhouette encodes class |
| `src/components/orbital/markers/ConjunctionMarker.tsx` | TCA: both bodies, pulse ring, non-colliding labels |
| `src/components/orbital/markers/BurnMarker.tsx` | Burn glow, direction arrow, magnitude label |
| `src/components/orbital/variants/EnhancedScene.tsx` · `CinematicScene.tsx` | The two variants |

## 7. Files protected — untouched, verified

| Tree | Modified files |
|---|---|
| `~/Projects/orbital-safety-foundation` (backend) | **0** |
| `~/Downloads/OptiTrack-3D-REFERENCE` | **0** |
| `~/Downloads/OptiTrack-FINAL` | **0** |
| `~/Downloads/SuryaShield-AI-main copy_3D/frontend` | **0** |
| `src/sim/`, `src/lib/telemetry/`, `src/components/three/`, `src/components/mission/` | **0** |
| `package.json`, `package-lock.json` | **0** — no dependency added or removed |

The latest modular 3D architecture is preserved and reused, not replaced: `PlanetEarth` (its custom
day/night + atmosphere shaders), `StarField`, `StarSun`, `SpatialLabel` and `GlowSprite` are
imported unmodified by both variants.

---

## 8. 3D Variant A — "enhanced existing"

`src/components/orbital/variants/EnhancedScene.tsx`. HUD label **STANDARD**.

Takes the established primitives and uses them correctly for orbital safety: Earth at its true
WGS-72 radius (6378.135 km, the value SGP4 itself uses) with the terminator driven by the actual sun
position; semantic track styling; the 3σ radial uncertainty corridor; conjunction and burn markers;
per-track labels staggered so nearly-coincident tracks do not collide.

Clear, fast, dependable — the variant to demo on unknown hardware.

## 9. 3D Variant B — "next-level cinematic"

`src/components/orbital/variants/CinematicScene.tsx`. HUD label **CINEMATIC**. Default.

Adds five layers, each carrying information rather than decoration:

- **Outer scattering shell** — a second, much softer fresnel shell outside PlanetEarth's own
  atmosphere, so the limb reads as depth rather than as an outline.
- **Direction-of-travel colour ramp** — per-vertex colour fading from tail to head, so a single
  still frame shows which way each object is moving.
- **Travelling track heads** — relative motion between the two objects is visible without a
  timeline control.
- **Orbital shell reference rings** — faint rings at each object's own radius, giving the eye a
  depth cue for which track is nearer.
- **Additive rim glow** on markers in place of a postprocessing bloom pass — no new dependency and
  no full-screen cost.

### Shared object language (both variants)

Classes are distinguishable **without relying on colour**:

| Class | Silhouette | Line | Label |
|---|---|---|---|
| Tracked spacecraft | Octahedron (regular) | Solid, weight 2 | TRACKED SPACECRAFT |
| Secondary / debris | Tetrahedron (irregular) | Finely dashed, weight 1.2 | SECONDARY OBJECT |
| Post-maneuver | Torus ring | Coarsely dashed, weight 2.4 | POST-MANEUVER TRACK |
| Uncertainty corridor | — | Thin translucent envelope | 3σ UNCERTAINTY CORRIDOR |

An in-scene legend explains each. Conjunction and burn markers are separate components shared by
both variants.

## 10. How to switch variants

**In the UI** — the STANDARD / CINEMATIC control in the scene HUD, always available.

**At build time**:

```bash
NEXT_PUBLIC_ORBITAL_VIEW_MODE=enhanced   npm run build
NEXT_PUBLIC_ORBITAL_VIEW_MODE=cinematic  npm run build   # default when unset
```

The switch changes rendering only. Both variants receive the identical `SceneGeometry` object
produced by `useSceneGeometry`, so **the switch cannot change an orbital result**. There is exactly
one interpretation of the backend payload in the product; a variant chooses how to draw a track, never
where it is.

---

## 11. Backend contract used

Unchanged from before this work, plus four read-only reporting endpoints newly consumed by
Operations and Methodology.

| Endpoint | Used by |
|---|---|
| `POST /competition/run` | Mission Control — starts a run (`background: true`) |
| `GET /runs/{id}` | Result fetch, with bounded retry for the completion race |
| `GET /runs/{id}/stream` | SSE stage progress — all 18 event types |
| `GET /events/{id}/scene` | The 3D scene payload |
| `GET /health` | Navbar pill, Overview engine stats, Operations |
| `GET /runs` | Operations — analysis history |
| `GET /telemetry` | Operations — counters, gauges, stage timers |
| `GET /config` | Operations, and live threshold values on Methodology |

No backend route, schema, field or behaviour was changed.

---

## 12. Scientific integrity

- **No orbital mechanics in the frontend.** No propagation, TCA, conjunction, probability, risk or
  maneuver computation. The only transforms are presentation-level: unit display, dropping
  non-finite samples the backend marked as failed propagation, and normalising the Δv vector to a
  unit direction for an arrow whose true magnitude is always on the label.
- **The SAFE gate is unchanged and remains a single backend boolean** — `decision.safe_label_allowed
  === true`. Never inferred from a low probability, a larger miss distance, a low risk level, the
  existence of a maneuver, or a successful request. Verified on the live no-event run: zero
  `VERIFIED SAFE` badges rendered; the only occurrence of the phrase was the footer prose that
  states the rule.
- **Scale honesty is enforced in the viewport, once.** Positions are backend TEME kilometres used
  verbatim. Nothing is pushed apart to make an encounter legible — instead there is a second camera
  framing 60 km from closest approach. Markers and the Δv arrow are symbols sized from the **camera
  distance**, never from a physical quantity, and the on-canvas caption says so in both framings.
- **The hero visual is labelled an illustration**, in the caption and in the component's own
  documentation, so it can never be mistaken for a result.
- **No fabricated data anywhere.** Operations shows nothing when the engine is down. `NO_EVENT_FOUND`
  is presented as the analytical result it is, with a neutral badge and a green MISSION SAFE chip —
  not as an error.
- **No accuracy or benchmark claim.** Methodology's limitations section states that no accuracy
  percentage is claimed because none has been established against operational truth.

---

## 13. Performance

| Measure | Value |
|---|---|
| Production build | **2.5 s** compile, 6 routes |
| `/` | 200 in 2.4 ms |
| `/dashboard` | 200 in 5.0 ms |
| `/research` | 200 in 4.8 ms |
| `/mission-control` | 200 in 4.2 ms |
| Synthetic run (browser, submit → VERIFIED SAFE) | under the 120 s test budget, typically ~10 s |
| Live run (`stations`, 20 objects, 24 h) | ~2 s |

3D cost control: `dpr` capped at `[1, 1.75]`, `powerPreference: "high-performance"`, no
postprocessing pass, geometry memoised on the payload, and all animation gated on
`prefers-reduced-motion` (read via `useSyncExternalStore`).

---

## 14. Build / typecheck / lint

```bash
npm install          # up to date, no dependency change
npx tsc --noEmit     # exit 0
npm run build        # success — /, /_not-found, /dashboard, /icon.png, /mission-control, /research
npm run lint         # see below
```

| Gate | Result |
|---|---|
| `npx tsc --noEmit` | **exit 0** |
| `npm run build` | **success**, 2.5 s, 6 routes |
| ESLint on every changed/created file | **exit 0** |
| ESLint whole `src` | **44 problems — unchanged from the pre-existing baseline**, all in legacy files (`components/three/*`, `hooks/useTrackingSim.ts`, `sim/detector.ts`, analytics/mission components), **zero in any file touched by this work** |

The whole-`src` count being *unchanged* is the load-bearing figure: no regression was introduced
into the protected legacy modules.

---

## 15. Browser / runtime verification

Performed with real Chrome (Playwright `channel: "chrome"`, headless, 1680×1050) against the
production server. Screenshots were captured **and inspected**.

| Check | Result |
|---|---|
| `/` loads | h1 = "Know the encounter. Understand the risk. Find the safest maneuver." |
| `/dashboard` loads | h1 = "Analysis Engine Status", live engine figures rendered |
| `/research` loads | h1 = "How a conjunction becomes a verified decision" |
| `/mission-control` loads | h1 = "Conjunction Analysis" |
| Synthetic path | element sets pasted → 64 events → **VERIFIED SAFE**, counterfactual 0.153 → 3.226 km, MISSION WATCH (was CRITICAL) |
| Variant A, orbit + encounter framing | renders, labels legible |
| Variant B, orbit + encounter framing | renders, labels legible |
| Variant switching | works in both framings |
| Live public-data path | ISS id **taken from the live feed**, live download badge, `NO_EVENT_FOUND`, MISSION SAFE, neutral "NO VERIFIED MANEUVER" |
| SAFE gate on no-event run | **0 green badges** — gate held |
| Console errors | **NONE** |
| Page errors | **NONE** |
| WebGL | context present, 1016×518 drawing buffer |

Three defects were found **by looking at the screenshots** and fixed before this report:

1. A hard vertical seam on the Overview hero where the canvas container began — the canvas now
   spans the full hero and the gradient does the masking.
2. Track labels colliding in orbit view, because the tracked and post-maneuver tracks are nearly
   coincident — label offsets are now staggered per track.
3. The risk factor name wrapping into its right-aligned value in the narrow analysis column — it
   now truncates with a tooltip.

**Not covered by automation:** interactive mouse orbit/zoom, and sustained animation smoothness over
several minutes. Those need a person at the machine.

---

## 16. Route verification

| Route | Status | Notes |
|---|---|---|
| `/` | **200** | Overview |
| `/dashboard` | **200** | Operations |
| `/research` | **200** | Methodology |
| `/mission-control` | **200** | Mission Control |

No legacy branding string appears in any of the four served pages.

---

## 17. Remaining limitations

1. **Interactive 3D control and long-run smoothness are not machine-verified** (item above).
2. **The legacy FSOC simulator still exists on disk** (`src/sim/*`, `src/lib/telemetry/*`,
   `src/components/mission/*`). It is unreachable from every route and ships no user-facing string,
   but it is dead weight in the bundle tree and carries all 44 pre-existing lint problems. Deleting
   it is a larger, riskier change than this task warranted.
3. **Variant A's Earth reads flatter than Variant B's**, since B adds the scattering shell and a
   cool fill. This is the intended difference between the two, not a defect — but A is the plainer
   of the two by some margin.
4. **The uncertainty cloud** (`relative_position_samples_plane_km`, 300 samples) is delivered by the
   backend and still not rendered; the corridor is drawn as a radial envelope rather than a full
   elliptical tube.
5. **Frontend types remain hand-maintained** rather than generated from the OpenAPI document. They
   were machine-diffed against the live contract in the previous audit and match.
6. **A live CelesTrak group may contain no conjunction.** Expected and handled honestly — but it
   means the synthetic path is what demonstrates the full pipeline.

---

## 18. How to run

```bash
# 1. Analysis engine
cd ~/Projects/orbital-safety-foundation/backend
.venv/bin/uvicorn orbital_safety.api.app:app --host 0.0.0.0 --port 8000

# 2. Frontend — production is the recommended demo path
cd ~/Downloads/OptiTrack-HACKATHON-FINAL
npm install
npm run build && npx next start -p 3300
#    open http://localhost:3300

# Optional: pick the starting 3D variant
NEXT_PUBLIC_ORBITAL_VIEW_MODE=enhanced npm run build

# Optional: point at a non-default backend
NEXT_PUBLIC_API_URL=http://localhost:8000

# 3. Rehearsal element sets, anchored to TODAY (needed for the offline demo path —
#    the UI defaults analysis time to the wall clock, so a stale epoch reads as stale)
cd ~/Projects/orbital-safety-foundation/backend
.venv/bin/python -c "
import sys, datetime as dt; sys.path.insert(0,'.')
from orbital_safety.pipeline.library import close_approach
s = close_approach(name='rehearsal', maneuverable=True,
                   t0=dt.datetime.now(dt.timezone.utc).replace(microsecond=0))
print('\n'.join(f'{o.name}\n{o.tle_line_1}\n{o.tle_line_2}' for o in s.objects))"

# 4. Warm the live cache so the first act has no download wait
curl -s "https://celestrak.org/NORAD/elements/gp.php?GROUP=stations&FORMAT=tle" | head -3
```

**If the dev server ever hangs** (listening, zero bytes, high CPU — a known Turbopack dev-cache
fault): `pkill -f "next dev" && rm -rf .next && npm run dev`.

---

## 19. Judge demo flow

About four minutes.

**Overview (30 s).** The promise in three lines, the six-stage pipeline, and "What this system does
not claim". Point at ENGINE ONLINE — the interface knows whether the analysis backend is actually
up.

**Operations (30 s).** Every number here is the engine reporting on itself: objects loaded,
propagation states evaluated, pairs screened, conjunctions found, maneuvers evaluated, verified-safe
count, stage timings. *If the backend were down, this page would show nothing at all.*

**Mission Control — Act 1, real data (45 s).** Run the live `stations` group with a tracked object
id read from the feed. It returns **NO EVENT FOUND**. Show it deliberately: *this is real public
orbital data, and the honest answer today is that there is no threat. The system tells you that
instead of inventing one.* Note the green LIVE PUBLIC DATA badge and the neutral — not red —
verification state.

**Mission Control — Act 2, the full pipeline (90 s).** Paste the rehearsal element sets into the
offline fallback field. Detection → risk with per-factor reasoning → 180-candidate maneuver search →
verification → **VERIFIED SAFE**, counterfactual 0.153 → 3.226 km, mission state CRITICAL → WATCH.

**Mission Control — Act 3, the 3D (45 s).** Switch to **ENCOUNTER**: the nominal and post-maneuver
tracks visibly separate *at true scale*, 60 km from closest approach. Toggle **STANDARD /
CINEMATIC** — same geometry, two renderings. Read the caption aloud: the separation is real, and the
markers are symbols.

**Methodology (30 s).** Scroll to *Assumed covariance* and *Limitations*. This is the section that
makes the rest credible.

**Rules:** never claim the live run *will* find a conjunction; say "simulated avoidance maneuver";
if asked whether it is operational, say no — it is a screening and decision-support prototype on
public element sets with an assumed covariance, and the UI says so in three places.

---

## 20. Final recommendation

**Ship it.**

The product now reads as one system that was designed for orbital safety, not as a retheme. A judge
landing on `/` learns what problem it solves in fifteen seconds; a judge who opens Operations sees
that the numbers are real; a judge who reads Methodology sees that the team understands the
assumptions they are working under.

The two properties most likely to be probed both hold. **Scientific honesty**: the SAFE gate is one
backend boolean, probabilities always carry the covariance caveat, the no-event case is presented as
a result, and the 3D never exaggerates a distance. **Visual credibility**: the encounter is viewable
at true scale through a dedicated camera rather than through a lie about geometry.

Before the event, do the one thing automation could not: open the page, drag and zoom the orbit
view in both variants, and let it run for a minute.

---

*Verified 2026-09-12 against commit `0aba2aa`, working tree clean. Backend frozen and unmodified
throughout. Screenshots in `docs/screenshots/`.*
