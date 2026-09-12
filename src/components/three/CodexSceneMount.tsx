"use client";

/**
 * React mount for the OptiTrack mission scene.
 *
 * Deliberately thin: the scene owns its own renderer, camera and rAF loop
 * exactly as authored, so nothing about its appearance depends on React or
 * R3F. This component provides the container element, starts the scene once,
 * forwards the imperative handle, and disposes it on unmount.
 *
 * `onSelect` / `onHover` let React mirror the scene's own picking state (so a
 * click in the viewport updates the SELECTED OBJECT panel). They are observers
 * — they cannot change what the scene draws.
 */

import { useEffect, useImperativeHandle, useRef } from "react";

export type CameraPreset =
  | "orbit"
  | "spacecraft"
  | "beacon"
  | "boresight"
  | "asteroid";

export interface HoverInfo {
  mode: CameraPreset;
  label: string;
  sublabel: string;
}

export interface CodexSceneHandle {
  setPerspective: (mode: CameraPreset) => void;
  setSimRate: (rate: number) => void;
  zoomBy: (delta: number) => void;
  getZoom: () => { radius: number; min: number; max: number } | null;
  getSelection: () => CameraPreset | null;
  isReady: () => boolean;
}

interface SceneControls {
  setPerspective: (mode: string) => void;
  setSimRate: (rate: number) => void;
  zoomBy: (delta: number) => void;
  getZoom: () => { radius: number; min: number; max: number };
  getSelection: () => string;
  dispose: () => void;
}

export default function CodexSceneMount({
  ref,
  className = "",
  onSelect,
  onHover,
  onReady,
}: {
  ref?: React.Ref<CodexSceneHandle>;
  className?: string;
  onSelect?: (mode: CameraPreset) => void;
  onHover?: (info: HoverInfo | null) => void;
  onReady?: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<SceneControls | null>(null);

  // Handlers are read through refs so a parent re-render never restarts the
  // scene: the effect below must run exactly once for the lifetime of the page.
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const onHoverRef = useRef(onHover);
  onHoverRef.current = onHover;
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  useEffect(() => {
    let disposed = false;
    let controls: SceneControls | null = null;

    // Dynamic import keeps three + the scene out of the initial bundle and
    // guarantees it only ever runs in the browser.
    import("@/components/three/codex/optitrackScene")
      .then(({ createOptiTrackScene }) => {
        if (disposed || !containerRef.current) return;
        controls = createOptiTrackScene(containerRef.current, {
          onSelect: (mode: string) =>
            onSelectRef.current?.(mode as CameraPreset),
          onHover: (info: HoverInfo | null) => onHoverRef.current?.(info),
        }) as SceneControls;
        controlsRef.current = controls;
        onReadyRef.current?.();
      })
      .catch((err) => {
        console.error("[OptiTrack] mission scene failed to load", err);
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
      setPerspective: (mode: CameraPreset) =>
        controlsRef.current?.setPerspective(mode),
      setSimRate: (rate: number) => controlsRef.current?.setSimRate(rate),
      zoomBy: (delta: number) => controlsRef.current?.zoomBy(delta),
      getZoom: () => controlsRef.current?.getZoom() ?? null,
      getSelection: () =>
        (controlsRef.current?.getSelection() as CameraPreset) ?? null,
      isReady: () => controlsRef.current !== null,
    }),
    [],
  );

  return (
    <div
      ref={containerRef}
      className={`h-full w-full cursor-grab active:cursor-grabbing ${className}`}
    />
  );
}
