<div align="center">

<img src="docs/img/hero.svg" alt="Orbital Safety: a satellite and a debris object pass close, the system recommends a maneuver, and VERIFIED SAFE appears only when a gate allows it" width="100%">

[![Live demo](https://img.shields.io/badge/▶_Live_demo-optitrack--one--hack.vercel.app-0b7285?style=for-the-badge)](https://optitrack-one-hack.vercel.app)
![Next.js](https://img.shields.io/badge/Next.js-16-000?style=flat-square&logo=nextdotjs)
![React](https://img.shields.io/badge/React-19-20232A?style=flat-square&logo=react&logoColor=61DAFB)
![Three.js](https://img.shields.io/badge/Three.js-3D_scene-000?style=flat-square&logo=threedotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?style=flat-square&logo=typescript&logoColor=white)

**A mission-control frontend for space-debris conjunction screening, where "verified safe" is a gated decision, never a decoration.**

</div>

<div align="center"><sub>The hosted demo shows <b>ENGINE OFFLINE</b> until a screening backend is attached, and it says so instead of inventing numbers.</sub></div>

---

## At a glance

| | |
|---|---|
| **What it is** | A mission-control web frontend (Next.js, React, Three.js) for screening satellites against space debris for close approaches ("conjunctions"). |
| **Status** | Frontend verified by typecheck, lint and a clean production build; hosted demo is live. A visual browser check of the 3D view is listed as residual risk in the audit. |
| **What you need** | Node.js and npm to run it. The screening backend is a separate repo; without one the dashboard shows **ENGINE OFFLINE**. |
| **Jargon** | *Conjunction*: two objects passing close together in orbit. *Maneuver / delta-v*: a small thruster burn and its size in m/s. |

> [!IMPORTANT]
> **VERIFIED SAFE is a gated decision, not a decoration.** It appears only when the backend's `decision.safe_label_allowed` is true.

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

| Page | What it shows |
|---|---|
| **Dashboard** | Health of the screening engine and the current run. |
| **Mission Control** | A 3D scene of the encounter and any avoidance burn (react-three-fiber). |
| **Methodology** | How screening, miss distance and the safety gate work. |

## Run it

<details open>
<summary><b>Step 1 · Install and start the frontend</b></summary>

This installs the dependencies and starts the development server.

```bash
npm install
npm run dev                      # http://localhost:3000
```

**Check it worked:** http://localhost:3000 opens and shows the dashboard (with ENGINE OFFLINE if no backend is attached yet).

</details>

<details open>
<summary><b>Step 2 · Point it at a screening backend</b></summary>

The frontend needs the screening backend. This starts it pointed at one running on port 8000.

```bash
NEXT_PUBLIC_API_URL=http://localhost:8000 npm run dev
```

**Check it worked:** the dashboard's engine status changes from ENGINE OFFLINE to the backend's health.

</details>

> [!NOTE]
> Without a reachable backend the dashboard says so instead of showing fake numbers. Details of what was run and verified are in [`RUNTIME_VERIFICATION.md`](RUNTIME_VERIFICATION.md) and [`FINAL_RELEASE_AUDIT.md`](FINAL_RELEASE_AUDIT.md).

## Honest limits

> [!NOTE]
> On a live public-data group there may be **no conjunction to show**. That is reality, not a bug.

> [!WARNING]
> The 3D view was verified by typecheck, lint and a clean production build; a visual browser check is listed as residual risk in the audit. It is **not** visually verified here.

> [!NOTE]
> The `legacy/` folder is an earlier UI kept for reference; it is not built or shipped.

<div align="center"><sub>Built for the AI-2 space-debris problem statement.</sub></div>
