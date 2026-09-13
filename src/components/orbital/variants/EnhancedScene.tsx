"use client";

/**
 * VARIANT A — "enhanced existing".
 *
 * Takes the established scene primitives (PlanetEarth's day/night shader,
 * StarField, StarSun, SpatialLabel, GlowSprite) and uses them properly for
 * orbital safety: real Earth radius, correct sun-driven terminator, semantic
 * track styling, uncertainty corridor, conjunction and burn markers.
 *
 * Clear, readable, fast. This is the dependable variant.
 *
 * Geometry comes from useSceneGeometry — this file decides how things look,
 * never where they are.
 */

import { Line } from "@react-three/drei";
import * as THREE from "three";
import StarSun from "@/components/three/StarSun";
import { CinematicEarth, CinematicSky, useWorldUniforms } from "../CinematicWorld";
import SpatialLabel from "@/components/three/SpatialLabel";
import OrbitalBody from "../markers/OrbitalBody";
import ConjunctionMarker from "../markers/ConjunctionMarker";
import EnvironmentMarkers from "../markers/EnvironmentMarkers";
import BurnMarker from "../markers/BurnMarker";
import { ROLE_STYLE, CORRIDOR_COLOR } from "../semantics";
import { EARTH_R_KM, type SceneGeometry } from "../useSceneGeometry";

const SUN_DIR = new THREE.Vector3(1, 0.32, -0.5).normalize();
const SUN_POS = SUN_DIR.clone().multiplyScalar(220_000);

export default function EnhancedScene({
  geometry,
  symbolKm,
  labelOffsetKm,
  reduceMotion = false,
}: {
  geometry: SceneGeometry;
  symbolKm: number;
  labelOffsetKm: number;
  reduceMotion?: boolean;
}) {
  // Same Earth and sky the landing scene uses; the sun direction drives its
  // terminator, and the camera position its limb and haze.
  const worldUniforms = useWorldUniforms(SUN_DIR);
  return (
    <>
      <ambientLight intensity={0.16} color="#8ea6c8" />
      {/* Earthshine bounce — keeps unlit hardware readable rather than a silhouette */}
      <hemisphereLight args={["#5b8fd6", "#0a0f1c", 0.22]} />
      <directionalLight
        position={[SUN_POS.x, SUN_POS.y, SUN_POS.z]}
        intensity={2.1}
        color="#fff2dc"
      />

      <CinematicSky radius={620_000} reduceMotion={reduceMotion} />

      <group position={[SUN_POS.x, SUN_POS.y, SUN_POS.z]}>
        <StarSun radius={5200} reduceMotion={reduceMotion} />
      </group>

      <CinematicEarth radius={EARTH_R_KM} uniforms={worldUniforms} reduceMotion={reduceMotion} />

      {/* 3-sigma radial uncertainty envelope */}
      {geometry.corridors.map((c) => (
        <group key={`corridor-${c.objectId}`}>
          <Line points={c.upper} color={CORRIDOR_COLOR} lineWidth={0.8} transparent opacity={0.26} />
          <Line points={c.lower} color={CORRIDOR_COLOR} lineWidth={0.8} transparent opacity={0.26} />
        </group>
      ))}

      {/* Tracks, styled by semantic role */}
      {geometry.tracks.map((t, i) => {
        const style = ROLE_STYLE[t.role];
        if (t.points.length < 2) return null;
        const head = t.points[t.points.length - 1];
        return (
          <group key={t.id}>
            <Line
              points={t.points}
              color={style.color}
              lineWidth={style.lineWidth}
              transparent
              opacity={style.opacity}
              dashed={style.dashed}
              dashScale={style.dashScale}
            />
            <OrbitalBody
              position={head}
              style={style}
              role={t.role}
              sizeKm={symbolKm}
              reduceMotion={reduceMotion}
              emphasised={t.role === "tracked"}
            />
            {/* Attached to the object, not to a distant point on its track, and
                staggered because the tracked and post-maneuver bodies are nearly
                coincident. Kept small so labels stay inside the viewport. */}
            <group position={[head.x, head.y + labelOffsetKm * (0.45 + i * 0.8), head.z]}>
              <SpatialLabel
                text={t.role === "post-maneuver" ? `${t.objectId} POST-MANEUVER` : t.objectId}
                sub={style.label}
                color={style.color}
                dim={t.role === "secondary"}
              />
            </group>
          </group>
        );
      })}

      {/* Neighbourhood consequences of the selected candidate. */}

      <EnvironmentMarkers markers={geometry.environment} symbolKm={symbolKm} />


      {geometry.encounter && (
        <ConjunctionMarker
          encounter={geometry.encounter}
          symbolKm={symbolKm}
          labelOffsetKm={labelOffsetKm}
          pulse={!reduceMotion}
        />
      )}

      {geometry.maneuver && (
        <BurnMarker maneuver={geometry.maneuver} symbolKm={symbolKm} animate={!reduceMotion} />
      )}
    </>
  );
}
