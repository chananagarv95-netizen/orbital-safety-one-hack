# 3D Variant Comparison

**Date:** 2026-09-13
**Scope:** the landing scene and the Mission Control orbital viewport

---

## What was preserved from the existing scene engine

The cinematic scene was **adapted, not rewritten**. Everything responsible for how good it looks is
inherited verbatim:

| Preserved | What it does |
|---|---|
| `world/earth.js` | Four cooperating shader layers — surface (4K day + 4K night + normal + specular, bump, tangent frame), cloud shell, haze, lit limb. All emit linear HDR. |
| `world/sky.js` | Procedurally painted Milky Way plus a custom star shader; `createEnvironment` builds a PMREM probe so metals have something to reflect. |
| `world/sun.js` | The Sun as a real body with glare, not an off-screen light source. |
| `world/orbits.js` | Shader-based orbit curves with dash, opacity and emphasis — not `THREE.Line`. |
| `world/craft.js` | Draco GLB loading with bounding-box normalisation, plus procedural solar arrays, a steerable optical head and a fallback bus. |
| `world/labels.js` | DOM label layer with occlusion and kind-based styling. |
| Post chain | `EffectComposer` → `RenderPass` → tuned `UnrealBloomPass` (threshold 0.90, tight radius) → `OutputPass`. |
| Camera rig | Critically-damped spherical rig with fly-to, distance-proportional zoom and bounded idle drift. |
| Solar composition | The reasoned phase constant that produces a crescent-lit Earth with continents along the daylight edge, a warm terminator and city lights. |

**Nothing in the original `src/components/three/codex/` was modified.** The adaptation lives in
`src/components/orbital/cinematic/` as a copy.

## What was transformed

The quality lives in the shaders and composition; the *meaning* lived in one config block.

| Before | After |
|---|---|
| `OPTITRACK LLCD` / optical terminal | **PRIMARY SPACECRAFT** / under analysis |
| `ASTEROID` / track candidate | **DEBRIS** / secondary object |
| `DSN BEACON` / receiver node | **CONJUNCTION** / close approach (a two-ring engineering marker at the computed crossing) |
| `ARTEMIS II`, `SURVEY RELAY` | Not instantiated — a crew vehicle and an optical relay dilute an orbital-safety frame |
| Optical link beam | **Relative-motion cue** between the spacecraft and the object closing on it, drawn only while they are actually converging |
| `LEO TRACK` | **PRIMARY ORBIT** |
| `GEO TRACK` | **DEBRIS ORBIT** — re-inclined so it genuinely crosses the primary |
| `TRANSFER TRAJECTORY` | **AVOIDANCE TRAJECTORY** — the primary orbit raised slightly |
| Two remaining tracks | Unlabelled background orbital traffic: "this shell is crowded" |
| Framing tuned for a left status panel | Re-tuned for a left copy column; idle drift bounded so the composition holds |

The conjunction point is found by sampling the same curves that are drawn, so the marker cannot
drift off the crossing, and both bodies open short of it and close on it.

---

## Variant A vs Variant B (Mission Control)

Both consume the **same** `SceneGeometry` from `useSceneGeometry.ts`, and since this pass both also
render the **same cinematic Earth and sky** via `CinematicWorld.tsx`. A variant chooses how a thing
is drawn; it never chooses where it is.

| | **Variant A — Standard** | **Variant B — Cinematic** |
|---|---|---|
| Earth / sky | Cinematic four-layer Earth, painted Milky Way | Identical |
| Lighting | Ambient + earthshine hemisphere + sun key | Same, plus a cool anti-sun fill |
| Tracks | Solid colour, semantic weight and dash | Per-vertex colour ramp — direction of travel readable from a still frame |
| Motion | Bodies rotate | Travelling head on each track shows relative motion without a timeline |
| Depth cues | Uncertainty corridor | Corridor plus orbital-shell reference rings |
| Bodies | Hubble (tracked) / Bennu (debris), bbox-normalised GLB | Identical |
| Extra cost | — | An outer scattering shell and ~6–10 draw calls |

**Recommendation: Variant B**, set as the default in `viewMode.ts`. It wins on first-glance
comprehension — the colour ramp and travelling heads show *convergence*, which is the whole point of
a conjunction — while being identical on scientific fidelity. Variant A stays one click away in the
HUD for unknown demo hardware, and keeps the shared geometry layer honest by having two consumers.

Switch the build default with `NEXT_PUBLIC_ORBITAL_VIEW_MODE=enhanced`.

---

## Assets and licensing

| Asset | Used as | Provenance |
|---|---|---|
| `hubble.glb` | Primary tracked spacecraft | Ships with this repository |
| `asteroid_bennu.glb` | Orbital debris / secondary object | Ships with this repository |
| `earth_day_4k`, `earth_night_4k`, `earth_clouds_2k`, `earth_normal_2048`, `earth_specular_2048` | Earth shader layers | Ship with this repository |
| `draco_decoder.js/.wasm` | GLB decompression | Ships with this repository |

**No new asset was downloaded or added during this work.** Every model and texture used was already
present in the repository and was previously unused or under-used.

**Open item, stated honestly:** the original spacecraft component cites `OPTITRACK_UI_SPEC.md`
for per-asset source, licence and evaluation. **That document is not present in this working tree**,
so the licences could not be confirmed from here. The subjects (Hubble, Bennu) are NASA missions
whose imagery and models are commonly public domain, but that is an expectation, not a verification.
Confirm the licence file before any public distribution.

---

## Performance

Measured in headless Chrome against the production build:

| | Result |
|---|---|
| Variant B, orbit framing | 30.2 fps |
| Variant B, encounter framing | 30.1 fps |
| Variant A, orbit framing | 30.1 fps |
| Production build | 2.2–6.4 s compile |
| Route response | 200 in 1–5 ms, all four routes |

**Read that honestly:** 30 fps is the headless `requestAnimationFrame` ceiling, not a GPU limit. It
shows only that neither variant falls below the cap and that they are indistinguishable from each
other. It does **not** establish the frame rate on a real display — see limitations.

Cost control: `dpr` capped at `[1, 1.75]`; one bloom chain, sized to the canvas, in the landing
scene only; no postprocessing in the Mission Control viewport; geometry memoised on the payload;
textures and GLBs disposed on unmount; all animation gated on `prefers-reduced-motion`; no per-frame
allocation in any frame callback.

## Known limitations

1. **Frame rate on the target machine is unverified.** The figure above is a headless cap. Open the
   page and watch it.
2. **Interactive camera feel is unverified by automation** — drag, wheel zoom, damped fly-to and
   bounded idle drift render and compile clean, but no human has driven them.
3. **The landing scene is illustrative.** Its orbit radii, periods and phases are chosen for
   legibility; they are scene units, not kilometres. The page says so. Real geometry appears only in
   Mission Control, from the backend.
4. **Asset licence documentation is missing from this tree** (above).
5. **The uncertainty cloud** (`relative_position_samples_plane_km`) is delivered by the backend and
   still not rendered — the most obvious next increment.
6. The landing scene and the Mission Control viewport remain two renderers: one imperative Three.js
   scene, one R3F canvas. They now share the Earth and sky implementation, but not the scene graph.
   Unifying them was not worth the regression risk at this stage.
