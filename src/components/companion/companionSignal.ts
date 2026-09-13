/**
 * A one-way notification channel from the cinematic scene's chrome to the HUD
 * companion.
 *
 * Deliberately not a React context: the emitters sit inside the 3D viewport and
 * fire on pointer and wheel events, and routing those through context would
 * re-render the provider's whole subtree on every camera nudge. A module-level
 * Set costs one iteration per event and re-renders nothing but the companion —
 * and only when the companion itself decides the signal is worth showing.
 *
 * These are observations, never commands. Nothing here can change the camera,
 * the scene, the run or the mission state; the companion may ignore any of them.
 */

export type CompanionSignal =
  | "camera-drag"
  | "camera-zoom"
  | "focus-orbit"
  | "focus-spacecraft"
  | "focus-asteroid"
  | "focus-beacon"
  | "focus-reset";

type Listener = (signal: CompanionSignal) => void;

const listeners = new Set<Listener>();

export function emitCompanionSignal(signal: CompanionSignal): void {
  for (const listener of listeners) listener(signal);
}

export function subscribeCompanionSignal(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
