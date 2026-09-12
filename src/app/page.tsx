"use client";

/**
 * Mission — the spatial view.
 *
 * The 3-D viewport is the page. Everything laid over it is edge-docked, thin,
 * and reads from the running simulation; nothing here is decorative telemetry.
 * The object catalogue is explicit about which scene objects the simulation
 * actually models (`objectCatalog.ts`), so the SELECTED OBJECT panel never
 * shows the beacon's numbers under an asteroid's name.
 *
 * Every control on this page performs a real action — camera presets, zoom,
 * overlay visibility, loop transport, scene playback rate — and the ones that
 * only change what is on screen say so.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Boxes,
  Clock3,
  Crosshair,
  Home,
  Layers3,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Settings,
  SkipForward,
  Target,
  X,
} from "lucide-react";
import CodexSceneMount, {
  type CameraPreset,
  type CodexSceneHandle,
  type HoverInfo,
} from "@/components/three/CodexSceneMount";
import { useTrackingSim } from "@/hooks/useTrackingSim";
import { useTelemetryHistory } from "@/lib/telemetry/useTelemetryHistory";
import LiveSparkline from "@/components/mission-view/LiveSparkline";
import MissionTimelineBar from "@/components/mission-view/MissionTimelineBar";
import {
  MISSION_OBJECTS,
  objectById,
} from "@/components/mission-view/objectCatalog";
import OptiTrackLogo from "@/components/brand/OptiTrackLogo";
import { ControlButton, IconButton } from "@/components/ui/controls";
import { STATE_TONE } from "@/lib/telemetry/selectors";

const SCENE_RATES = [0, 0.5, 1, 2];

function fmt(value: number | null | undefined, digits = 1) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  return value.toFixed(digits);
}

export default function MissionPage() {
  const sceneRef = useRef<CodexSceneHandle>(null);
  const [selected, setSelected] = useState<CameraPreset>("orbit");
  const [hovered, setHovered] = useState<HoverInfo | null>(null);
  const [sceneRate, setSceneRate] = useState(1);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [panels, setPanels] = useState({
    objects: true,
    layers: true,
    time: true,
  });

  const { snapshot, register, controls } = useTrackingSim();
  const { store } = useTelemetryHistory(register);
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    controls.start();
  }, [controls]);

  const frame = snapshot.frame;
  const stateTone = STATE_TONE[frame?.track.state ?? "IDLE"];

  const focusTarget = useCallback((id: CameraPreset) => {
    setSelected(id);
    sceneRef.current?.setPerspective(id);
  }, []);

  // The scene raycasts and selects on its own; this mirrors that back into
  // React so a click in the viewport moves the SELECTED OBJECT panel too.
  const handleSceneSelect = useCallback((id: CameraPreset) => setSelected(id), []);

  const setRate = useCallback((rate: number) => {
    setSceneRate(rate);
    sceneRef.current?.setSimRate(rate);
  }, []);

  const info = objectById(selected);

  /**
   * Object-specific readouts. Only the platform and the beacon are modelled by
   * the simulation, so only they get numbers.
   */
  const objectReadouts = useMemo<[string, string][]>(() => {
    if (!frame) return [["STATUS", "waiting for first frame"]];
    if (info.role === "platform") {
      return [
        ["BORESIGHT AZ", `${fmt(frame.camera.az_mdeg / 1000, 3)}°`],
        ["BORESIGHT EL", `${fmt(frame.camera.el_mdeg / 1000, 3)}°`],
        ["AZ RATE", `${fmt(frame.camera.azRate_mdeg / 1000, 2)} °/s`],
        ["EL RATE", `${fmt(frame.camera.elRate_mdeg / 1000, 2)} °/s`],
        ["RATE LIMIT", frame.control.azSat || frame.control.elSat ? "SATURATED" : "within limits"],
      ];
    }
    if (info.role === "target") {
      return [
        ["RANGE", `${fmt(frame.truth.rangeKm, 2)} km`],
        ["BEARING AZ", `${fmt(frame.truth.az_mdeg / 1000, 2)}°`],
        ["BEARING EL", `${fmt(frame.truth.el_mdeg / 1000, 2)}°`],
        ["IN CAMERA FRAME", frame.truth.visible ? "YES" : "NO"],
        [
          "DETECTION",
          frame.detection ? `${fmt(frame.detection.snrDb, 1)} dB` : "none this frame",
        ],
      ];
    }
    return [["SIMULATION", "not modelled"]];
  }, [frame, info.role]);

  const missionReadouts: [string, string][] = [
    ["SIM CLOCK", frame ? `${fmt(frame.t, 2)} s` : "—"],
    ["TRACK", frame?.track.state ?? "INITIALIZING"],
    [
      "QUALITY",
      frame ? `${Math.min(100, Math.max(0, Math.round(frame.track.quality)))}%` : "—",
    ],
    ["BORESIGHT ERR", frame ? `${fmt(frame.track.totalErr_mdeg, 1)} mdeg` : "—"],
  ];

  return (
    <div className="relative -mt-16 bg-black text-white">
      <section className="relative h-screen min-h-[720px] overflow-hidden">
        <div className="absolute inset-0">
          <CodexSceneMount
            ref={sceneRef}
            onSelect={handleSceneSelect}
            onHover={setHovered}
          />
        </div>

        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_68%_22%,rgba(255,119,0,0.08),transparent_24%),linear-gradient(90deg,rgba(0,0,0,0.28),transparent_34%,rgba(0,0,0,0.12))]" />

        {/* ------------------------------------------------------- header */}
        <header className="absolute left-3 right-3 top-2 z-30 flex h-14 items-center justify-between rounded-md border border-white/10 bg-black/55 px-5 backdrop-blur-md">
          <button
            onClick={() => focusTarget("orbit")}
            title="Reset the view to the mission frame"
            className="flex items-center gap-3 rounded text-left transition-opacity duration-150 hover:opacity-80 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-300/70"
          >
            <OptiTrackLogo height={34} priority />
            <span className="font-orbitron text-[18px] font-semibold text-white">
              OPTI<span className="text-cyan-300">TRACK</span>
            </span>
            <span className="hidden border-l border-white/10 pl-3 font-mono text-[11px] text-slate-500 md:inline">
              SIH26169
            </span>
          </button>

          <nav className="hidden items-center gap-1 font-mono text-[11px] text-slate-300 lg:flex">
            <span
              aria-current="page"
              className="rounded bg-cyan-400/12 px-5 py-2 text-cyan-200"
            >
              MISSION
            </span>
            <Link
              href="/dashboard"
              className="rounded px-5 py-2 transition-colors duration-150 hover:bg-white/5 hover:text-cyan-200"
            >
              MISSION CONTROL
            </Link>
            <Link
              href="/research"
              className="rounded px-5 py-2 transition-colors duration-150 hover:bg-white/5 hover:text-cyan-200"
            >
              METHODOLOGY
            </Link>
            <div className="relative ml-3">
              <IconButton
                label="View settings"
                selected={settingsOpen}
                onClick={() => setSettingsOpen((v) => !v)}
                className="h-9 w-9 border border-white/10"
              >
                <Settings className="h-4 w-4" />
              </IconButton>
              {settingsOpen && (
                <div className="absolute right-0 top-11 z-40 w-[248px] rounded-md border border-white/12 bg-black/95 p-3 shadow-[0_18px_40px_rgba(0,0,0,0.6)] backdrop-blur-md">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-mono text-[10px] tracking-[0.14em] text-slate-400">
                      VIEW SETTINGS
                    </span>
                    <IconButton
                      label="Close settings"
                      onClick={() => setSettingsOpen(false)}
                      className="h-6 w-6"
                    >
                      <X className="h-3 w-3" />
                    </IconButton>
                  </div>
                  <div className="mb-1 font-mono text-[9px] text-slate-500">
                    SCENE PLAYBACK RATE
                  </div>
                  <div className="mb-1 flex gap-1">
                    {SCENE_RATES.map((r) => (
                      <ControlButton
                        key={r}
                        size="sm"
                        selected={sceneRate === r}
                        onClick={() => setRate(r)}
                        className="flex-1"
                      >
                        {r === 0 ? "HOLD" : `${r}×`}
                      </ControlButton>
                    ))}
                  </div>
                  <p className="mb-3 text-[10px] leading-relaxed text-slate-500">
                    Affects the orbital animation only. The tracking loop runs
                    on its own fixed 16.67 ms step.
                  </p>
                  <div className="space-y-1.5 border-t border-white/8 pt-2.5">
                    {(
                      [
                        ["objects", "Object selector"],
                        ["layers", "Status overlays"],
                        ["time", "Timeline bar"],
                      ] as const
                    ).map(([key, label]) => (
                      <label
                        key={key}
                        className="flex cursor-pointer items-center justify-between font-mono text-[10px] text-slate-300"
                      >
                        {label}
                        <input
                          type="checkbox"
                          checked={panels[key]}
                          onChange={(e) =>
                            setPanels((p) => ({ ...p, [key]: e.target.checked }))
                          }
                          className="accent-cyan-300"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </nav>
        </header>

        {/* ---------------------------------------------- status overlays */}
        {panels.layers && (
          <aside
            className="absolute left-3 top-[92px] z-20 hidden w-[232px] space-y-3 overflow-y-auto pb-2 md:block"
            /* Bounded so the lower panel scrolls instead of disappearing
               behind the transport bar on short viewports. */
            style={{ maxHeight: "calc(100vh - 210px)" }}
          >
            <section className="rounded-md border border-white/10 bg-black/50 p-3.5 backdrop-blur-md">
              <div className="mb-3 font-mono text-[11px] text-slate-400">
                MISSION STATUS
              </div>
              <div
                className="mb-3.5 flex items-center gap-2 font-mono text-[11px]"
                style={{ color: stateTone.color }}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ background: stateTone.color }}
                />
                {snapshot.running ? stateTone.label : "HOLD"}
              </div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-2.5">
                {missionReadouts.map(([label, value]) => (
                  <div key={label} className="min-w-0">
                    <div className="truncate font-mono text-[9.5px] text-slate-500">
                      {label}
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[12px] text-slate-100">
                      {value}
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-3.5 border-t border-cyan-400/10 pt-2.5">
                <LiveSparkline
                  store={store}
                  height={28}
                  label="BORESIGHT ERROR · mdeg"
                  value={(s) =>
                    Number.isFinite(s.totalErr_mdeg) ? s.totalErr_mdeg : null
                  }
                />
              </div>
            </section>

            <section className="rounded-md border border-white/10 bg-black/50 p-3.5 backdrop-blur-md">
              <div className="mb-3 flex items-center justify-between">
                <span className="font-mono text-[11px] text-slate-400">
                  SELECTED OBJECT
                </span>
                <span
                  className={`font-mono text-[9px] tracking-[0.12em] ${
                    info.role === "context" ? "text-slate-600" : "text-cyan-300/70"
                  }`}
                >
                  {info.role === "context" ? "CONTEXT" : "MODELLED"}
                </span>
              </div>
              <div className="font-orbitron text-[15px] font-semibold text-cyan-200">
                {info.label}
              </div>
              <div className="mt-1 font-mono text-[10px] text-slate-500">
                {info.sublabel}
              </div>
              <p className="mb-3 mt-2 text-[10px] leading-relaxed text-slate-500">
                {info.description}
              </p>
              <div className="grid grid-cols-2 gap-x-3 gap-y-2.5">
                {objectReadouts.map(([label, value]) => (
                  <div key={label} className="min-w-0">
                    <div className="truncate font-mono text-[9.5px] text-slate-500">
                      {label}
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[12px] text-slate-100">
                      {value}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </aside>
        )}

        {/* --------------------------------------------------- tool rail */}
        <aside className="absolute right-4 top-1/2 z-20 hidden -translate-y-1/2 rounded-md border border-white/10 bg-black/48 p-2 backdrop-blur-md lg:block">
          <div className="flex flex-col gap-1">
            <IconButton
              label="Home view — return the camera to the mission frame"
              onClick={() => focusTarget("orbit")}
              selected={selected === "orbit"}
              className="h-12 w-12"
            >
              <Home className="h-4 w-4" />
            </IconButton>
            <IconButton
              label={`Focus the camera on ${info.label}`}
              onClick={() => sceneRef.current?.setPerspective(selected)}
              className="h-12 w-12"
            >
              <Crosshair className="h-4 w-4" />
            </IconButton>
            <IconButton
              label="Zoom in"
              onClick={() => sceneRef.current?.zoomBy(-140)}
              className="h-12 w-12"
            >
              <Plus className="h-4 w-4" />
            </IconButton>
            <IconButton
              label="Zoom out"
              onClick={() => sceneRef.current?.zoomBy(140)}
              className="h-12 w-12"
            >
              <Minus className="h-4 w-4" />
            </IconButton>
            <div className="my-1 h-px bg-white/10" />
            <IconButton
              label="Show or hide the object selector"
              selected={panels.objects}
              onClick={() => setPanels((p) => ({ ...p, objects: !p.objects }))}
              className="h-12 w-12"
            >
              <Boxes className="h-4 w-4" />
            </IconButton>
            <IconButton
              label="Show or hide the status overlays"
              selected={panels.layers}
              onClick={() => setPanels((p) => ({ ...p, layers: !p.layers }))}
              className="h-12 w-12"
            >
              <Layers3 className="h-4 w-4" />
            </IconButton>
            <IconButton
              label="Show or hide the timeline"
              selected={panels.time}
              onClick={() => setPanels((p) => ({ ...p, time: !p.time }))}
              className="h-12 w-12"
            >
              <Clock3 className="h-4 w-4" />
            </IconButton>
          </div>
        </aside>

        {/* ------------------------------------------- hovered annotation */}
        {hovered && hovered.mode !== selected && (
          <div className="pointer-events-none absolute left-1/2 top-[76px] z-20 -translate-x-1/2 rounded border border-cyan-300/25 bg-black/70 px-3 py-1.5 font-mono text-[10px] text-cyan-100 backdrop-blur-sm">
            {hovered.label}
            <span className="ml-2 text-slate-500">{hovered.sublabel}</span>
            <span className="ml-2 text-slate-600">click to focus</span>
          </div>
        )}

        {/* ------------------------------------------- object selector bar */}
        {panels.objects && (
          <div className="absolute bottom-[110px] left-1/2 z-20 hidden -translate-x-1/2 overflow-hidden rounded-md border border-white/10 bg-black/55 backdrop-blur-md md:block">
            <div className="flex items-stretch">
              {MISSION_OBJECTS.map(({ id, label, role }, index) => (
                <button
                  key={id}
                  onClick={() => focusTarget(id)}
                  aria-pressed={selected === id}
                  title={objectById(id).description}
                  className={`flex h-[60px] min-w-[150px] items-center gap-3 px-4 font-mono text-[11px] transition-colors duration-150 ${
                    index > 0 ? "border-l border-white/10" : ""
                  } ${
                    selected === id
                      ? "bg-cyan-400/12 text-cyan-200"
                      : "text-slate-200 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                      role === "context" ? "bg-slate-600" : "bg-cyan-300/80"
                    }`}
                  />
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* -------------------------------------------------- transport bar */}
        {panels.time && (
          <footer className="absolute bottom-3 left-3 right-3 z-20 hidden h-[86px] items-center gap-5 rounded-md border border-white/10 bg-black/55 px-5 backdrop-blur-md md:flex">
            <div className="flex shrink-0 items-center gap-2">
              <IconButton
                label={snapshot.running ? "Pause the tracking loop" : "Run the tracking loop"}
                onClick={snapshot.running ? controls.pause : controls.start}
                className="h-11 w-11 bg-cyan-400/16 text-cyan-100 hover:bg-cyan-400/24"
              >
                {snapshot.running ? (
                  <Pause className="h-5 w-5" />
                ) : (
                  <Play className="h-5 w-5" />
                )}
              </IconButton>
              <IconButton
                label="Advance a single 16.67 ms physics step"
                onClick={controls.stepOnce}
                disabled={snapshot.running}
                className="h-11 w-11 border border-white/10"
              >
                <SkipForward className="h-4 w-4" />
              </IconButton>
              <IconButton
                label="Reset the tracking loop"
                onClick={controls.reset}
                className="h-11 w-11 border border-white/10"
              >
                <RotateCcw className="h-4 w-4" />
              </IconButton>
            </div>

            <MissionTimelineBar
              store={store}
              running={snapshot.running}
              scriptRunning={snapshot.scriptRunning}
              scriptLabel={snapshot.scriptLabel}
            />
          </footer>
        )}

        <div className="pointer-events-none absolute bottom-24 right-5 z-20 font-mono text-[10px] text-slate-500 md:hidden">
          DRAG TO ORBIT · PINCH TO ZOOM
        </div>
      </section>

      {/* ------------------------------------------------ branding reveal */}
      <section className="relative border-t border-white/8 bg-[#030509] px-5 py-24">
        <div className="mx-auto grid max-w-6xl gap-12 lg:grid-cols-[0.95fr_1.05fr] lg:items-end">
          <div>
            <OptiTrackLogo height={132} className="mb-6" />
            <p className="font-mono text-[11px] text-cyan-200/70">SIH 26169</p>
            <h1 className="mt-3 font-orbitron text-[clamp(3rem,9vw,7rem)] font-semibold leading-none">
              OPTI<span className="text-cyan-300">TRACK</span>
            </h1>
            <p className="mt-4 font-mono text-sm text-slate-300">
              OPTICAL TRACKING IN SPACE
            </p>
          </div>
          <div className="max-w-xl text-sm leading-7 text-slate-400">
            <p>
              A browser-native closed-loop FSOC tracking demonstrator: synthetic
              camera pixels, detector output, Kalman estimation, PID control,
              disturbance injection and validation metrics stay connected to the
              same running simulation.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-2 rounded border border-cyan-300/25 bg-cyan-300/10 px-4 py-2.5 text-sm font-medium text-cyan-100 transition-colors duration-150 hover:bg-cyan-300/16 active:translate-y-px"
              >
                <Crosshair className="h-4 w-4" />
                Enter Mission Control
              </Link>
              <Link
                href="/research"
                className="inline-flex items-center gap-2 rounded border border-white/10 px-4 py-2.5 text-sm font-medium text-slate-200 transition-colors duration-150 hover:bg-white/5 active:translate-y-px"
              >
                <Target className="h-4 w-4" />
                Read Methodology
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* --------------------------------------------------- demo sequence */}
      <section className="relative border-t border-white/8 bg-black px-5 py-20">
        <div className="mx-auto max-w-6xl">
          <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="font-mono text-[11px] text-slate-500">
                ENGINEERING DEMO SEQUENCE
              </p>
              <h2 className="mt-2 font-orbitron text-2xl font-semibold text-slate-100">
                From spatial mission view to recovery proof.
              </h2>
            </div>
            <Link
              href="/dashboard?demo=1"
              className="inline-flex items-center gap-2 rounded border border-cyan-300/25 bg-cyan-300/10 px-4 py-2.5 text-sm font-medium text-cyan-100 transition-colors duration-150 hover:bg-cyan-300/16 active:translate-y-px"
            >
              <Play className="h-4 w-4" />
              Run the scripted demo in Mission Control
            </Link>
          </div>
          <div className="grid gap-3 md:grid-cols-4">
            {[
              [
                "01",
                "Explore Objects",
                "Hover and click Earth, LLCD, Artemis and DSN targets in the spatial scene.",
              ],
              [
                "02",
                "Acquire Beacon",
                "Mission Control shows the actual synthetic camera and detector centroid.",
              ],
              [
                "03",
                "Inject Failure",
                "Use vibration, turbulence, gust, occlusion and glint controls against the real loop.",
              ],
              [
                "04",
                "Validate Recovery",
                "Supervisor, health drivers, error drivers and validation trials report measured outcomes.",
              ],
            ].map(([index, title, copy]) => (
              <div
                key={index}
                className="rounded-md border border-white/8 bg-white/[0.025] p-4 transition-colors duration-150 hover:border-white/16"
              >
                <div className="font-mono text-[11px] text-cyan-200/70">{index}</div>
                <h3 className="mt-4 font-orbitron text-sm font-semibold text-slate-100">
                  {title}
                </h3>
                <p className="mt-3 text-xs leading-6 text-slate-500">{copy}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
