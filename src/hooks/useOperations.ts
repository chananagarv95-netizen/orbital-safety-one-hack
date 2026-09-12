"use client";

/**
 * Read-only operations feed for the Operations page.
 *
 * Polls the engine's own reporting endpoints — /health, /telemetry, /runs,
 * /config. Every number the Operations page shows comes from here, which means
 * every number is something the backend actually reported about itself. There
 * is no fallback data: when the engine is unreachable the page says so rather
 * than rendering plausible-looking figures.
 */

import { useCallback, useEffect, useState } from "react";
import {
  fetchEngineConfig,
  fetchRuns,
  fetchTelemetry,
  healthCheck,
  type BackendHealth,
  type EngineConfig,
  type RunListItem,
  type TelemetrySnapshot,
} from "@/api/client";

const POLL_MS = 15_000;

export interface OperationsData {
  health: BackendHealth | null;
  telemetry: TelemetrySnapshot | null;
  runs: RunListItem[] | null;
  config: EngineConfig | null;
  /** True once the first poll has settled, whatever the outcome. */
  loaded: boolean;
  /** Set when the engine could not be reached at all. */
  offline: boolean;
  refresh: () => void;
}

export function useOperations(): OperationsData {
  const [health, setHealth] = useState<BackendHealth | null>(null);
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot | null>(null);
  const [runs, setRuns] = useState<RunListItem[] | null>(null);
  const [config, setConfig] = useState<EngineConfig | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [offline, setOffline] = useState(false);
  const [tick, setTick] = useState(0);

  const refresh = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    let alive = true;

    const poll = async () => {
      // Health decides online/offline; the rest are best-effort so one failing
      // endpoint never blanks the whole page.
      try {
        const h = await healthCheck();
        if (!alive) return;
        setHealth(h);
        setOffline(false);
      } catch {
        if (!alive) return;
        setHealth(null);
        setOffline(true);
        setLoaded(true);
        return;
      }

      const [t, r, c] = await Promise.allSettled([
        fetchTelemetry(),
        fetchRuns(),
        fetchEngineConfig(),
      ]);
      if (!alive) return;
      if (t.status === "fulfilled") setTelemetry(t.value);
      if (r.status === "fulfilled") setRuns(r.value);
      if (c.status === "fulfilled") setConfig(c.value);
      setLoaded(true);
    };

    void poll();
    const id = setInterval(poll, POLL_MS);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [tick]);

  return { health, telemetry, runs, config, loaded, offline, refresh };
}
