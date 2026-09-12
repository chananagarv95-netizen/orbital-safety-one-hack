"use client";

/**
 * Rolling history of real simulation output, for the charts.
 *
 * Performance note: this hooks the simulation's per-frame painter channel
 * (`register`, from `useTrackingSim`) rather than its ~10 Hz React snapshot,
 * so charts get every frame. Samples land in ring buffers held in refs and
 * NEVER in React state — pushing 60 samples/sec through setState would
 * re-render the whole Mission Control tree 60 times a second. Charts read the
 * buffers directly and draw to canvas on their own rAF.
 *
 * Read-only consumer: it observes frames, it does not drive the engine.
 */

import { useEffect, useMemo, useRef } from "react";
import type { Painter } from "@/hooks/useTrackingSim";
import type { FSOCFrame, TrackState } from "@/sim/types";
import { IFOV_DEG, SENSOR } from "@/sim/config";
import { trackingHealthScore } from "@/lib/telemetry/supervisor";


export interface TelemetrySample {
  t: number;
  totalErr_mdeg: number;
  azErr_mdeg: number | null;
  elErr_mdeg: number | null;
  gimbalAz_mdeg: number;
  gimbalEl_mdeg: number;
  gimbalAzRate_mdeg: number;
  gimbalElRate_mdeg: number;
  cmdAzRate_mdeg: number;
  cmdElRate_mdeg: number;
  detU: number | null;
  detV: number | null;
  truthU: number | null;
  truthV: number | null;
  /**
   * The estimator has no pixel coordinate of its own — it carries an angular
   * cross-boresight offset. Projecting it through the same pinhole scale the
   * camera view uses puts it on the same axes as the two centroids, which is
   * the only way the three can be compared on one chart.
   */
  estU: number | null;
  estV: number | null;
  snrDb: number | null;
  sigma_mdeg: number | null;
  nis: number | null;
  quality: number;
  /** Derived tracking health — see `trackingHealthScore`. */
  health: number;
  state: TrackState;
  coasting: boolean;
  occluded: boolean;
  glint: boolean;
  saturated: boolean;
  detected: boolean;
  vibration: number;
  turbulence: number;
  scintillation: number;
  gust: number;
}

/** A state change or disturbance onset, derived from real frames. */
export interface TimelineEvent {
  t: number;
  kind: "state" | "condition";
  label: string;
  detail?: string;
}

export interface TelemetryStore {
  samples: TelemetrySample[];
  events: TimelineEvent[];
  /** Bumped whenever new samples land, so consumers can cheaply detect change. */
  revision: number;
}

const CAPACITY = 1800; // ~30 s at 60 Hz
const MAX_EVENTS = 120;

export function useTelemetryHistory(
  register: (p: Painter) => () => void,
  enabled = true,
) {
  const store = useRef<TelemetryStore>({ samples: [], events: [], revision: 0 });
  const prevState = useRef<TrackState | null>(null);
  const prevConditions = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!enabled) return;

    const paint: Painter = (frame: FSOCFrame) => {
      const s = store.current;

      s.samples.push({
        t: frame.t,
        totalErr_mdeg: frame.track.totalErr_mdeg,
        azErr_mdeg: frame.estimate.valid ? frame.estimate.azErr_mdeg : null,
        elErr_mdeg: frame.estimate.valid ? frame.estimate.elErr_mdeg : null,
        gimbalAz_mdeg: frame.camera.az_mdeg,
        gimbalEl_mdeg: frame.camera.el_mdeg,
        gimbalAzRate_mdeg: frame.camera.azRate_mdeg,
        gimbalElRate_mdeg: frame.camera.elRate_mdeg,
        cmdAzRate_mdeg: frame.control.azCmdRate_mdeg,
        cmdElRate_mdeg: frame.control.elCmdRate_mdeg,
        detU: frame.detection?.u ?? null,
        detV: frame.detection?.v ?? null,
        truthU: frame.truth.visible ? frame.truth.u : null,
        truthV: frame.truth.visible ? frame.truth.v : null,
        estU: frame.estimate.valid
          ? SENSOR.width / 2 + frame.estimate.azErr_mdeg / 1000 / IFOV_DEG
          : null,
        estV: frame.estimate.valid
          ? SENSOR.height / 2 - frame.estimate.elErr_mdeg / 1000 / IFOV_DEG
          : null,
        snrDb: frame.detection?.snrDb ?? null,
        sigma_mdeg: frame.estimate.valid ? frame.estimate.sigma_mdeg : null,
        nis: frame.estimate.valid ? frame.estimate.nis : null,
        quality: frame.track.quality,
        health: trackingHealthScore(frame),
        state: frame.track.state,
        coasting: frame.estimate.coasting,
        occluded: frame.disturbance.occluded,
        glint: frame.disturbance.glint,
        saturated: frame.control.azSat || frame.control.elSat,
        detected: frame.detection !== null,
        vibration: frame.disturbance.vibration,
        turbulence: frame.disturbance.turbulence,
        scintillation: frame.disturbance.scintillation,
        gust: Math.hypot(frame.disturbance.gustAz_mdeg, frame.disturbance.gustEl_mdeg),
      });
      if (s.samples.length > CAPACITY) s.samples.splice(0, s.samples.length - CAPACITY);

      // --- events, derived from genuine transitions ---------------------
      if (prevState.current !== frame.track.state) {
        if (prevState.current !== null) {
          s.events.push({
            t: frame.t,
            kind: "state",
            label: frame.track.state,
            detail: `from ${prevState.current}`,
          });
        }
        prevState.current = frame.track.state;
      }

      const now = new Set<string>();
      const d = frame.disturbance;
      if (d.occluded) now.add("TARGET OCCLUDED");
      if (d.glint) now.add("GLINT");
      if (frame.estimate.coasting) now.add("COASTING");
      if (Math.hypot(d.gustAz_mdeg, d.gustEl_mdeg) > 1) now.add("GUST");
      if (d.vibration > 0.001) now.add("VIBRATION");
      if (d.turbulence > 0.001) now.add("TURBULENCE");

      for (const c of now) {
        if (!prevConditions.current.has(c)) {
          s.events.push({ t: frame.t, kind: "condition", label: c });
        }
      }
      prevConditions.current = now;

      if (s.events.length > MAX_EVENTS) {
        s.events.splice(0, s.events.length - MAX_EVENTS);
      }

      s.revision++;
    };

    return register(paint);
  }, [register, enabled]);

  const clear = useMemo(
    () => () => {
      store.current.samples = [];
      store.current.events = [];
      store.current.revision++;
      prevState.current = null;
      prevConditions.current = new Set();
    },
    [],
  );

  return { store, clear };
}
