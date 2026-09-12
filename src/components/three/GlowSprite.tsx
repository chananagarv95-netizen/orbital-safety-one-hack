"use client";

/**
 * A billboard radial-gradient sprite used as a lightweight, dependency-free
 * stand-in for screen-space bloom. Lives in the 3D scene (not a DOM overlay),
 * so it naturally tracks camera parallax/projection. The gradient texture is
 * generated once on a canvas and cached — no image asset, no postprocessing
 * pipeline.
 */

import { useMemo } from "react";
import * as THREE from "three";

const cache = new Map<string, THREE.CanvasTexture>();

function glowTexture(color: string) {
  const cached = cache.get(color);
  if (cached) return cached;

  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(
    size / 2,
    size / 2,
    0,
    size / 2,
    size / 2,
    size / 2,
  );
  gradient.addColorStop(0, `${color}ff`);
  gradient.addColorStop(0.25, `${color}88`);
  gradient.addColorStop(1, `${color}00`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  cache.set(color, texture);
  return texture;
}

export default function GlowSprite({
  color = "#ffcc66",
  size = 3,
  opacity = 0.8,
}: {
  color?: string;
  size?: number;
  opacity?: number;
}) {
  const texture = useMemo(() => glowTexture(color), [color]);

  return (
    <sprite scale={[size, size, 1]}>
      <spriteMaterial
        map={texture}
        transparent
        opacity={opacity}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
      />
    </sprite>
  );
}
