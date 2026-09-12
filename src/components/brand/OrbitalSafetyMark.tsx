/**
 * Product mark: a shielded orbit.
 *
 * An inclined orbit ring around a body, with the ring broken at the point a
 * conjunction marker sits — the whole product in one glyph. Drawn as inline
 * SVG (no image asset, scales to any size, inherits currentColor for the ring
 * so it can sit on any surface).
 */

export default function OrbitalSafetyMark({
  size = 30,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="osm-body" x1="12" y1="12" x2="30" y2="30" gradientUnits="userSpaceOnUse">
          <stop stopColor="#2f8fd8" />
          <stop offset="1" stopColor="#10233f" />
        </linearGradient>
        <linearGradient id="osm-ring" x1="4" y1="8" x2="36" y2="32" gradientUnits="userSpaceOnUse">
          <stop stopColor="#35e0ff" />
          <stop offset="0.55" stopColor="#35e0ff" stopOpacity="0.25" />
          <stop offset="1" stopColor="#4d7cff" />
        </linearGradient>
      </defs>

      {/* Body */}
      <circle cx="20" cy="20" r="8.5" fill="url(#osm-body)" />
      {/* Terminator hint — keeps the body reading as a lit sphere, not a dot */}
      <path d="M20 11.5a8.5 8.5 0 0 0 0 17 8.5 8.5 0 0 1 0-17Z" fill="#04060f" opacity="0.45" />

      {/* Inclined orbit, broken at the top-right where the marker sits */}
      <ellipse
        cx="20"
        cy="20"
        rx="17"
        ry="7.2"
        stroke="url(#osm-ring)"
        strokeWidth="1.8"
        transform="rotate(-32 20 20)"
        strokeDasharray="62 14"
        strokeDashoffset="20"
        strokeLinecap="round"
      />

      {/* Conjunction marker in the gap */}
      <circle cx="31.5" cy="10.5" r="3.6" fill="#ff2d55" opacity="0.22" />
      <circle cx="31.5" cy="10.5" r="1.8" fill="#ff2d55" />
    </svg>
  );
}
