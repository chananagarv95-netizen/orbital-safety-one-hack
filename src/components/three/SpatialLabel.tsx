"use client";

/**
 * A label attached to a 3D position, projected to screen space every frame
 * — the pattern documented from NASA Eyes on the Solar System
 * (`~/Downloads/OptiTrack_NASA_Eyes_References/NASA_EYES_ANALYSIS.md`,
 * §B/§J: real DOM elements repositioned from projected 3D coordinates,
 * rather than text drawn into the canvas). Built on drei's `<Html>`, which
 * already performs the per-frame projection.
 *
 * Includes a small leader dot + offset text so the label reads as an
 * annotation pointing at something, rather than free-floating type.
 *
 * Note: no `distanceFactor` — labels stay a constant readable size at every
 * zoom level (NASA Eyes behaves the same way; scaling annotation text with
 * distance makes it illegible the moment you pull back).
 */

import { Html } from "@react-three/drei";

export default function SpatialLabel({
  text,
  sub,
  color = "#e8e6f0",
  dim = false,
  onClick,
}: {
  text: string;
  sub?: string;
  color?: string;
  dim?: boolean;
  onClick?: () => void;
}) {
  return (
    <Html center={false} zIndexRange={[20, 0]} sprite>
      <div
        onClick={onClick}
        className={`select-none whitespace-nowrap font-mono uppercase ${
          onClick ? "cursor-pointer" : "pointer-events-none"
        }`}
        style={{
          transform: "translate(12px, -6px)",
          opacity: dim ? 0.5 : 1,
          transition: "opacity 180ms ease",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <span
            style={{
              width: "4px",
              height: "4px",
              borderRadius: "9999px",
              background: color,
              boxShadow: `0 0 6px ${color}`,
              flexShrink: 0,
            }}
          />
          <span
            style={{
              fontSize: "10.5px",
              letterSpacing: "0.16em",
              color,
              textShadow: "0 0 8px rgba(0,0,0,0.95)",
            }}
          >
            {text}
          </span>
        </div>
        {sub && (
          <div
            style={{
              fontSize: "8.5px",
              letterSpacing: "0.18em",
              color: "rgba(226,232,240,0.5)",
              textShadow: "0 0 8px rgba(0,0,0,0.95)",
              marginLeft: "10px",
              marginTop: "1px",
            }}
          >
            {sub}
          </div>
        )}
      </div>
    </Html>
  );
}
