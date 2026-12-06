<div align="center">

<img src="docs/img/banner.svg" alt="Orbital Safety - conjunction screening with a gated safety verdict" width="100%">

[![Live demo](https://img.shields.io/badge/▶_Live_demo-optitrack--one--hack.vercel.app-0b7285?style=for-the-badge)](https://optitrack-one-hack.vercel.app)
![Next.js](https://img.shields.io/badge/Next.js-16-000?style=flat-square&logo=nextdotjs)
![React](https://img.shields.io/badge/React-19-20232A?style=flat-square&logo=react&logoColor=61DAFB)
![Three.js](https://img.shields.io/badge/Three.js-3D_scene-000?style=flat-square&logo=threedotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?style=flat-square&logo=typescript&logoColor=white)

**A mission-control frontend for space-debris conjunction screening, where "verified safe" is a gated decision, never a decoration.**

</div>

<div align="center">

<img src="docs/img/mission-control.gif" alt="The live Mission Control 3D Earth (real capture, sped up)" width="520">

<sub>Real capture of the live Mission Control 3D scene, sped up. The hosted demo shows <b>ENGINE OFFLINE</b> until a screening backend is attached, and it says so instead of inventing numbers.</sub>

</div>

---

## Why this is different

Most debris demos make something dramatic happen. This one is built to **say clearly when nothing is wrong**.

| Rule | What it means on screen |
|---|---|
| **One gate for "VERIFIED SAFE"** | The label appears only when the backend's `decision.safe_label_allowed` is true, and for no other reason. |
| **No invented events** | The live public-data run returns `NO_EVENT_FOUND` and the dashboard shows exactly that. |
| **Data is labelled** | Synthetic data is marked synthetic. Cached data is never shown as live. |
| **Units in the name** | Positions are km, velocities km/s, delta-v m/s; each field carries its unit. |

## What is inside

```mermaid
flowchart LR
  D[("🛰️ Orbit data<br/>live public group<br/>or synthetic scenario")] --> B["⚙️ Screening backend<br/>(FastAPI, separate repo)"]
  B --> V{{"🔒 Decision<br/>safe_label_allowed?"}}
  V -- "true" --> S["✅ VERIFIED SAFE"]
  V -- "false" --> M["⚠️ Maneuver recommended<br/>or no event found"]
  B --> F["🖥️ This frontend"]
  F --> P1["Dashboard"]
  F --> P2["Mission Control<br/>3D encounter scene"]
  F --> P3["Methodology"]
  classDef d fill:#e8f1ff,stroke:#2f6fed,stroke-width:2px,color:#0b2a66
  classDef g fill:#fff4e5,stroke:#e08a00,stroke-width:2px,color:#5c3500
  classDef ok fill:#eefbf3,stroke:#1f9d55,stroke-width:2px,color:#0a3d1f
  classDef ui fill:#f3ecff,stroke:#7c4dff,stroke-width:2px,color:#2c1a66
  class D d
  class B,V g
  class S,M ok
  class F,P1,P2,P3 ui
```

- **Dashboard** – health of the screening engine and the current run.
- **Mission Control** – a 3D scene of the encounter and any avoidance burn (react-three-fiber).
- **Methodology** – how screening, miss distance and the safety gate work.

## Run it

```bash
npm install
npm run dev                      # http://localhost:3000
```

The frontend needs the screening backend. Point it at one with:

```bash
NEXT_PUBLIC_API_URL=http://localhost:8000 npm run dev
```

Without a reachable backend the dashboard says so instead of showing fake numbers. Details of what was run and verified are in [`RUNTIME_VERIFICATION.md`](RUNTIME_VERIFICATION.md) and [`FINAL_RELEASE_AUDIT.md`](FINAL_RELEASE_AUDIT.md).

## Honest limits

- On a live public-data group there may be **no conjunction to show**. That is reality, not a bug.
- The 3D view was verified by typecheck, lint and a clean production build; a visual browser check is listed as residual risk in the audit.
- The `legacy/` folder is an earlier UI kept for reference; it is not built or shipped.

<div align="center"><sub>Built for the AI-2 space-debris problem statement.</sub></div>
