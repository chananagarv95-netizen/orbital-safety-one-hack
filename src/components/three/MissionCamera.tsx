"use client";

/**
 * Interactive mission camera.
 *
 * A spherical rig (theta / phi / radius about a moving target) with:
 *  - drag to orbit
 *  - wheel to zoom, with the step scaled by current distance so zooming
 *    feels linear across Earth-scale and spacecraft-scale views
 *  - critically-damped smoothing on every value, so nothing snaps
 *  - smooth fly-to when the focus target changes (no hard cuts)
 *  - a slow idle drift that engages only after the user stops interacting,
 *    and disengages the moment they touch it again
 *  - subtle pointer parallax layered on top
 *
 * Implemented directly rather than via drei's `OrbitControls` because the
 * focus-flight behaviour (retarget + reframe + resume idle drift) is the
 * defining interaction from the NASA Eyes analysis (§C/§L) and needs to
 * compose with the idle drift rather than fight it.
 */

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

const damp = (current: number, target: number, lambda: number, dt: number) =>
  THREE.MathUtils.damp(current, target, lambda, dt);

export default function MissionCamera({
  focusTarget,
  focusDistance,
  focusNonce,
  zoomSignal = 0,
  reduceMotion = false,
}: {
  /** World position the camera should orbit around. */
  focusTarget: React.RefObject<THREE.Vector3>;
  focusDistance: number;
  /** Bumped whenever a new focus is requested, to trigger a reframe. */
  focusNonce: number;
  /** Incremented/decremented by the UI zoom buttons. */
  zoomSignal?: number;
  reduceMotion?: boolean;
}) {
  const { camera, gl } = useThree();

  const state = useRef({
    theta: 0.62,
    phi: 1.16,
    radius: 31,
    desiredTheta: 0.62,
    desiredPhi: 1.16,
    desiredRadius: 31,
    dragging: false,
    lastX: 0,
    lastY: 0,
    idleSince: 0,
    pointerX: 0,
    pointerY: 0,
    parallaxX: 0,
    parallaxY: 0,
  });

  const target = useMemo(() => new THREE.Vector3(0, 0, 0), []);
  const tmp = useMemo(() => new THREE.Vector3(), []);

  // Reframe when a new focus is requested.
  useEffect(() => {
    state.current.desiredRadius = focusDistance;
    state.current.idleSince = performance.now();
  }, [focusNonce, focusDistance]);

  // UI zoom buttons — same distance-proportional step as the wheel.
  const lastZoom = useRef(zoomSignal);
  useEffect(() => {
    const delta = zoomSignal - lastZoom.current;
    lastZoom.current = zoomSignal;
    if (delta === 0) return;
    const s = state.current;
    s.desiredRadius = THREE.MathUtils.clamp(
      s.desiredRadius * Math.pow(1.28, delta),
      3.2,
      200,
    );
    s.idleSince = performance.now();
  }, [zoomSignal]);

  useEffect(() => {
    const el = gl.domElement;
    const s = state.current;

    const onDown = (e: PointerEvent) => {
      s.dragging = true;
      s.lastX = e.clientX;
      s.lastY = e.clientY;
      s.idleSince = performance.now();
      el.style.cursor = "grabbing";
    };
    const onUp = () => {
      s.dragging = false;
      s.idleSince = performance.now();
      el.style.cursor = "grab";
    };
    const onMove = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      s.pointerX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      s.pointerY = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      if (!s.dragging) return;
      const dx = e.clientX - s.lastX;
      const dy = e.clientY - s.lastY;
      s.lastX = e.clientX;
      s.lastY = e.clientY;
      s.desiredTheta -= dx * 0.005;
      s.desiredPhi = THREE.MathUtils.clamp(s.desiredPhi - dy * 0.005, 0.16, Math.PI - 0.16);
      s.idleSince = performance.now();
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      // Distance-proportional zoom step.
      const factor = Math.exp(e.deltaY * 0.0011);
      s.desiredRadius = THREE.MathUtils.clamp(s.desiredRadius * factor, 3.2, 200);
      s.idleSince = performance.now();
    };

    el.style.cursor = "grab";
    el.addEventListener("pointerdown", onDown);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointermove", onMove);
    el.addEventListener("wheel", onWheel, { passive: false });

    return () => {
      el.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointermove", onMove);
      el.removeEventListener("wheel", onWheel);
      el.style.cursor = "";
    };
  }, [gl]);

  useFrame((_, delta) => {
    const s = state.current;
    const dt = Math.min(delta, 0.1);

    // Follow the focus target (which itself may be a moving spacecraft).
    const goal = focusTarget.current;
    if (goal) {
      target.x = damp(target.x, goal.x, 3.2, dt);
      target.y = damp(target.y, goal.y, 3.2, dt);
      target.z = damp(target.z, goal.z, 3.2, dt);
    }

    // Idle drift: only after ~4s of no input, and never under reduced motion.
    const idleFor = (performance.now() - s.idleSince) / 1000;
    if (!reduceMotion && !s.dragging && idleFor > 4) {
      const ramp = Math.min(1, (idleFor - 4) / 3);
      s.desiredTheta += dt * 0.016 * ramp;
    }

    s.theta = damp(s.theta, s.desiredTheta, 4.5, dt);
    s.phi = damp(s.phi, s.desiredPhi, 4.5, dt);
    s.radius = damp(s.radius, s.desiredRadius, 3.0, dt);

    // Subtle pointer parallax, suppressed while dragging.
    const px = s.dragging || reduceMotion ? 0 : s.pointerX * 0.05;
    const py = s.dragging || reduceMotion ? 0 : s.pointerY * 0.035;
    s.parallaxX = damp(s.parallaxX, px, 2.5, dt);
    s.parallaxY = damp(s.parallaxY, py, 2.5, dt);

    const theta = s.theta + s.parallaxX;
    const phi = THREE.MathUtils.clamp(s.phi + s.parallaxY, 0.12, Math.PI - 0.12);

    tmp.set(
      s.radius * Math.sin(phi) * Math.cos(theta),
      s.radius * Math.cos(phi),
      s.radius * Math.sin(phi) * Math.sin(theta),
    ).add(target);

    camera.position.copy(tmp);
    camera.lookAt(target);
  });

  return null;
}
