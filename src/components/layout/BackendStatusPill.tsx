"use client";

/**
 * Live engine reachability, shown in the navbar.
 *
 * Polls GET /health. Reports exactly three states and never guesses: reachable
 * (with the version the engine reports), unreachable, or still checking. This
 * is the one place in the product that tells a judge whether the analysis
 * backend is actually up before they try to run anything.
 */

import { useEffect, useState } from "react";
import { healthCheck, type BackendHealth } from "@/api/client";

const POLL_MS = 20_000;

export default function BackendStatusPill() {
  const [health, setHealth] = useState<BackendHealth | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    let alive = true;
    const probe = async () => {
      try {
        const h = await healthCheck();
        if (alive) setHealth(h);
      } catch {
        if (alive) setHealth(null);
      } finally {
        if (alive) setChecked(true);
      }
    };
    void probe();
    const id = setInterval(probe, POLL_MS);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  const up = health !== null;
  const tone = !checked
    ? "border-white/10 text-star-white/40"
    : up
      ? "border-lock-green/30 text-lock-green"
      : "border-alert-red/30 text-alert-red";

  return (
    <span
      className={`hidden sm:flex items-center gap-2 px-2.5 py-1 rounded-md border text-[10px] font-mono tracking-widest ${tone}`}
      title={
        up
          ? `Analysis engine v${health.version} · ${health.catalog_object_count} object(s) loaded`
          : "The analysis engine is not reachable at the configured API URL."
      }
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          !checked ? "bg-star-white/30" : up ? "bg-lock-green os-live-dot" : "bg-alert-red"
        }`}
      />
      {!checked ? "CHECKING" : up ? "ENGINE ONLINE" : "ENGINE OFFLINE"}
    </span>
  );
}
