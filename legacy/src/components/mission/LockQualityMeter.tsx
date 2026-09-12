"use client";

/**
 * Lock-quality gauge and tracking-state badge.
 *
 * The gauge reuses the SVG-arc technique and visual language of the original
 * dashboard meter, but the semantics are FSOC-specific: quality is a weighted
 * combination of pointing error, detection SNR and measurement continuity,
 * computed in engine.ts. It is not a risk score.
 */

import { motion } from 'framer-motion';
import { TrackState } from '@/sim/types';
import { STATE_META } from '@/sim/stateMachine';

const R = 74;
const CIRC = 2 * Math.PI * R;

export function LockQualityMeter({
  quality,
  state,
}: {
  quality: number;
  state: TrackState;
}) {
  const meta = STATE_META[state];
  const offset = CIRC - (Math.max(0, Math.min(100, quality)) / 100) * CIRC;

  return (
    <div className="flex flex-col items-center">
      <div className="relative w-48 h-48 flex items-center justify-center">
        <svg className="w-full h-full absolute -rotate-90" viewBox="0 0 192 192">
          <circle
            cx="96"
            cy="96"
            r={R}
            stroke="rgba(255,255,255,0.09)"
            strokeWidth="7"
            fill="none"
          />
          <motion.circle
            cx="96"
            cy="96"
            r={R}
            stroke={meta.color}
            strokeWidth="7"
            fill="none"
            strokeDasharray={CIRC}
            initial={{ strokeDashoffset: CIRC }}
            animate={{ strokeDashoffset: offset }}
            transition={{ duration: 0.25, ease: 'easeOut' }}
            strokeLinecap="round"
          />
        </svg>
        <div className="text-center z-10">
          <div className="text-4xl font-mono font-bold text-star-white leading-none">
            {Math.round(quality)}
          </div>
          <div className="text-[10px] tracking-[0.18em] text-star-white/40 mt-1">
            LOCK QUALITY
          </div>
        </div>
      </div>
    </div>
  );
}

export function StateBadge({ state }: { state: TrackState }) {
  const meta = STATE_META[state];
  return (
    <div
      className="flex items-center gap-2.5 px-3.5 py-2 rounded-md border font-mono"
      style={{
        borderColor: `${meta.color}55`,
        background: `${meta.color}14`,
      }}
    >
      <span
        className={`w-2 h-2 rounded-full ${state === 'DEGRADED' || state === 'SCANNING' ? 'animate-pulse' : ''}`}
        style={{ background: meta.color }}
      />
      <span
        className="text-sm font-bold tracking-[0.14em]"
        style={{ color: meta.color }}
      >
        {meta.label}
      </span>
    </div>
  );
}

export function StateExplainer({ state }: { state: TrackState }) {
  return (
    <p className="text-[11px] leading-relaxed text-star-white/50">
      {STATE_META[state].blurb}
    </p>
  );
}
