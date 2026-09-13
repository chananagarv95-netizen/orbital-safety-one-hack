"use client";

/**
 * VARIANT B — "next-level cinematic".
 *
 * Same geometry, pushed further as a piece of visual explanation:
 *
 *  - an outer scattering shell over PlanetEarth's own atmosphere, so the limb
 *    reads as depth rather than as an outline;
 *  - tracks drawn with per-vertex colour that fades from the tail to the head,
 *    which makes direction of travel readable at a glance — a still frame now
 *    tells you which way the object is going;
 *  - a travelling head on each track, so relative motion between the two
 *    objects is visible without playing a timeline;
 *  - faint orbital-shell reference rings at each object's own radius, giving
 *    the eye a depth cue for which track is nearer;
 *  - additive rim glow on markers, in place of a postprocessing bloom pass
 *    (no new dependency, no full-screen cost).
 *
 * Every layer above exists to explain something. Positions are still the
 * backend's, untouched — only the rendering is richer.
 */

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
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
import { EARTH_R_KM, type SceneGeometry, type TrackGeometry } from "../useSceneGeometry";

const SUN_DIR = new THREE.Vector3(1, 0.32, -0.5).normalize();
const SUN_POS = SUN_DIR.clone().multiplyScalar(220_000);

/* ---- outer scattering shell ---- */

const shellVertex = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vWorld;
  void main() {
    vNormal = normalize(mat3(modelMatrix) * normal);
    vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const shellFragment = /* glsl */ `
  uniform vec3 sunDirection;
  uniform vec3 cameraPos;
  varying vec3 vNormal;
  varying vec3 vWorld;

  void main() {
    vec3 n = normalize(vNormal);
    vec3 viewDir = normalize(cameraPos - vWorld);
    // Very soft, wide falloff — this sits OUTSIDE the existing atmosphere and
    // is meant to read as scattered light, not as a second outline.
    float rim = pow(1.0 - abs(dot(n, viewDir)), 5.0);
    float sunAmount = smoothstep(-0.6, 0.5, dot(n, normalize(sunDirection)));
    vec3 cool = vec3(0.10, 0.22, 0.55);
    vec3 warm = vec3(0.35, 0.62, 1.0);
    vec3 col = mix(cool, warm, sunAmount);
    gl_FragColor = vec4(col, rim * (0.10 + 0.34 * sunAmount));
  }
`;

function ScatteringShell({ radius }: { radius: number }) {
  const uniforms = useMemo(
    () => ({
      sunDirection: { value: SUN_DIR.clone() },
      cameraPos: { value: new THREE.Vector3() },
    }),
    [],
  );
  useFrame((state) => {
    uniforms.cameraPos.value.copy(state.camera.position);
  });
  return (
    <mesh scale={1.14}>
      <sphereGeometry args={[radius, 64, 64]} />
      <shaderMaterial
        vertexShader={shellVertex}
        fragmentShader={shellFragment}
        uniforms={uniforms}
        blending={THREE.AdditiveBlending}
        side={THREE.BackSide}
        transparent
        depthWrite={false}
      />
    </mesh>
  );
}

/* ---- orbital shell reference ring ---- */

function ShellRing({ radiusKm, color }: { radiusKm: number; color: string }) {
  const points = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 128; i++) {
      const a = (i / 128) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * radiusKm, 0, Math.sin(a) * radiusKm));
    }
    return pts;
  }, [radiusKm]);
  return <Line points={points} color={color} lineWidth={0.6} transparent opacity={0.12} />;
}

/* ---- track with direction-of-travel fade and a travelling head ---- */

function CinematicTrack({
  track,
  symbolKm,
  labelOffsetKm,
  reduceMotion,
}: {
  track: TrackGeometry;
  symbolKm: number;
  /** Already staggered by the caller so coincident tracks do not collide. */
  labelOffsetKm: number;
  reduceMotion: boolean;
}) {
  const style = ROLE_STYLE[track.role];
  const headRef = useRef<THREE.Mesh>(null);
  const progress = useRef(0);

  // Per-vertex colour ramp: dim at the tail, full at the head. Direction of
  // travel becomes readable from a single frame.
  const vertexColors = useMemo(() => {
    const base = new THREE.Color(style.color);
    const n = track.points.length;
    return track.points.map((_, i) => {
      const t = n <= 1 ? 1 : i / (n - 1);
      const k = 0.18 + 0.82 * Math.pow(t, 1.6);
      return [base.r * k, base.g * k, base.b * k] as [number, number, number];
    });
  }, [track.points, style.color]);

  useFrame((_, delta) => {
    if (reduceMotion || !headRef.current || track.points.length < 2) return;
    progress.current = (progress.current + delta * 0.05) % 1;
    const f = progress.current * (track.points.length - 1);
    const i = Math.floor(f);
    const next = Math.min(i + 1, track.points.length - 1);
    headRef.current.position.lerpVectors(track.points[i], track.points[next], f - i);
  });

  if (track.points.length < 2) return null;
  const head = track.points[track.points.length - 1];

  return (
    <group>
      <Line
        points={track.points}
        vertexColors={vertexColors}
        lineWidth={style.lineWidth}
        transparent
        opacity={style.opacity}
        dashed={style.dashed}
        dashScale={style.dashScale}
      />

      {/* Travelling head — shows relative motion without a timeline control */}
      {!reduceMotion && (
        <mesh ref={headRef}>
          <sphereGeometry args={[symbolKm * 0.5, 10, 10]} />
          <meshBasicMaterial
            color={style.color}
            transparent
            opacity={0.9}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      )}

      <OrbitalBody
        position={head}
        style={style}
        role={track.role}
        sizeKm={symbolKm}
        reduceMotion={reduceMotion}
        emphasised={track.role === "tracked"}
      />

      {/* Attached to the object itself, and kept modest so labels stay in frame. */}
      <group position={[head.x, head.y + labelOffsetKm, head.z]}>
        <SpatialLabel
          text={track.role === "post-maneuver" ? `${track.objectId} POST-MANEUVER` : track.objectId}
          sub={style.label}
          color={style.color}
          dim={track.role === "secondary"}
        />
      </group>
    </group>
  );
}

/* ---- variant ---- */

export default function CinematicScene({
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
  // One faint reference ring per distinct object radius, for depth perception.
  const shellRadii = useMemo(() => {
    const radii = new Set<number>();
    for (const t of geometry.tracks) {
      if (t.role === "post-maneuver" || t.points.length === 0) continue;
      radii.add(Math.round(t.points[0].length() / 25) * 25);
    }
    return [...radii];
  }, [geometry.tracks]);

  return (
    <>
      <ambientLight intensity={0.1} color="#7e97bd" />
      <hemisphereLight args={["#5b8fd6", "#0a0f1c", 0.26]} />
      <directionalLight
        position={[SUN_POS.x, SUN_POS.y, SUN_POS.z]}
        intensity={2.6}
        color="#fff4e2"
      />
      {/* Cool fill from the anti-sun side so the night limb is not pure black */}
      <directionalLight
        position={[-SUN_POS.x, -SUN_POS.y * 0.4, -SUN_POS.z]}
        intensity={0.34}
        color="#3f6ecb"
      />

      <CinematicSky radius={620_000} reduceMotion={reduceMotion} />

      <group position={[SUN_POS.x, SUN_POS.y, SUN_POS.z]}>
        <StarSun radius={6000} reduceMotion={reduceMotion} />
      </group>

      <CinematicEarth radius={EARTH_R_KM} uniforms={worldUniforms} reduceMotion={reduceMotion} />
      <ScatteringShell radius={EARTH_R_KM} />

      {shellRadii.map((r) => (
        <ShellRing key={r} radiusKm={r} color="#4d7cff" />
      ))}

      {geometry.corridors.map((c) => (
        <group key={`corridor-${c.objectId}`}>
          <Line points={c.upper} color={CORRIDOR_COLOR} lineWidth={1} transparent opacity={0.3} />
          <Line points={c.lower} color={CORRIDOR_COLOR} lineWidth={1} transparent opacity={0.3} />
        </group>
      ))}

      {geometry.tracks.map((t, i) => (
        <CinematicTrack
          key={t.id}
          track={t}
          symbolKm={symbolKm}
          labelOffsetKm={labelOffsetKm * (0.45 + i * 0.8)}
          reduceMotion={reduceMotion}
        />
      ))}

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
