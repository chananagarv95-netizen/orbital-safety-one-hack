"use client";

/**
 * Console control primitives.
 *
 * One place for the interaction language used across the app so a button in
 * Mission and a button in Mission Control behave identically: a fast opacity /
 * border transition, a 1 px press translation, a visible focus ring for
 * keyboard users, and a genuinely disabled state that also explains itself
 * through `title`.
 *
 * Motion is intentionally small — this is instrument software, not a game UI —
 * and every transition here is a CSS transition, which the global
 * `prefers-reduced-motion` rule in `globals.css` disables wholesale.
 */

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Loader2 } from "lucide-react";

const BASE =
  "relative inline-flex items-center justify-center gap-2 rounded font-medium " +
  "transition-[background-color,border-color,color,opacity,transform] duration-150 ease-out " +
  "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-300/70 focus-visible:ring-offset-1 focus-visible:ring-offset-black " +
  "active:translate-y-px disabled:pointer-events-none disabled:opacity-40";

const VARIANTS = {
  primary:
    "border border-cyan-300/30 bg-cyan-300/12 text-cyan-100 hover:bg-cyan-300/20 hover:border-cyan-300/50",
  ghost:
    "border border-white/10 bg-transparent text-slate-300 hover:bg-white/5 hover:text-slate-100 hover:border-white/20",
  danger:
    "border border-rose-400/35 bg-rose-400/10 text-rose-200 hover:bg-rose-400/18 hover:border-rose-400/55",
  warn:
    "border border-amber-300/35 bg-amber-300/10 text-amber-200 hover:bg-amber-300/18 hover:border-amber-300/55",
  active:
    "border border-cyan-300/55 bg-cyan-300/18 text-cyan-100 shadow-[inset_0_0_0_1px_rgba(103,232,249,0.18)]",
} as const;

const SIZES = {
  sm: "px-2.5 py-1.5 text-[11px]",
  md: "px-3.5 py-2 text-xs",
  lg: "px-4 py-2.5 text-sm",
} as const;

export type ControlVariant = keyof typeof VARIANTS;

export interface ControlButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ControlVariant;
  size?: keyof typeof SIZES;
  /** Renders a spinner and blocks input while true. */
  loading?: boolean;
  /** Marks the control as the current selection (aria-pressed + active skin). */
  selected?: boolean;
  icon?: ReactNode;
}

export function ControlButton({
  variant = "ghost",
  size = "md",
  loading = false,
  selected = false,
  icon,
  children,
  className = "",
  disabled,
  ...rest
}: ControlButtonProps) {
  const skin = selected ? VARIANTS.active : VARIANTS[variant];
  return (
    <button
      {...rest}
      aria-pressed={selected || undefined}
      aria-busy={loading || undefined}
      disabled={disabled || loading}
      className={`${BASE} ${skin} ${SIZES[size]} ${className}`}
    >
      {loading ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
      ) : (
        icon
      )}
      {children}
    </button>
  );
}

/**
 * A control with no action behind it yet. It renders visibly inert and says
 * why on hover, rather than looking live and doing nothing when clicked.
 */
export function PendingButton({
  children,
  reason,
  icon,
  size = "md",
  className = "",
}: {
  children: ReactNode;
  reason: string;
  icon?: ReactNode;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  return (
    <button
      type="button"
      disabled
      title={reason}
      aria-disabled="true"
      className={`${BASE} ${SIZES[size]} cursor-not-allowed border border-dashed border-white/12 bg-transparent text-slate-500 opacity-100 ${className}`}
    >
      {icon}
      {children}
      <span className="ml-1 font-mono text-[9px] tracking-[0.14em] text-slate-600">
        N/A
      </span>
    </button>
  );
}

/** Square icon button for tool rails. */
export function IconButton({
  label,
  selected = false,
  className = "",
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  selected?: boolean;
}) {
  return (
    <button
      {...rest}
      title={label}
      aria-label={label}
      aria-pressed={selected || undefined}
      className={`grid place-items-center rounded transition-[background-color,color,border-color] duration-150 ease-out
        focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-300/70
        active:translate-y-px disabled:pointer-events-none disabled:opacity-35
        ${selected ? "bg-cyan-300/14 text-cyan-200" : "text-slate-400 hover:bg-white/5 hover:text-cyan-200"} ${className}`}
    >
      {children}
      <span className="sr-only">{label}</span>
    </button>
  );
}
