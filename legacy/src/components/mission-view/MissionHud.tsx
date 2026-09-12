"use client";

/**
 * Lightweight mission overlays for the spatial view.
 *
 * Every value here comes from the running validated simulation via
 * `useTrackingSim()` → `selectors.ts`. Nothing is hardcoded. Where the
 * simulation has not produced a value yet (e.g. no estimate before first
 * acquisition) the readout shows "—" rather than a plausible number.
 */

import { motion } from "framer-motion";
import type { FSOCFrame } from "@/sim/types";
import {
  STATE_TONE,
  fmt,
  primaryReadouts,
  secondaryConditions,
} from "@/lib/telemetry/selectors";

function Readout({
  label,
  value,
  unit,
  color,
}: {
  label: string;
  value: string;
  unit?: string;
  color?: string;
}) {
  return (
    <div>
      <div className="font-mono text-[8.5px] tracking-[0.2em] text-slate-500">
        {label}
      </div>
      <div
        className="font-mono text-[13px] tabular-nums leading-tight"
        style={{ color: color ?? "rgba(226,232,240,0.94)" }}
      >
        {value}
        {unit && <span className="ml-1 text-[9px] text-slate-500">{unit}</span>}
      </div>
    </div>
  );
}

export default function MissionHud({
  frame,
  running,
  reduceMotion,
}: {
  frame: FSOCFrame | null;
  running: boolean;
  reduceMotion: boolean;
}) {
  const r = primaryReadouts(frame);
  const conditions = secondaryConditions(frame);
  const tone = r ? STATE_TONE[r.state] : STATE_TONE.IDLE;

  return (
    <>
      {/* ------------------------------------------------- STATE (top-left) */}
      <motion.div
        initial={{ opacity: 0, x: -10 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.5, delay: 0.1 }}
        className="pointer-events-none absolute left-4 top-[76px] z-20 w-[212px]"
      >
        <div className="mission-panel p-3">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="font-mono text-[9px] tracking-[0.22em] text-slate-400">
              TRACKING STATE
            </span>
            <motion.span
              className="h-1.5 w-1.5 rounded-full"
              style={{ background: tone.color, boxShadow: `0 0 8px ${tone.color}` }}
              animate={
                reduceMotion || !running ? {} : { opacity: [1, 0.35, 1] }
              }
              transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
            />
          </div>

          <div
            className="font-mono text-[20px] leading-none tracking-[0.06em]"
            style={{ color: tone.color }}
          >
            {tone.label}
          </div>
          <p className="mt-1.5 text-[10px] leading-snug text-slate-500">
            {tone.blurb}
          </p>

          {/* Secondary conditions — real signals, shown separately from the
              primary state rather than pretending to be states. */}
          {conditions.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1 border-t border-white/8 pt-2.5">
              {conditions.map((c) => (
                <motion.span
                  key={c.id}
                  initial={{ opacity: 0, scale: 0.94 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="border px-1.5 py-[3px] font-mono text-[8px] tracking-[0.12em]"
                  style={{
                    color: c.color,
                    borderColor: `${c.color}44`,
                    background: `${c.color}12`,
                  }}
                >
                  {c.label}
                  {c.level !== null && ` ${(c.level * 100).toFixed(0)}%`}
                </motion.span>
              ))}
            </div>
          )}

          {!running && (
            <div className="mt-2.5 border-t border-white/8 pt-2 font-mono text-[9px] tracking-[0.12em] text-amber-300/80">
              LOOP STOPPED
            </div>
          )}
        </div>
      </motion.div>

      {/* -------------------------------------------- TELEMETRY (bottom-left) */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.2 }}
        className="pointer-events-none absolute bottom-4 left-4 z-20 w-[212px]"
      >
        <div className="mission-panel space-y-2.5 p-3">
          <div className="font-mono text-[9px] tracking-[0.22em] text-slate-400">
            OPTICAL TELEMETRY
          </div>

          <Readout
            label="BORESIGHT ERROR"
            value={fmt(r?.boresightErr_mdeg ?? null, 2)}
            unit="mdeg"
            color={tone.color}
          />
          <div className="grid grid-cols-2 gap-2">
            <Readout label="AZ ERROR" value={fmt(r?.azErr_mdeg ?? null, 2)} unit="mdeg" />
            <Readout label="EL ERROR" value={fmt(r?.elErr_mdeg ?? null, 2)} unit="mdeg" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Readout
              label="LOCK QUALITY"
              value={r ? (r.quality * 100).toFixed(0) : "—"}
              unit="%"
            />
            <Readout label="BEACON SNR" value={fmt(r?.snrDb ?? null, 1)} unit="dB" />
          </div>
          <div className="border-t border-white/8 pt-2">
            <Readout
              label="GIMBAL AZ / EL"
              value={
                r
                  ? `${(r.gimbal.az_mdeg / 1000).toFixed(3)} / ${(r.gimbal.el_mdeg / 1000).toFixed(3)}`
                  : "—"
              }
              unit="deg"
            />
          </div>

          <p className="border-t border-white/8 pt-2 text-[8px] leading-relaxed text-slate-500">
            Live output of the validated tracking simulation. Simulation units —
            not calibrated against physical FSOC hardware.
          </p>
        </div>
      </motion.div>
    </>
  );
}
