"use client";

/**
 * Drives the tracking engine from a single requestAnimationFrame loop.
 *
 * Two rules make this perform:
 *
 *  1. The canvases are painted IMPERATIVELY every frame. Painters register
 *     themselves with the hook and are invoked directly with the current
 *     FSOCFrame; React is not involved in the 60 Hz path at all. Driving a
 *     canvas through setState at 60 Hz will stall the page.
 *
 *  2. React state is updated on a ~10 Hz throttle, which is fast enough for
 *     numeric readouts and badges and slow enough to keep reconciliation off
 *     the critical path.
 *
 * Physics runs on a fixed step with an accumulator, so simulation behaviour is
 * independent of display refresh rate; at most `maxStepsPerFrame` steps are
 * taken per frame so a background tab cannot cause a catch-up spiral.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TrackingEngine } from '@/sim/engine';
import { SIM } from '@/sim/config';
import { DisturbanceSettings, FSOCFrame, TrajectoryId } from '@/sim/types';

export type Painter = (frame: FSOCFrame, engine: TrackingEngine) => void;

export interface SimSnapshot {
  frame: FSOCFrame | null;
  running: boolean;
  trajectory: TrajectoryId;
  settings: DisturbanceSettings;
  feedForward: boolean;
  scriptRunning: boolean;
  scriptLabel: string;
  fps: number;
}

const STATE_INTERVAL_MS = 100;

export function useTrackingSim() {
  const engineRef = useRef<TrackingEngine | null>(null);
  if (engineRef.current === null) engineRef.current = new TrackingEngine();
  const engine = engineRef.current;

  const paintersRef = useRef<Set<Painter>>(new Set());
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number>(0);
  const accRef = useRef<number>(0);
  const lastStateRef = useRef<number>(0);
  const fpsRef = useRef<number>(60);

  const [snapshot, setSnapshot] = useState<SimSnapshot>(() => ({
    frame: null,
    running: false,
    trajectory: engine.trajectory,
    settings: { ...engine.settings },
    feedForward: true,
    scriptRunning: false,
    scriptLabel: '',
    fps: 0,
  }));

  const publish = useCallback(() => {
    setSnapshot({
      frame: engine.frame,
      running: engine.running,
      trajectory: engine.trajectory,
      settings: { ...engine.settings },
      feedForward: engine.controller.feedForward,
      scriptRunning: engine.scriptRunning,
      scriptLabel: engine.scriptLabel,
      fps: fpsRef.current,
    });
  }, [engine]);

  /** Register an imperative painter. Returns an unregister function. */
  const register = useCallback((p: Painter) => {
    paintersRef.current.add(p);
    return () => {
      paintersRef.current.delete(p);
    };
  }, []);

  useEffect(() => {
    let mounted = true;

    const loop = (ts: number) => {
      if (!mounted) return;
      rafRef.current = requestAnimationFrame(loop);

      const last = lastTsRef.current || ts;
      let elapsed = (ts - last) / 1000;
      lastTsRef.current = ts;
      // Clamp so a tab switch or a long GC pause cannot produce a huge step.
      if (elapsed > 0.25) elapsed = 0.25;
      if (elapsed > 0) {
        // Exponentially smoothed frame rate, reported into the metrics.
        fpsRef.current = fpsRef.current * 0.9 + (1 / elapsed) * 0.1;
        engine.reportFps(fpsRef.current);
      }

      accRef.current += elapsed;
      const dt = SIM.fixedDt;
      let steps = 0;
      while (accRef.current >= dt && steps < SIM.maxStepsPerFrame) {
        engine.step(dt);
        accRef.current -= dt;
        steps++;
      }
      if (steps === 0 && engine.frame === null) {
        // Produce an initial frame so the UI has something to paint.
        engine.step(dt);
      }
      if (accRef.current > dt * SIM.maxStepsPerFrame) accRef.current = 0;

      const frame = engine.frame;
      if (frame) {
        for (const p of paintersRef.current) p(frame, engine);
      }

      if (ts - lastStateRef.current >= STATE_INTERVAL_MS) {
        lastStateRef.current = ts;
        publish();
      }
    };

    rafRef.current = requestAnimationFrame(loop);
    return () => {
      mounted = false;
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [engine, publish]);

  const controls = useMemo(
    () => ({
      start: () => {
        engine.start();
        publish();
      },
      pause: () => {
        engine.pause();
        publish();
      },
      toggle: () => {
        engine.toggle();
        publish();
      },
      /** Advance exactly one physics step while paused. */
      stepOnce: () => {
        const wasRunning = engine.running;
        engine.running = true;
        engine.step(SIM.fixedDt);
        engine.running = wasRunning;
        publish();
      },
      reset: () => {
        engine.reset();
        accRef.current = 0;
        publish();
      },
      setTrajectory: (tr: TrajectoryId) => {
        engine.setTrajectory(tr);
        accRef.current = 0;
        publish();
      },
      setDisturbance: (patch: Partial<DisturbanceSettings>) => {
        engine.setDisturbance(patch);
        publish();
      },
      setFeedForward: (on: boolean) => {
        engine.setFeedForward(on);
        publish();
      },
      triggerGust: () => {
        engine.triggerGust();
        publish();
      },
      runDemo: () => {
        engine.startScriptedDemo();
        accRef.current = 0;
        publish();
      },
      stopScript: () => {
        engine.stopScript();
        publish();
      },
    }),
    [engine, publish],
  );

  return { engine, snapshot, register, controls };
}
