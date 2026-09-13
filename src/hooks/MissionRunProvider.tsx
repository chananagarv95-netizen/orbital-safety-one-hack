"use client";

/**
 * Holds the single mission run for the whole application.
 *
 * The run used to live inside Mission Control, which meant anything outside
 * that page could not see it and navigating away threw the run away. The HUD
 * companion has to stay mounted across every route while still reacting to the
 * real run, so the state moved up to the root layout.
 *
 * This is a relocation, not a second state system: `useMissionRun` is still the
 * only owner of the stream, the result and the stage, and it is still called
 * exactly once.
 */

import { createContext, useContext } from "react";
import { useMissionRun } from "./useMissionRun";

type MissionRunValue = ReturnType<typeof useMissionRun>;

const MissionRunContext = createContext<MissionRunValue | null>(null);

export function MissionRunProvider({ children }: { children: React.ReactNode }) {
  const value = useMissionRun();
  return <MissionRunContext.Provider value={value}>{children}</MissionRunContext.Provider>;
}

export function useMissionRunContext(): MissionRunValue {
  const value = useContext(MissionRunContext);
  if (!value) throw new Error("useMissionRunContext must be used inside <MissionRunProvider>");
  return value;
}
