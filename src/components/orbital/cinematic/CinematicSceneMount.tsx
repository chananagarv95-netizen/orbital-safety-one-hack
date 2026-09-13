"use client";

/**
 * React mount for the Orbital Safety cinematic scene.
 *
 * Deliberately thin: the scene owns its own renderer, camera, post chain and
 * rAF loop, so nothing about its appearance depends on React or R3F. This
 * component provides the container, starts the scene once, forwards the
 * imperative handle and disposes it on unmount.
 *
 * `onSelect` / `onHover` let React mirror the scene's own picking state. They
 * are observers — they cannot change what the scene draws.
 */

import { useEffect, useImperativeHandle, useRef } from "react";
import { emitCompanionSignal } from "@/components/companion/companionSignal";

/** The scene's own focus modes, named for what they frame. */
export type OrbitalFocus = "orbit" | "spacecraft" | "asteroid" | "beacon";

/** Human-facing names for those modes, used by the viewport chrome. */
export const FOCUS_LABEL: Record<OrbitalFocus, string> = {
  orbit: "EARTH",
  spacecraft: "SPACECRAFT",
  asteroid: "DEBRIS",
  beacon: "CONJUNCTION",
};

export interface HoverInfo {
  mode: OrbitalFocus;
  label: string;
  sublabel: string;
}

export interface CinematicSceneHandle {
  setPerspective: (mode: OrbitalFocus) => void;
  /** 1 = copy column visible, 0 = full-scene. Re-frames, never snaps. */
  setComposition: (bias: number) => void;
  setSimRate: (rate: number) => void;
  zoomBy: (delta: number) => void;
  getZoom: () => { radius: number; min: number; max: number } | null;
  getSelection: () => OrbitalFocus | null;
  isReady: () => boolean;
}

interface SceneControls {
  setPerspective: (mode: string) => void;
  setComposition: (bias: number) => void;
  setSimRate: (rate: number) => void;
  zoomBy: (delta: number) => void;
  getZoom: () => { radius: number; min: number; max: number };
  getSelection: () => string;
  dispose: () => void;
}

export default function CinematicSceneMount({
  ref,
  className = "",
  onSelect,
  onHover,
  onReady,
}: {
  ref?: React.Ref<CinematicSceneHandle>;
  className?: string;
  onSelect?: (mode: OrbitalFocus) => void;
  onHover?: (info: HoverInfo | null) => void;
  onReady?: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<SceneControls | null>(null);

  // Handlers are read through refs so a parent re-render never restarts the
  // scene: the start effect below must run exactly once for the lifetime of
  // the page. The refs are refreshed in their own effect rather than during
  // render, so nothing is written while React is rendering.
  const onSelectRef = useRef(onSelect);
  const onHoverRef = useRef(onHover);
  const onReadyRef = useRef(onReady);

  useEffect(() => {
    onSelectRef.current = onSelect;
    onHoverRef.current = onHover;
    onReadyRef.current = onReady;
  }, [onSelect, onHover, onReady]);

  useEffect(() => {
    let disposed = false;
    let controls: SceneControls | null = null;

    // Dynamic import keeps three and the post chain out of the initial bundle
    // and guarantees the scene only ever runs in the browser.
    import("./orbitalSafetyScene")
      .then(({ createOrbitalSafetyScene }) => {
        if (disposed || !containerRef.current) return;
        controls = createOrbitalSafetyScene(containerRef.current, {
          onSelect: (mode: string) => onSelectRef.current?.(mode as OrbitalFocus),
          onHover: (info: HoverInfo | null) => onHoverRef.current?.(info),
        }) as SceneControls;
        controlsRef.current = controls;
        onReadyRef.current?.();
      })
      .catch((err) => {
        console.error("[orbital-safety] cinematic scene failed to load", err);
      });

    return () => {
      disposed = true;
      controls?.dispose();
      controlsRef.current = null;
    };
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      setPerspective: (mode: OrbitalFocus) => controlsRef.current?.setPerspective(mode),
      setComposition: (bias: number) => controlsRef.current?.setComposition(bias),
      setSimRate: (rate: number) => controlsRef.current?.setSimRate(rate),
      zoomBy: (delta: number) => controlsRef.current?.zoomBy(delta),
      getZoom: () => controlsRef.current?.getZoom() ?? null,
      getSelection: () => (controlsRef.current?.getSelection() as OrbitalFocus) ?? null,
      isReady: () => controlsRef.current !== null,
    }),
    [],
  );

  return (
    <div
      ref={containerRef}
      className={`h-full w-full cursor-grab active:cursor-grabbing ${className}`}
      /* Observers only: the scene owns its own pointer handling, and these
         neither preventDefault nor stopPropagation. They fire once per drag
         (pointerdown, not pointermove) and the companion throttles the wheel. */
      onPointerDown={() => emitCompanionSignal("camera-drag")}
      onWheel={() => emitCompanionSignal("camera-zoom")}
    />
  );
}
