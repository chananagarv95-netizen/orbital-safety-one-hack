# Runtime Verification

**Date:** 2026-09-12
**Repository:** `OptiTrack-HACKATHON-FINAL` (canonical frontend)
**Backend:** `orbital-safety-foundation` — untouched, still frozen
**Commit at start:** `1466de2`
**Commit at end:** `1624b74`

---

## Initial failure

`next dev` (PID 25302, Next 16.2.9) held port 3000 in LISTEN state but returned **zero response
bytes** to every request. `/`, `/mission-control` and `/_next/static/` all connected and then
hung. The dev log contained no error.

---

## Evidence

Collected before changing anything.

| Observation | Value |
|---|---|
| Port 3000 owner | PID 25302, child of `next dev` run **from this repository** — so the port was genuinely ours |
| CPU | **554–688%**, sustained, state `R+` (~5.5 of 8 cores) |
| RSS | **840 MB → 1123 MB**, oscillating — repeated allocation and GC, not one steady compile |
| Native module | `next-swc.darwin-arm64.node` with many `tokio-runtime-worker` threads and a `notify-rs fsevents loop` |
| Spin signature | `swtch_pri` / `cthread_yield` frames — threads yielding, i.e. busy-waiting |
| Dev log | `○ Compiling /mission-control ...` at 00:03:56, then nothing |
| **Trace growth** | **0 bytes in 20 s** while burning 620% CPU — even the periodic `turbopack-persistence` snapshots had stopped |
| Long-timeout request | `curl --max-time 300` → **159 s, 0 bytes** (ended only because I stopped the server) |
| `.next` total | **762 MB**, of which **`.next/dev/cache` = 637 MB** |
| Prior successful dev compiles (from trace) | `/mission-control` in 51.8 s and 54.5 s |
| Production build of the same code | **7.0 s** |
| System | 8 GB RAM, 8 CPUs, **2555 MB of 4096 MB swap in use**; `freeMem` at dev start 123 MB |
| Other servers running | ports 3100, 3200, 3300 plus two orphans — all pre-existing |

The zero-trace-growth measurement is the one that settled it. A merely slow compile still emits
periodic persistence snapshots; this process emitted none while pinning five cores. That is a
livelock, not slowness.

I initially suspected the user's 5–10 s curl timeouts were simply too short for a 52 s cold
compile. **That hypothesis was tested and disproved** by the 300 s request, which returned
nothing after 159 s.

---

## Root cause

**A stale / corrupted Turbopack persistent development cache in `.next/dev/cache` (637 MB).**

`next dev` in Next 16 keeps a persistent filesystem cache for the dev bundler. That cache had
grown to 637 MB across many dev and production builds sharing one `.next` directory. On startup
the Turbopack runtime entered an unrecoverable spin while working against it: full CPU, growing
memory, no forward progress, no output.

This was established by controlled experiment, not inference — see **Tests performed**. The two
runs differed in exactly one variable (`.next` present vs. removed) and produced opposite
outcomes.

### Ruled out

| Hypothesis | Verdict | Why |
|---|---|---|
| **Workspace-root / lockfile inference** (`~/package-lock.json`) | **Not the cause** | The warning appeared **identically in the failing run and the passing run**. It is cosmetic here. No lockfile was deleted and no `turbopack.root` was added. |
| Application regression | **Not the cause** | Production builds the identical code in 7.0 s and serves `/mission-control` in ~1 ms |
| Server-side module/import deadlock | **Not the cause** | Same module graph renders fine in production and, after the cache clear, in dev |
| Parent/child process problem | **Not the cause** | Parent `next dev` was idle and healthy; the child was the one spinning |
| Stuck process alone | **Symptom** | Restarting without clearing the cache reproduced the hang exactly |
| Memory pressure | **Contributing, not causal** | 8 GB machine well into swap makes it worse, but a clean cache works fine on the same machine |
| Browser/WebGL problem | **Not applicable** | The HTTP server never returned HTML; WebGL cannot affect that. Verified separately — see below |

---

## Tests performed

| # | Test | Configuration | Result |
|---|---|---|---|
| 1 | Long-timeout request to the original stuck server | port 3000, 637 MB cache | **FAIL** — 159 s, 0 bytes |
| 2 | **Experiment A (control)** — restart dev, nothing changed | port 3400, cache intact, root warning present | **FAIL** — no response in 205+ s at 554–688% CPU. Hang reproduced |
| 3 | **Experiment B** — `rm -rf .next` only, no config or source change | port 3400, root warning **still present** | **PASS** — `/` 200 in **2.83 s**, `/mission-control` 200 in **461 ms** |
| 4 | All dev routes after clear | port 3400 | `/` `/dashboard` `/research` `/mission-control` all **200** |
| 5 | `/_next/static/` and a real chunk | port 3400 | 308 (normal redirect) and 200 — the static hang is gone |
| 6 | Clean production build from empty `.next` | — | **PASS** — 6.6 s, 6 routes |
| 7 | Production server | port 3300 | all 4 routes **200**, 1–4 ms |
| 8 | **The user's exact original command** — `curl -I http://localhost:3000/mission-control` | dev, port 3000 | **200 in 228 ms** |
| 9 | TypeScript | — | exit 0 |
| 10 | ESLint (touched files) | — | exit 0 |
| 11 | ESLint (whole `src`) | — | 44 problems — **unchanged baseline**, all pre-existing in protected OptiTrack files |
| 12 | Backend still frozen and healthy | `/health` | ok, 167/167 unchanged from the release audit |
| 13 | Full browser flow ×2 | Chrome, production | **PASS** — see below |

`--webpack` exists in this Next version (confirmed from `next dev --help`, not guessed) and was
held as a fallback. **It was not needed** — the Turbopack dev path works once the cache is
cleared — so no package script was changed.

---

## Changes made

### Cleanup — WORKAROUND (no code)

`rm -rf .next` in the canonical frontend. `.next` is gitignored and fully regenerated by
`next build` / `next dev`. Nothing else was removed: `package.json`, `package-lock.json`,
`next.config.ts`, `src/`, the backend and every reference repository are untouched.

This resolved the hang. **It is a workaround, not a permanent fix** — the underlying Turbopack
cache defect is upstream and could recur. The one-line recovery is in *Exact commands* below.

### Source change — FIXED (one real defect, found by looking at the rendered page)

Once HTTP worked I ran the page in a real browser, and that exposed a defect the earlier release
audit had recorded as fixed when it was not.

**`FINAL_RELEASE_AUDIT.md` §8.2 claimed the overlapping TCA / SECONDARY labels were fixed. They
were not.** That claim came from reading the code rather than viewing the result. The previous
offset scaled with *marker size*, which at encounter scale is a fraction of a kilometre — a few
pixels — so the two labels still rendered on top of each other in both framings.

Fix (`1624b74`, 2 files, +28 / −5): the objects genuinely are ~0.153 km apart, so the label
separation must be a fraction of the **camera distance**, not of the geometry. `OrbitalScene`
now passes `labelOffsetKm` (5% of viewing distance) and `EncounterMarker` pushes the two labels
to opposite sides by that amount.

Against the Phase 8 bar: (A) demonstrated by screenshot; (B) caused by repository code; (C) two
files, text offset only; (D) no marker position, scale or scientific value altered; (E) the
safety gate is untouched; (F) the backend contract is untouched.

No other source file was modified. No dependency, no framework, no panel, no backend, no
reference copy.

---

## Production result

**PASS.** Clean build from an empty `.next` in 6.6 s, 6 routes emitted.

| Route | Status | Time |
|---|---|---|
| `/` | 200 | 1.6 ms |
| `/dashboard` | 200 | 1.4 ms |
| `/research` | 200 | 1.6 ms |
| `/mission-control` | 200 | 1.0 ms |
| `HEAD /mission-control` | 200 | 1.2 ms |

---

## Dev result

**PASS.** Turbopack dev, unchanged scripts and config.

| Route | Status | Time |
|---|---|---|
| `/` | 200 | 40 ms |
| `/dashboard` | 200 | 33 ms |
| `/research` | 200 | 31 ms |
| `/mission-control` | 200 | 31 ms |

First compile after a cache clear costs ~2.8 s; subsequent requests are warm. The workspace-root
warning still prints and is harmless.

---

## Browser verification status

**VERIFIED — actually performed**, with real Chrome (Playwright `channel: "chrome"`, headless,
1680×1050) against the production server. The chromium download that failed during the release
audit was bypassed by driving the installed Chrome. Screenshots were captured and inspected.

The complete flow was run **twice**, including a full page reload between runs:

| # | Check | Result |
|---|---|---|
| 1 | Page loads | `h1` = ORBITAL SAFETY MISSION CONTROL |
| 2 | Offline / synthetic path | tracked object `90001` + pasted element sets accepted |
| 3 | Full pipeline | 64 events; ingestion → propagation → screening (10 detected) → risk (10 assessed) → maneuver search (24 candidates) → verification |
| 4 | **VERIFIED SAFE** | badge visible; decision MANEUVER RECOMMENDED; `MISSION WATCH (was CRITICAL)` |
| 5 | **ENCOUNTER VIEW** | toggle present and functional |
| 6 | **Pre/post maneuver separation visible** | **yes** — nominal and post-maneuver tracks visibly diverge at true scale, camera 60 km from closest approach |
| 7 | TCA marker | visible, red, with timestamp and `MISS: 0.153 km` |
| 8 | Secondary marker | visible, orange, with `SEPARATION 0.153 KM` |
| 9 | Burn marker | visible, green |
| 10 | Δv direction | drawn from the burn point, labelled `BURN 0.173 M/S · RETROGRADE` |
| 11 | Labels | **legible and non-overlapping in both views after `1624b74`** (they overlapped before — that is how the defect was found) |
| 12 | ORBIT VIEW | Earth, both orbits, corridor, markers all render |
| 13 | Switch back | works, no artifacts |
| 14 | Refresh | clean reload |
| 15 | Repeat | identical result on run 2 |
| — | Console errors | **NONE** |
| — | Page errors | **NONE** |
| — | WebGL | context present on the orbital canvas, 1016×518 drawing buffer |

Counterfactual `0.153 km → 3.226 km`, `Pc_used 1.51e-04 → 2.49e-07` and the grounded briefing
(`deterministic template · every number taken from the engine output`) were all confirmed on
screen.

**Not covered by automation:** interactive orbit dragging/zoom with a mouse, and sustained
animation smoothness over minutes. Those need a human at the machine.

---

## Remaining risks

1. **The Turbopack dev-cache hang can recur.** Root cause is upstream, and the cleanup is a
   workaround. If dev ever hangs again, clear `.next` — one command, below. **Mitigation: demo
   from the production server, which never exhibited this.**
2. **8 GB machine already 2.5 GB into swap.** Five stray Next servers are running (ports 3100,
   3200, 3300 and two orphans), one of them the frozen `OptiTrack-3D-REFERENCE`. I did not kill
   the reference server. Closing unneeded ones before the demo frees memory.
3. **Rehearsal element sets must be generated on the day.** The UI does not send
   `analysis_time_utc`, so it defaults to the wall clock; fixture TLEs with a January epoch
   would read as months stale. Verified working when generated fresh (TLE age 0.250 days →
   `VERIFIED_SAFE`). Command below. *This was not called out in the earlier audit's demo path
   and is corrected here.*
4. Interactive mouse control and long-run animation smoothness — **NOT YET VERIFIED** (item 13
   above).
5. A live CelesTrak group may legitimately contain no conjunction. Expected and handled
   honestly; unchanged from the release audit.

---

## Exact commands to launch the final demo

```bash
# 1. Backend
cd ~/Projects/orbital-safety-foundation/backend
.venv/bin/uvicorn orbital_safety.api.app:app --host 0.0.0.0 --port 8000

# 2. Frontend — PRODUCTION is the recommended demo path
cd ~/Downloads/OptiTrack-HACKATHON-FINAL
npm run build && npx next start -p 3300
#    open http://localhost:3300/mission-control

# 3. Generate rehearsal element sets anchored to TODAY (needed for the offline demo path)
cd ~/Projects/orbital-safety-foundation/backend
.venv/bin/python -c "
import sys, datetime as dt; sys.path.insert(0,'.')
from orbital_safety.pipeline.library import close_approach
s = close_approach(name='rehearsal', maneuverable=True,
                   t0=dt.datetime.now(dt.timezone.utc).replace(microsecond=0))
print('\n'.join(f'{o.name}\n{o.tle_line_1}\n{o.tle_line_2}' for o in s.objects))"
#    paste the output into ELEMENT SETS — OFFLINE FALLBACK, tracked object id 90001

# 4. Warm the live cache so Act 1 has no ~15 s download wait
curl -s "https://celestrak.org/NORAD/elements/gp.php?GROUP=stations&FORMAT=tle" | head -3
```

**If the dev server ever hangs again** (listening, zero bytes, high CPU):

```bash
cd ~/Downloads/OptiTrack-HACKATHON-FINAL
pkill -f "next dev"          # stop the wedged process
rm -rf .next                 # generated only — safe, regenerated on next start
npm run dev                  # or: npm run build && npx next start -p 3300
```

Never delete `package.json`, `package-lock.json`, `src/`, the backend, or any reference repo.

---

## Final verdict

**The runtime problem is understood and resolved. The release is sound.**

The hang was never in the application. It was a corrupted 637 MB Turbopack dev cache, proven by
a controlled experiment in which clearing `.next` was the only variable changed. Production and
dev both serve every route. The safety gate, the scientific pipeline and the backend contract
were not touched.

| Item | Status |
|---|---|
| Dev server hang | **FIXED** (via cache clear — **WORKAROUND** for an upstream defect) |
| Workspace-root warning | **Not a defect** — proven irrelevant, deliberately left alone |
| Overlapping encounter labels | **FIXED** in code (`1624b74`), visually confirmed |
| Production HTTP | **FIXED / PASS** |
| Dev HTTP | **FIXED / PASS** |
| Browser end-to-end flow | **VERIFIED** — run twice, zero errors |
| Interactive mouse control, long-run smoothness | **NOT YET VERIFIED** |
| Backend | **UNTOUCHED**, 167/167 |
| Reference repositories | **UNTOUCHED** |

One correction to the earlier release audit: its §8.2 claim that the label overlap was fixed was
wrong — it had been verified by reading code, not by viewing the page. It is fixed now, and
confirmed by screenshot.

---

*Verified 2026-09-12. Commit `1624b74`, working tree clean.*
