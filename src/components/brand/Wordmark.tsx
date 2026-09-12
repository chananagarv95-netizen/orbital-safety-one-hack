import OrbitalSafetyMark from "./OrbitalSafetyMark";
import { PRODUCT } from "@/lib/brand";

/**
 * Mark + wordmark lockup. `showTagline` is for the places with room for it
 * (landing hero, footer); the navbar uses the compact form.
 */
export default function Wordmark({
  size = 30,
  showTagline = false,
  className = "",
}: {
  size?: number;
  showTagline?: boolean;
  className?: string;
}) {
  return (
    <span className={`flex items-center gap-2.5 ${className}`}>
      <OrbitalSafetyMark size={size} />
      <span className="flex flex-col leading-none">
        <span
          className="font-orbitron font-bold tracking-[0.16em] text-star-white"
          style={{ fontSize: size * 0.55 }}
        >
          {PRODUCT.nameLead}
          <span className="text-orbit-cyan">{PRODUCT.nameTail}</span>
        </span>
        {showTagline && (
          <span className="mt-1.5 font-mono text-[10px] tracking-[0.18em] text-star-white/40">
            {PRODUCT.tagline.toUpperCase()}
          </span>
        )}
      </span>
    </span>
  );
}
