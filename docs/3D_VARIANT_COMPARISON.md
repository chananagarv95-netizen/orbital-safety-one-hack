# 3D Variant Comparison

**Date:** 2026-09-12
**Scope:** the Mission Control orbital viewport, `src/components/orbital/`

Both variants are rendered from the **same** `SceneGeometry` object produced by
`useSceneGeometry.ts`. A variant chooses how a thing is drawn; it never chooses where it is. The
switch therefore cannot change an orbital result, and there is no second interpretation of the
backend payload that could drift scientifically.

Shared by both: the camera rig (`OrbitalCamera`), object bodies (`OrbitalBody`), conjunction
marker, burn marker, semantic object language, legend, and the scale caption.

---

## Side by side

| | **Variant A — Standard** | **Variant B — Cinematic** |
|---|---|---|
| File | `variants/EnhancedScene.tsx` | `variants/CinematicScene.tsx` |
| Earth | `PlanetEarth` — GLSL day/night terminator, atmosphere, cloud shell | Same, plus an outer scattering shell |
| Lighting | Ambient + earthshine hemisphere + sun key | Same, plus a cool anti-sun fill so the night limb is not black |
| Stars | 6 000 | 9 000 |
| Tracks | Solid colour, semantic weight/dash per role | Per-vertex colour ramp — direction of travel readable from a still frame |
| Motion | Static tracks; bodies rotate | Travelling head on each track shows relative motion without a timeline |
| Depth cues | Uncertainty corridor | Corridor plus faint orbital-shell reference rings at each object's radius |
| Bodies | Hubble (tracked) / Bennu (secondary), bbox-normalised GLB | Identical |
| Draw calls | Fewer | ~6–10 more |

---

## Assessment

**Visual quality.** B is clearly richer. The scattering shell is what makes the limb read as
atmosphere rather than as an outline, and the shell rings give the eye something to judge depth
against — at orbit scale two tracks at 6 928 km and 6 931 km are otherwise indistinguishable in Z.
A is clean and correct but flatter.

**Scientific clarity.** B wins on one specific, substantive point: the direction-of-travel colour
ramp and the travelling heads let a viewer see *which way each object is going and how the two are
converging* from a static screenshot. That is the core of a conjunction, and A cannot show it
without the viewer watching for several seconds. Neither variant alters geometry to achieve this.

**Realism.** Equal where it matters — both use the same Earth shader, the same textures and the
same real spacecraft/debris geometry. B's extra fill light makes shadowed hardware readable, which
is what the reference scene did and why it looked considered.

**Judge comprehension.** B. In a five-second glance the pulsing conjunction marker, the converging
coloured tracks and the green post-maneuver path tell the story. A requires reading the legend.

**Performance.** No measurable difference. Both were measured at **30.1–30.2 fps** in headless
Chrome — but that figure is the headless requestAnimationFrame ceiling, not a GPU limit, so it
shows only that neither variant falls *below* the cap. B's additional cost is a handful of draw
calls and one extra fullscreen-ish transparent shell; there is no postprocessing pass, no particle
system and no per-frame allocation in either. **This has not been profiled on the target MacBook
Air under a real display refresh** — see the residual risk in the release report.

**Maintainability.** A is simpler. B adds roughly 120 lines, all of it rendering, all of it
isolated in one file.

**Backend fidelity.** Identical by construction — one geometry layer, verified by both variants
importing `SceneGeometry` and nothing else.

**Perceived originality.** B. A reads as a competent orbital plot; B reads as a product someone
designed.

---

## Recommendation

**Default: Variant B (Cinematic).**

It is better on the two dimensions that decide a hackathon demo — first-glance comprehension and
perceived craft — while being identical on scientific fidelity and showing no measured performance
penalty. It is the default in `viewMode.ts`.

**Variant A is kept, not deprecated**, and remains one click away in the scene HUD. It is the right
choice in two situations: unknown or heavily loaded demo hardware, and any moment where a judge
asks to see the plain geometry without the interpretive layers. Keeping it also keeps the shared
geometry layer honest — two consumers make accidental coupling obvious.

Switch the build default with:

```bash
NEXT_PUBLIC_ORBITAL_VIEW_MODE=enhanced npm run build
```
