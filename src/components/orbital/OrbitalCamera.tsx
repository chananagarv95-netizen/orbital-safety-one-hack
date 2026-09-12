"use client";

/**
 * Orbital camera rig — shared by both visualisation variants.
 *
 * A spherical rig (theta / phi / radius about a moving target) with
 * critically-damped smoothing on every value, so a framing change flies to the
 * new target instead of snapping to it. Adapted from the mission camera
 * technique already proven in this codebase, with three changes needed for
 * orbital work:
 *
 *  - it operates in kilometres across four orders of magnitude (Earth view at
 *    ~19 000 km, encounter view at ~60 km), so zoom steps and damping are
 *    distance-proportional rather than absolute;
 *  - the near plane tracks the viewing distance, because a fixed near plane
 *    that is fine at Earth scale clips the entire encounter at 60 km;
 *  - radius is clamped against the Earth's own radius when the target is the
 *    origin, so the camera can never end up inside the planet.
 *
 * Purely presentational: the camera reads positions, it never changes them.
 *
 * All mutable state — including the scratch vectors — lives in a single ref so
 * nothing captured from render scope is mutated, and the renderer and camera
 * are read from the R3F store inside the callbacks rather than during render.
 */

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { EARTH_R_KM } from "./useSceneGeometry";

export interface CameraFraming {
  /** World-space point to orbit around, in scene kilometres. */
  target: THREE.Vector3;
  /** Desired camera distance from that point, in kilometres. */
  distanceKm: number;
  /** Changes whenever a new framing is requested, to trigger the fly-to. */
  nonce: number;
}

interface RigState {
  theta: number;
  phi: number;
  radius: number;
  desiredTheta: number;
  desiredPhi: number;
  desiredRadius: number;
  dragging: boolean;
  lastX: number;
  lastY: number;
  idleSince: number;
  centre: THREE.Vector3;
  centreReady: boolean;
  offset: THREE.Vector3;
}

export default function OrbitalCamera({
  framing,
  reduceMotion = false,
  /** Slow orbital drift once the viewer stops interacting. */
  idleDrift = true,
}: {
  framing: CameraFraming;
  reduceMotion?: boolean;
  idleDrift?: boolean;
}) {
  const get = useThree((s) => s.get);

  const rig = useRef<RigState>({
    theta: 0.62,
    phi: 1.12,
    radius: framing.distanceKm,
    desiredTheta: 0.62,
    desiredPhi: 1.12,
    desiredRadius: framing.distanceKm,
    dragging: false,
    lastX: 0,
    lastY: 0,
    idleSince: 0,
    centre: new THREE.Vector3(),
    centreReady: false,
    offset: new THREE.Vector3(),
  });

  // Re-frame when a new target/distance is requested.
  const { nonce, distanceKm } = framing;
  useEffect(() => {
    const st = rig.current;
    st.desiredRadius = distanceKm;
    st.idleSince = performance.now();
  }, [nonce, distanceKm]);

  // Pointer interaction.
  useEffect(() => {
    const el = get().gl.domElement;

    const onDown = (e: PointerEvent) => {
      const st = rig.current;
      st.dragging = true;
      st.lastX = e.clientX;
      st.lastY = e.clientY;
      st.idleSince = performance.now();
      el.style.cursor = "grabbing";
    };
    const onUp = () => {
      const st = rig.current;
      st.dragging = false;
      st.idleSince = performance.now();
      el.style.cursor = "grab";
    };
    const onMove = (e: PointerEvent) => {
      const st = rig.current;
      if (!st.dragging) return;
      const dx = e.clientX - st.lastX;
      const dy = e.clientY - st.lastY;
      st.lastX = e.clientX;
      st.lastY = e.clientY;
      st.desiredTheta -= dx * 0.005;
      // Clamped off the poles so the up-vector never flips.
      st.desiredPhi = THREE.MathUtils.clamp(st.desiredPhi - dy * 0.005, 0.14, Math.PI - 0.14);
      st.idleSince = performance.now();
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const st = rig.current;
      // Distance-proportional: zooming feels the same at 19 000 km and at 60 km.
      const factor = Math.exp(e.deltaY * 0.0011);
      st.desiredRadius = THREE.MathUtils.clamp(
        st.desiredRadius * factor,
        distanceKm / 24,
        distanceKm * 7,
      );
      st.idleSince = performance.now();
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
    };
  }, [get, distanceKm]);

  useFrame((_, delta) => {
    const st = rig.current;
    const camera = get().camera as THREE.PerspectiveCamera;
    const dt = Math.min(delta, 0.1);

    // Idle drift: engages only after the viewer has been still for a while,
    // and disengages the instant they touch the scene again.
    if (idleDrift && !reduceMotion && !st.dragging) {
      if (performance.now() - st.idleSince > 4000) st.desiredTheta += dt * 0.018;
    }

    st.theta = damp(st.theta, st.desiredTheta, 4, dt);
    st.phi = damp(st.phi, st.desiredPhi, 4, dt);
    st.radius = damp(st.radius, st.desiredRadius, 3, dt);

    // Never let the camera enter the planet when it is framing the Earth.
    const targetIsOrigin = framing.target.lengthSq() < 1;
    const minRadius = targetIsOrigin ? EARTH_R_KM * 1.12 : distanceKm / 24;
    const radius = Math.max(st.radius, minRadius);

    // Fly the orbit centre to the requested target rather than cutting to it.
    if (!st.centreReady) {
      st.centre.copy(framing.target);
      st.centreReady = true;
    } else {
      st.centre.x = damp(st.centre.x, framing.target.x, 3.2, dt);
      st.centre.y = damp(st.centre.y, framing.target.y, 3.2, dt);
      st.centre.z = damp(st.centre.z, framing.target.z, 3.2, dt);
    }

    st.offset.setFromSphericalCoords(radius, st.phi, st.theta);
    camera.position.copy(st.centre).add(st.offset);
    camera.lookAt(st.centre);

    // Depth precision has to follow the viewing distance across four orders
    // of magnitude, or the encounter view clips and the orbit view z-fights.
    const near = Math.max(radius / 900, 0.02);
    const far = Math.max(radius * 220, 2_000_000);
    if (camera.near !== near || camera.far !== far) {
      camera.near = near;
      camera.far = far;
      camera.updateProjectionMatrix();
    }
  });

  return null;
}

function damp(current: number, target: number, lambda: number, dt: number) {
  return THREE.MathUtils.damp(current, target, lambda, dt);
}
