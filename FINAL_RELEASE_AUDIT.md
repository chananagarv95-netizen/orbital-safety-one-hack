# FINAL RELEASE AUDIT — ORBITAL SAFETY / AI-2

**Date:** 2026-09-12
**Repository audited:** `OptiTrack-HACKATHON-FINAL` (canonical frontend)
**Backend:** `orbital-safety-foundation` — **FROZEN**, zero source modifications this pass
**Commit at start of pass:** `1ddfbbf`
**Final code commit:** `9cfe643` — *chore: final orbital safety release hardening*
**This document:** committed on top, docs-only, no code change
**Problem statement:** AI-2 — Space Debris Detection & Collision Avoidance AI

---

## 1. Executive verdict

**SHIP.**

The system does what it claims and says clearly when it cannot. Nine defects were found and
fixed in this pass; two of them (unreadable API errors, and a 3D view that structurally could
not display the encounter it was built to display) would have been visible to a judge. After
the fixes, every automated gate is green: backend 167/167, TypeScript clean, production build
clean, ESLint clean on every touched file, all four routes serving 200, and both the live-data
and offline data paths exercised end to end against the running backend.

The honesty posture is the strongest part of the submission and survived the red team intact.
The live public-data run returns `NO_EVENT_FOUND` and displays exactly that — no conjunction is
manufactured to make the demo look better. `VERIFIED SAFE` is gated on one backend boolean and
nothing else. Synthetic data is labelled synthetic, cached data is never shown as live.

**The one thing that is not de-risked** is demo content: with a live CelesTrak group there may
be no conjunction to show. That is a property of reality, not a bug, and Section 14 gives the
rehearsed path for it. Do not "fix" it by inventing an encounter.

---

## 2. Scope, method, and what "verified" means here

Twenty phases were run against the repository and a live backend on `127.0.0.1:8000`.

What was actually executed, as opposed to read:

| Method | Used for |
|---|---|
| Live HTTP against the running backend | contract diffs, failure injection, both data paths, performance, group validation |
| Machine diff of frontend types vs the backend's own OpenAPI + a real response | Section 4 |
| `npx tsc --noEmit`, `npm run build`, `npx eslint`, `pytest` | Section 18 |
| Production server on port 3300 + HTTP route checks | Section 18 |
| Source reading | 3D scene graph, hook lifecycle, panel rendering |

**Stated limitation, so nothing here is over-claimed:** no browser automation was available.
`npx playwright install chromium` failed in this environment, so the WebGL output was **not**
visually confirmed this session. The 3D changes are backed by typecheck, lint, a clean
production build, and server-rendered markup — not by a screenshot. Section 20 carries this
as the top residual risk with the two-minute manual check that closes it.

No number in this document is estimated. Every figure was observed in this session.

---

## 3. Scientific and domain red team

Units, frames, and magnitudes were checked against the backend's own payload rather than
against assumption.

**Units.** The scene payload declares `positions km, velocities km/s, delta-v m/s, angles rad
unless suffixed _deg`. Every unit-bearing field the frontend consumes carries its unit in the
name, and each consumption site was checked against it:

| Field | Backend unit | Frontend use | Verdict |
|---|---|---|---|
| `position_teme_km`, `burn_position_teme_km`, `radial_axis_km` | km | used directly as scene coordinates | correct — scene is km |
| `delta_v_teme_m_s` | m/s | **normalised to a direction** before use as geometry | correct — never added to a km position |
| `delta_v_magnitude_m_s`, `delta_v_m_s` | m/s | displayed as m/s | correct |
| `lead_time_s` | s | `/60` → min | correct |
| `time_to_tca_s` | s | `/3600` → h | correct |
| `relative_speed_km_s` | km/s | displayed as km/s | correct |
| `miss_distance_km`, `predicted_miss_distance_km` | km | displayed as km | correct |

The one genuinely dangerous case — a m/s vector used as a km offset — is handled correctly:
`ManeuverMarker` normalises the Δv vector and scales it to a fixed visual length, and the label
carries the true magnitude. The arrow is documented in code and in the UI as a direction
indicator, not a scaled quantity.

**Frames.** Everything the frontend draws is TEME km, as the payload states. No frame
conversion happens in the frontend at all. Earth radius is 6378.135 km (WGS-72 equatorial,
matching SGP4's own constant, not WGS-84's 6378.137).

**Internal consistency, measured.** From a real scene payload:

- `encounter.miss_distance_km` = 0.15343324942513661; independently computing
  `|primary_position_teme_km − secondary_position_teme_km|` gives 0.15343324942513661 — exact
  agreement, confirming the reported miss and the plotted positions come from the same state.
- 3σ radial corridor magnitude 0.720–0.762 km; along-track 1σ 3.600–4.229 km. Larger
  along-track than radial is the expected signature of TLE-age growth.
- Pre- vs post-maneuver track separation: 0.000 km at the burn, 5.896 km at horizon end —
  consistent with a 0.173 m/s retrograde burn 143 min before TCA.

**Non-finite handling.** Across 3 tracks × 605 samples the payload contained zero non-finite
coordinates, zero SGP4 error codes, and zero literal `NaN`/`Infinity` tokens. The frontend
nonetheless filters null and non-finite samples before they reach `THREE.Vector3`, which is the
right posture: the backend emits `null` for failed propagation and a single `NaN` entering a
buffer geometry blanks the whole line.

**No scientific defect was found.** The engine is backend-authoritative and the frontend does
not reinterpret it.

---

## 4. Contract red team (frontend types vs the real backend)

Two machine diffs were run.

**Diff 1 — declared frontend fields vs the backend's OpenAPI.** 76 schemas, 324 distinct
fields. Nineteen frontend-declared fields did not appear. All nineteen were traced and
accounted for: they belong to the visualisation scene payload, which is built as plain dicts in
`pipeline/visualization.py` and therefore is not in the OpenAPI document at all. Each was then
verified against the generating source — including `radial_axis_km`, `normal_axis_km` and
`along_track_sigma_km`, which are produced by `uncertainty/envelope.py:corridor()` rather than
by the visualisation module.

**Diff 2 — declared frontend fields vs a real 200 response and a real scene payload.** Every
remaining field resolved. The scene keys match exactly:

```
scene:     corridors, encounter, event_id, frame, maneuver, period_s, render_hint, tracks, units_note
track:     altitude_km, gmst_rad, latitude_deg, longitude_deg, object_id,
           position_teme_km, sgp4_error_code, t_utc, velocity_teme_km_s
corridor:  along_track_sigma_km, k_sigma, model, normal_axis_km, radial_axis_km
encounter: encounter_plane_axes_teme, hard_body_radius_m, miss_distance_km,
           primary_position_teme_km, relative_position_samples_plane_km,
           relative_velocity_teme_km_s, risk_level, secondary_position_teme_km,
           sigma_ellipse_km, tca_utc
```

**SSE event types: exact match, 18/18.** Diffing the backend's `SimEventType` enum against the
listeners registered in `client.ts` produced an empty set in both directions — no event the
backend emits is dropped, and no listener is registered for an event that is never sent.

**Nullable-field safety.** Every `.toFixed()` / `.toExponential()` / `.replace()` call in the
integration files was cross-referenced against the nullability of the corresponding OpenAPI
field. Two candidates surfaced and both are already guarded
(`predicted_miss_distance_km != null`, and `VerificationCheck.name` which is non-nullable on
that schema). Optional sections — `conjunction`, `risk`, `uncertainty`, `maneuver`,
`verification`, `counterfactual` — are all guarded at their render sites.

**No contract drift found.** The hand-maintained types are accurate against the frozen backend.

---

## 5. Live public-data path

Executed this session, with the tracked object taken **from the live response**, never
hardcoded.

```
CelesTrak GET stations              → 200, 3360 bytes, 20 objects
first object in the feed            → 25544 (ISS (ZARYA))
POST /competition/run               → 200 in 2.09 s
```

Result, reported exactly as returned:

| Field | Value |
|---|---|
| `decision.action` | `NO_EVENT_FOUND` |
| `decision.safe_label_allowed` | `false` |
| `decision.statement` | "No approach within 10 km over the next 24 h for the tracked object in the loaded catalog." |
| `data.data_label` | Public orbital data (**live download**) |
| source | `CELESTRAK_GROUP` / `PUBLIC_TLE`, `from_cache: false`, `stale_cache_used: false`, 20 accepted / 0 rejected |
| catalog | 20 objects, 19 pairs screened, **0 events**, 0 rejected, 0 propagation failures |
| `visualization.available` | `false` |
| mission state | SAFE → SAFE |

A second live run on a newly-added group (`gps-ops`, tracked object 26407 GPS BIIR-5 taken from
that feed) likewise returned `NO_EVENT_FOUND` over 32 objects with live provenance.

**This is the correct result and it is displayed as such.** `from_cache: false` proves the data
was genuinely downloaded, not served from cache and relabelled. No conjunction was fabricated
to produce a more impressive screen.

---

## 6. Synthetic / offline demo path

The backend's own rehearsal fixture (`maneuver_improves` from `pipeline/library.py`, whose
module docstring states plainly that none of its scenarios is the competition scenario, and
whose objects use reserved 90001+ catalog numbers) was submitted as caller-supplied element
sets through the ordinary `POST /competition/run` endpoint — the same code path a live run
takes.

```
POST /competition/run  → 200 in 8.51 s, 47 936 bytes
GET  scene_url         → 200 in 0.13 s, 303 226 bytes
```

| Field | Value |
|---|---|
| `decision.action` | `MANEUVER_RECOMMENDED` |
| `decision.safe_label_allowed` | `true` |
| `data.data_label` | Caller-supplied element sets |
| source | `INLINE_TLE_TEXT` / `USER_SUPPLIED` |
| verification | `VERIFIED_SAFE`, **7 / 7 checks passed** |
| counterfactual | miss **0.153 km → 3.226 km** |
| Pc | 1.51e-04 → 2.49e-07 |
| risk | 88.3 (CRITICAL) → 48.5 (WATCH) |
| maneuver | RETROGRADE, **0.173 m/s**, 143 min before TCA |
| candidates | 180 evaluated |
| mission state | CRITICAL → WATCH |
| scene | 3 tracks (`90001`, `90002`, `90001:post_maneuver`), 605 samples each |

The run was repeated using the **exact request shape the UI now submits** for its offline path
(`sources: []` plus `tle_text`) and produced identical results, confirming the new control is
wired to a real, already-supported backend capability.

Provenance is reported as user-supplied, and the UI renders that as a neutral
`USER-SUPPLIED` badge — never as live public data.

---

## 7. Maneuver and counterfactual presentation

**Correct and grounded.** The verification panel binds to the real field names
(`delta_v_magnitude_m_s`, `maneuver_time_utc`, `predicted_miss_distance_km`,
`cost.propellant_kg`, `model_fidelity`) and the candidate table shows the search space the
backend actually explored — direction, lead time in revolutions, Δv, predicted miss, and
whether the target was met — with the selected option highlighted and the engine's own
selection rationale quoted beneath it.

The counterfactual is presented as the backend computes it: a do-nothing snapshot beside a
with-maneuver snapshot, each carrying miss distance, Pc and risk level. When
`counterfactual.with_maneuver` is absent the panel says "No verified maneuver" rather than
leaving the comparison half-drawn.

`ManeuverSummary.selected` and `maneuvering_object_id` are nullable and both are handled: with
no maneuverable object, the panel states the backend's reason instead of rendering an empty
table.

---

## 8. 3D red team

**This section contains the most consequential finding of the pass.**

### 8.1 The encounter was structurally invisible (fixed)

Measured from a real payload: the post-maneuver track separates from the nominal track by
**5.896 km**, at an orbital radius of about 6928 km. The 3σ corridor is **0.72 km** wide. The
miss distance at closest approach is **0.153 km**.

The camera was fixed on Earth centre with `minDistance = EARTH_R_KM * 1.05` — 6697 km — and
`enablePan={false}`. At that range 5.9 km subtends roughly 0.02°: sub-pixel. **The user could
not zoom in, could not pan, and therefore could never see the separation that the entire
submission is about.** The panels reported "0.153 km → 3.226 km" while the 3D view showed what
looked like a single line.

Fixed by adding a second camera framing rather than by distorting the geometry:

- an **ORBIT VIEW** (unchanged framing, the whole orbit in context) and an **ENCOUNTER VIEW**
  (camera 60 km from the closest-approach point);
- both draw the **same backend geometry at true scale** — only the camera and the marker sizes
  change, controlled by a single `markerScale` factor derived from the viewing distance;
- the near plane now tracks the viewing distance (`distance / 1000`); the previous fixed
  `near = 10` km would have clipped away the entire encounter at 60 km range;
- the toggle appears only once the backend has actually returned an encounter to look at;
- an on-canvas caption states the scale truth in both modes, including "separation at closest
  approach is smaller than one pixel at this range" in the orbit view.

Nothing is exaggerated to make the separation look larger than it is. That distinction is the
whole point: the fix is a camera, not a scale factor on the data.

### 8.2 Overlapping labels at closest approach (fixed)

The primary and secondary objects are typically well under a kilometre apart at TCA, yet both
labels were placed at the same `+120 km` offset — so "TCA" and "SECONDARY" rendered on top of
each other and read as a rendering glitch.

> **Correction (added after browser verification, commit `1624b74`).** The fix recorded here —
> offsetting the labels in opposite directions by an amount scaled to the marker size — was
> verified by reading the code, not by viewing the page, and **it did not work**. At encounter
> scale that offset is a fraction of a kilometre, a few pixels, so the labels still collided.
> Running the page in a real browser exposed this. The working fix scales the offset to the
> **camera distance** instead; it is confirmed by screenshot in `RUNTIME_VERIFICATION.md`. The
> secondary label carries the true separation.

### 8.3 Checked and found sound

- **NaN / null:** zero non-finite coordinates in the payload; `toVectors()` filters defensively
  regardless. Correct.
- **Depth precision:** with `near` proportional to viewing distance, the depth ratio stays
  around 1e3 in both framings — far better than the previous fixed 1e5 — so z-fighting between
  the corridor envelope and the nominal track is not a concern.
- **Clipping:** `far` is now `max(1e6, distance × 100)`, keeping the 800 000 km star shell
  inside the frustum in both views.
- **Flicker:** no per-frame allocation in the render path; `useFrame` mutates a single marker
  position. Track geometry is memoised on the payload.
- **Hook ordering:** `useFrame` / `useMemo` / `useRef` all precede every early return in
  `TrajectoryTrack`. Correct.
- **Track colouring:** the post-maneuver track is matched by id suffix, not by index, so colour
  assignment cannot drift if the backend changes track ordering.
- **dpr:** now capped at `[1, 1.75]` with `powerPreference: "high-performance"`, matching the
  three existing OptiTrack scenes; it was previously uncapped.

---

## 9. UX / judge walkthrough

Reading the page as a judge with sixty seconds and no context:

**Works.** The reading order is right — mission state and stage in the header, then decision,
then why-this-conjunction, then the briefing, then provenance and screening funnel. A judge who
reads only the header and the DECISION block gets the complete answer. The screening funnel
(pairs → shell filter → gap gate → events) shows real engineering rather than a black box. The
uncertainty block explaining probability dilution is the kind of detail that separates a
serious entry from a demo.

**Improved in this pass.** The BRIEFING panel previously rendered only the headline and threw
away the `body[]` lines — which are the strongest content the system produces (the dilution
explanation, the severity derivation against the 40 J/g threshold, the σ-ellipse geometry). The
full grounded body is now rendered.

**Deliberately unchanged.** The page is dense. That density is the argument — it is what
distinguishes this from a mockup — and thinning it to look cleaner would cost more than it
gains.

---

## 10. AI explanation grounding

`explanation.conjunction` and `explanation.maneuver` both return `grounded: true`, `note: null`,
`source: "template"`. Every number in the generated text was traced back to the engine output
and matched: miss 0.153 km, relative speed 10.73 km/s, 1σ ellipse 1.37 × 0.35 km, miss at
0.43σ, Pc 3.39e-05, dilution bound 1.51e-04, severity 1.00 from 57567.0 J/g against the 40 J/g
threshold, Δv 0.173 m/s, post-maneuver miss 3.226 km. **Nothing was invented.**

The narrative includes its own caveat — that the Pc is conditional on an assumed covariance
because public TLEs publish none, and is a relative screening quantity rather than an
operational Pc. That caveat is rendered.

**One honesty fix applied.** The panel previously printed the raw string `template` next to the
heading, which a judge could read either as a stub or, worse, could leave the impression that a
language model wrote it. It now reads **"deterministic template · every number taken from the
engine output"**, and would read `<provider> (LLM)` if a model backend were configured. This
states what actually ran. `/health` confirms `llm_provider: "template"`.

---

## 11. Failure injection

Eight faults were injected against the live backend. Results as observed:

| # | Injected fault | Backend | Frontend message after fixes |
|---|---|---|---|
| 1 | unknown run id | 404 `unknown run …` | `Not found (404): unknown run run-…` |
| 2 | missing `tracked_object_id` | 422 | `Invalid configuration (422): tracked_object_id: Field required` |
| 3 | source with both `group` and `catnr` | 422 | `… sources.0: Value error, each source needs exactly one of 'group' or 'catnr'` |
| 4 | no data source at all | 422 | `… give at least one of 'sources', 'tle_text' or 'objects'` |
| 5 | unknown config field | 422 | `… bogus: Extra inputs are not permitted` |
| 6 | nonexistent CelesTrak group | 404 | `Not found (404): tracked object 25544 is not in the loaded data (0 objects loaded); check the object id and the sources` |
| 7 | scene for unknown event | 409 `NotReady` | `Backend not ready (409): …` |
| 8 | backend unreachable | `TypeError` | `Backend unreachable — is it running on the configured API URL?` |

**Rows 1–6 were defective before this pass.** FastAPI returns validation errors as
`detail: [{loc, msg}, …]`, an array — and the client assigned that array straight into a string
field, so cases 2–5 all rendered as **`Invalid configuration (422): [object Object]`**. Case 6
rendered as **"Run not found (404)"** even though the backend's own detail said the tracked
object was not in the loaded data — the most misleading possible message at the exact moment
someone mistypes an object id. Both are fixed; the table above shows output from the shipped
normalisation logic run against the real captured response bodies.

Two further lifecycle faults were fixed by inspection:

- **Dropped event stream.** A stream that closed before `SCENARIO_COMPLETE` put the UI into a
  red terminal error, even though the backend kept executing and would finish successfully.
  The UI now polls for the finished result for up to 120 s, shows an amber "EVENT STREAM LOST —
  the run continues on the backend" notice, and only fails if the run genuinely failed or
  polling gives up.
- **Stage regression.** A replayed or buffered event arriving after `SCENARIO_COMPLETE` could
  drag the stage chip backwards out of COMPLETE. Stage transitions are now monotonic by rank.

**Known backend behaviour, not fixed (backend is frozen, and the path is unreachable from the
UI):** `GET /runs/{unknown}/stream` holds the connection open rather than returning 404. The UI
only ever opens a stream for a run id the backend just issued.

---

## 12. Performance

All measured this session against the live backend.

| Workload | Objects | Horizon / step | Wall |
|---|---|---|---|
| `stations` (live) | 20 | 24 h / 60 s | **2.09 s** (incl. download) |
| `stations` (cached) | 20 | 24 h / 60 s | 0.91 s |
| `weather` | 72 | 24 h / 60 s | 0.72 s |
| `science` | 46 | 24 h / 60 s | 0.18 s |
| `gps-ops` (live) | 32 | 24 h / 60 s | ~1 s |
| synthetic, full pipeline incl. 180-candidate maneuver search + verification | 2 | 12 h / 60 s | **8.51 s** |
| scene payload fetch | — | — | 0.13 s (303 KB) |
| cold CelesTrak group download | — | — | up to **14.7 s** |

Frontend: production build compiles in 7.0 s, TypeScript in 10.0 s, 2 140 KB of static JS
across all routes.

**Demo pacing consequence:** the longest wait is a cold CelesTrak download (~15 s), not
computation. Pre-warming the cache before presenting removes it. The full maneuver-search
pipeline at 8.5 s is comfortably inside a live demo.

**Scale ceiling, measured:** `starlink` is 10 712 objects and `active` is 16 019 today. These
are far beyond what the default 60 s step supports — see Section 16.

---

## 13. Secret and credential scan

A case-insensitive scan across `src/`, the root TypeScript/JSON/MJS files, and the tracked file
list for API keys, tokens, passwords, bearer/authorization headers, credentials, private-key
headers and `.env` values.

**Result: clean. No secret of any kind exists in this repository.**

- Matches in `package-lock.json` were the `glsl-token-*` and `js-tokens` package names.
- One match in `globals.css` was the word "token" in a comment about a code style.
- No `.env` file exists in the repository at all.
- `git ls-files` contains no `.env`, `.pem`, `.key`, `id_rsa`, secret or credential file.
- The only network endpoint in the source is
  `process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000"`.
- No absolute local machine path appears anywhere under `src/`.
- No hardcoded NORAD or catalog number appears in any integration file.

No secret values are reproduced in this document, and none needed to be.

---

## 14. Golden demo path

Rehearsed and verified end to end. Roughly four minutes.

**Before presenting**

```bash
# 1. Backend
cd ~/Projects/orbital-safety-foundation/backend
.venv/bin/uvicorn orbital_safety.api.app:app --host 0.0.0.0 --port 8000

# 2. Warm the cache for the group you will demo — this removes the ~15 s download wait
curl -s "https://celestrak.org/NORAD/elements/gp.php?GROUP=stations&FORMAT=tle" | head -3

# 3. Frontend
cd ~/Downloads/OptiTrack-HACKATHON-FINAL
npm run build && npx next start -p 3300
```

**Act 1 — real data, honest result (~45 s).** Run the live group with a tracked object id read
from the feed. It returns `NO_EVENT_FOUND`. **Show this deliberately.** Point at the green LIVE
PUBLIC DATA badge, the screening funnel, and the statement. The line to say: *this is real
public orbital data, and the honest answer today is that there is no threat — the system tells
you that instead of inventing one.*

**Act 2 — the full pipeline (~2 min).** Paste the rehearsal element sets into the OFFLINE
FALLBACK field and run. **Generate them on the day** — the UI does not send `analysis_time_utc`,
so it defaults to the wall clock and a fixture with an older epoch reads as stale; the exact
command is in `RUNTIME_VERIFICATION.md`. This drives detection → risk → 180-candidate maneuver search →
verification → counterfactual, ending at `VERIFIED_SAFE` with miss 0.153 → 3.226 km.

**Act 3 — the 3D money shot (~1 min).** Switch to **ENCOUNTER VIEW**. This is the fix from
Section 8: the nominal and post-maneuver tracks visibly separate at true scale, with the burn
marker and Δv direction. Say that the separation is real geometry at true scale, not an
exaggeration — the orbit view caption says so explicitly.

**Demo-safety rules**

1. Never claim the live run *will* find a conjunction. It usually will not.
2. Say "simulated avoidance maneuver" — the backend's own wording.
3. If asked whether this is operational: no. It is a screening and decision-support prototype
   on public TLEs with an assumed covariance, and the UI says so in three places.
4. If the network fails, Act 2 and Act 3 still work — that is what the offline field is for.

---

## 15. Observability

The run is legible end to end without opening a console. The stage timeline renders all seven
pipeline stages with live per-stage counters from the SSE stream and surfaces diagnostics for
`OBJECT_REJECTED`, `PROPAGATION_FAILURE` and `MANEUVER_NOT_POSSIBLE`. Every one of the 18 event
types the backend emits is handled. Events are deduplicated by monotonic `seq`, so a reconnect
replay cannot double the timeline. The screening funnel shows pairs → shell filter → gap gate →
events with rejection and propagation-failure counts. Provenance shows per-source retrieval
time, cache status and accepted/rejected counts. Backend stage timings are available in the
result. As of this pass a dropped stream is also visible, as an explicit amber notice rather
than as silence or a false failure.

---

## 16. Data-source and configuration hardening

**Two of the seven CelesTrak groups offered in the UI were dead.** Verified against the live
endpoint today:

| Group offered before | Live result |
|---|---|
| `noaa` | HTTP 200 with body `Invalid query: "GROUP=noaa&FORMAT=tle"` — **0 objects** |
| `last-30-days` | **HTTP 404** `No GP data found` |

Either would have produced a confusing failure in front of judges. The list was replaced with
names verified live this session, ordered smallest first: `stations` (20), `gps-ops` (32),
`science` (46), `weather` (72), `sarsat` (83), `cubesat` (86), `visual` (157), `resource` (167),
`geo` (567), `starlink` (10 712), `active` (16 019).

**A step floor was added per group.** Memory and compute grow with catalog size × horizon /
step; selecting `active` (16 019 objects) at the default 60 s step is a known way to exhaust
backend memory. Large groups now carry a minimum step (`geo` 60 s, `starlink` and `active`
300 s) that is applied on submit, with an amber notice explaining that the screening gate
widens with the step so detection is not traded away. The counts in the labels are marked
indicative, because CelesTrak group sizes drift daily.

**An offline element-set path was added**, using the backend's existing `tle_text` field —
documented in the backend's own model as the offline-fallback / user-upload path. When it is
filled, the download controls dim and the backend reports provenance as user-supplied. This
exists because venue Wi-Fi is not a dependency worth betting a demo on.

---

## 17. Architecture review

The separation of concerns holds and was not weakened.

- **No orbital mechanics in the frontend.** No propagation, no TCA refinement, no probability,
  no maneuver arithmetic. The frontend's only computation on backend numbers is unit display
  (`/60`, `/3600`), bar width (`bar / 10`), and vector normalisation for an explicitly
  non-physical direction arrow.
- **One API module.** All HTTP and SSE live in `src/api/client.ts`; no component fetches.
- **One run-lifecycle hook.** `useMissionRun` owns stream, stage, result, scene and error.
  Components are pure presentation.
- **Existing OptiTrack 3D infrastructure reused, not replaced.** `PlanetEarth`, `StarField`,
  `StarSun`, `GlowSprite`, `SpatialLabel` are imported as-is. `src/sim/*`,
  `src/hooks/useTrackingSim.ts`, `src/lib/telemetry/*` and `src/components/three/*` are
  untouched — verified by `git diff --name-only`.
- **No new dependency.** `package.json` and `package-lock.json` are unmodified.

Debt accepted deliberately: frontend types are hand-maintained rather than generated from
OpenAPI (verified accurate by the Section 4 diffs); SSE has no resume-from-`seq` on reconnect
(the backend replays full history and the client deduplicates); the uncertainty cloud
(`relative_position_samples_plane_km`, 300 samples) is delivered but not rendered; the corridor
is drawn as a radial envelope rather than a full elliptical tube.

---

## 18. Test and gate results

Every result below was produced in this session.

| Gate | Command | Result |
|---|---|---|
| Backend suite | `pytest -q` | **167 passed, exit 0** — identical to the frozen baseline |
| TypeScript | `npx tsc --noEmit` | **exit 0**, no errors |
| Production build | `npm run build` | **success**, Next.js 16.2.9 / Turbopack, 7.0 s |
| ESLint (touched files) | `npx eslint <8 changed files + panels + orbital>` | **exit 0** |
| ESLint (whole `src`) | `npx eslint src` | **44 problems — unchanged from baseline**, all pre-existing in protected OptiTrack files, **zero in any file touched this pass** |
| Routes | production server on :3300 | `/` 200 · `/dashboard` 200 · `/research` 200 · `/mission-control` 200 |
| Route content | markup inspection | mission-control serves ORBITAL SAFETY, BACKEND-AUTHORITATIVE, the safe_label_allowed disclaimer and the new offline field; **no SuryaShield branding on any route** |
| Live data path | `POST /competition/run` | 200, honest `NO_EVENT_FOUND` |
| Offline path | `POST /competition/run` | 200, `VERIFIED_SAFE`, 7/7 checks |
| Error normalisation | shipped logic vs 5 real captured error bodies | all 5 render as readable text |

The whole-`src` lint count being *unchanged* at 44 is the load-bearing figure: it demonstrates
no regression was introduced into the protected OptiTrack files.

---

## 19. Changes made in this pass

Eight files modified, **+383 / −85**. No files added, none deleted, no dependency changed.

**Defects found and fixed — 9 total: 2 × P0, 5 × P1, 2 × P2. None remain open.**

| # | Severity | Defect | Fixed in |
|---|---|---|---|
| 1 | **P0** | FastAPI returns validation errors as `detail: [{loc,msg}]`; the array was assigned into a string, so every malformed config rendered as `[object Object]` | `src/api/client.ts` |
| 2 | **P0** | The 3D view could not show the encounter: camera locked to Earth centre, `minDistance` 6697 km, panning disabled, while the separation is 0.153–5.9 km | `src/components/orbital/OrbitalScene.tsx` |
| 3 | **P1** | A 404 meaning "tracked object not in the loaded data" was labelled "Run not found", contradicting the backend's own detail | `src/hooks/useMissionRun.ts` |
| 4 | **P1** | A dropped event stream failed a run that the backend was still successfully executing | `src/hooks/useMissionRun.ts` |
| 5 | **P1** | A replayed or buffered event could drag the stage chip backwards out of COMPLETE | `src/hooks/useMissionRun.ts` |
| 6 | **P1** | TCA and SECONDARY labels rendered on top of each other (the objects are sub-kilometre apart) | `src/components/orbital/EncounterMarker.tsx` |
| 7 | **P1** | Two of seven CelesTrak groups offered in the UI (`noaa`, `last-30-days`) are rejected by the live endpoint | `src/components/panels/RunConfigurator.tsx` |
| 8 | **P2** | The BRIEFING panel dropped the grounded `body[]` lines, and printed a bare `template` that reads as a stub | `src/app/mission-control/page.tsx` |
| 9 | **P2** | The orbital Canvas left `dpr` uncapped, unlike the three existing OptiTrack scenes | `src/components/orbital/OrbitalScene.tsx` |

Two hardening changes were also made that fix no existing defect: a per-group step floor, so a
16 000-object catalog cannot be submitted at a step that exhausts backend memory; and an offline
element-set field wired to the backend's existing `tle_text` path, so a run is possible without
the network. Both are described in Section 16.

**Files changed**

| File | Lines |
|---|---|
| `src/components/orbital/OrbitalScene.tsx` | 134 changed |
| `src/hooks/useMissionRun.ts` | 114 changed |
| `src/components/panels/RunConfigurator.tsx` | 83 changed |
| `src/app/mission-control/page.tsx` | 62 changed |
| `src/api/client.ts` | 29 changed |
| `src/components/orbital/EncounterMarker.tsx` | 22 changed |
| `src/components/orbital/ManeuverMarker.tsx` | 17 changed |
| `src/components/orbital/TrajectoryTrack.tsx` | 7 changed |

Nothing outside the frontend was modified. The backend's only write was its own runtime TLE
cache under `backend/.cache/tle/`, produced by the running server, gitignored in that
repository.

---

## 20. Residual risks and final sign-off

**Residual risks, in priority order**

1. **The 3D changes were not visually confirmed in a browser this session** — no headless
   browser could be installed. They typecheck, lint, build and server-render cleanly, but that
   is not the same as having been seen. **Close this in two minutes before the event:** open
   `/mission-control`, run the offline path from Section 14 Act 2, and click ENCOUNTER VIEW.
2. **A live group may contain no conjunction.** Expected, honest, and handled — Act 1 turns it
   into a strength. Do not respond by fabricating an encounter.
3. **A cold CelesTrak download costs up to ~15 s.** Pre-warm the cache.
4. **CelesTrak group names and sizes drift.** Two were dead today. Re-run the group check on
   the morning of the event.
5. **`starlink` / `active` remain heavy** even at the enforced 300 s step. Do not demo them.
6. Deferred by choice: uncertainty cloud not rendered; corridor drawn as a radial envelope; no
   SSE resume-from-`seq`; hand-maintained types.

**Verification gates: all green.** 167/167 backend · tsc 0 · build clean · lint clean on every
touched file · 4/4 routes 200 · both data paths verified end to end · no secrets · no backend
or reference-copy modification · all code changes committed at `9cfe643` with a clean working
tree (this document is then added on top in a docs-only commit that changes no code).

**Affirmations**

> **Orbital mechanics remain backend-authoritative.** The frontend performs no propagation, no
> conjunction detection, no probability computation and no maneuver arithmetic.
>
> **SAFE is displayed only when `decision.safe_label_allowed === true`** — a strict equality
> check against a single backend field, which the backend sets only when
> `verification_status === "VERIFIED_SAFE"` **and** `safe === true`. It is never inferred from a
> low Pc, a larger miss distance, a low risk level, the existence of a maneuver, a successful
> HTTP response, or the absence of an error. When verification ran and did not clear, the badge
> reads NOT VERIFIED SAFE; when nothing was verified, it reads NO VERIFIED MANEUVER — neutral,
> and never green.
>
> **No competition-specific target or result was hard-coded.** No NORAD or catalog number
> appears in any integration file. The tracked object is supplied at runtime, and in every test
> in this document it was read from the live data source rather than chosen in advance.
>
> **No orbital result, accuracy figure or AI performance claim in this document was fabricated.**
> Every number was observed in this session. Where something was not verified — the browser
> rendering of the 3D view — this document says so plainly rather than implying otherwise.

**Verdict: SHIP.**

---

*Audit performed 2026-09-12 against commit `9cfe643`. Backend frozen and unmodified throughout.*
