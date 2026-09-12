"use client";

/**
 * Official OptiTrack project logo.
 *
 * Renders `public/optitrack-logo.png` — the supplied artwork, used unmodified.
 * The source lockup is 1402 x 1122 on an opaque black field, so it is drawn
 * with `mix-blend-screen`: on the app's near-black surfaces that makes the
 * artwork's own black background disappear into the page instead of showing a
 * rectangle, without altering a single pixel of the file.
 */

import Image from "next/image";

/** Intrinsic aspect ratio of the supplied artwork. */
const ASPECT = 1402 / 1122;

export default function OptiTrackLogo({
  height = 36,
  className = "",
  priority = false,
}: {
  /** Rendered height in px; width follows the artwork's aspect ratio. */
  height?: number;
  className?: string;
  priority?: boolean;
}) {
  const width = Math.round(height * ASPECT);
  return (
    <Image
      src="/optitrack-logo.png"
      alt="OptiTrack"
      width={width}
      height={height}
      priority={priority}
      className={`shrink-0 select-none mix-blend-screen ${className}`}
      style={{ width, height }}
    />
  );
}
