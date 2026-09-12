/**
 * What each object in the spatial scene actually is, and — importantly —
 * whether the tracking simulation models it.
 *
 * The scene shows five pickable objects. The simulation models exactly two
 * things: the camera/gimbal platform and the beacon it is tracking. Earth, the
 * crew vehicle and the asteroid are spatial context; they have no telemetry,
 * and the SELECTED OBJECT panel says so rather than borrowing the beacon's
 * numbers and presenting them as if they belonged to the asteroid.
 */

import type { CameraPreset } from "@/components/three/CodexSceneMount";

export type ObjectRole = "platform" | "target" | "context";

export interface MissionObjectInfo {
  id: CameraPreset;
  label: string;
  sublabel: string;
  role: ObjectRole;
  /** One line describing what the object is in this demonstration. */
  description: string;
}

export const MISSION_OBJECTS: MissionObjectInfo[] = [
  {
    id: "orbit",
    label: "EARTH",
    sublabel: "MISSION FRAME",
    role: "context",
    description:
      "Reference frame for the spatial view. Not part of the tracking simulation.",
  },
  {
    id: "spacecraft",
    label: "OPTITRACK LLCD",
    sublabel: "OPTICAL TERMINAL",
    role: "platform",
    description:
      "The tracking platform: the gimbal and wide-field camera the closed loop drives.",
  },
  {
    id: "beacon",
    label: "DSN BEACON",
    sublabel: "ACQUISITION TARGET",
    role: "target",
    description:
      "The beacon the loop is acquiring and holding — the target the detector searches for.",
  },
  {
    id: "boresight",
    label: "ARTEMIS II",
    sublabel: "CREW VEHICLE",
    role: "context",
    description:
      "Spatial context for the mission scene. Not part of the tracking simulation.",
  },
  {
    id: "asteroid",
    label: "ASTEROID",
    sublabel: "2 BIG SATELLITE",
    role: "context",
    description:
      "Spatial context for the mission scene. Not part of the tracking simulation.",
  },
];

export function objectById(id: CameraPreset): MissionObjectInfo {
  return MISSION_OBJECTS.find((o) => o.id === id) ?? MISSION_OBJECTS[0];
}
