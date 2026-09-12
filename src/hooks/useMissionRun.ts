"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  startRun as apiStartRun,
  fetchResult,
  fetchScene,
  isRunResult,
  openStream,
  ApiError,
  type CompetitionRunConfig,
  type CompetitionRunResult,
  type RunStatus,
  type SceneData,
  type SSEEvent,
} from "@/api/client";

/* ---- stage type ---- */

export type RunStage =
  | "idle"
  | "submitting"
  | "ingesting"
  | "propagating"
  | "screening"
  | "assessing"
  | "searching_maneuver"
  | "verifying"
  | "complete"
  | "error";

export interface MissionRunState {
  stage: RunStage;
  runId: string | null;
  events: SSEEvent[];
  result: CompetitionRunResult | null;
  scene: SceneData | null;
  /** True while the finished result is being fetched after SCENARIO_COMPLETE. */
  resultPending: boolean;
  /** The event stream dropped mid-run; the result is being polled instead. */
  recovering: boolean;
  error: string | null;
}

const INITIAL: MissionRunState = {
  stage: "idle",
  runId: null,
  events: [],
  result: null,
  scene: null,
  resultPending: false,
  recovering: false,
  error: null,
};

/* ---- SSE type → stage mapping ---- */

function stageFromEventType(type: string): RunStage | null {
  switch (type) {
    case "RUN_STARTED":
    case "ORBIT_LOADED":
    case "OBJECT_REJECTED":
      return "ingesting";
    case "PROPAGATION_STARTED":
    case "PROPAGATION_COMPLETE":
    case "PROPAGATION_FAILURE":
      return "propagating";
    case "CONJUNCTION_SCREEN_STARTED":
    case "CONJUNCTION_DETECTED":
      return "screening";
    case "TCA_REFINED":
    case "RISK_EVALUATED":
      return "assessing";
    case "MANEUVER_SEARCH_STARTED":
    case "MANEUVER_CANDIDATE_FOUND":
    case "MANEUVER_SELECTED":
    case "MANEUVER_NOT_POSSIBLE":
      return "searching_maneuver";
    case "POST_MANEUVER_VERIFIED":
    case "MISSION_STATE":
      return "verifying";
    case "SCENARIO_COMPLETE":
      return "complete";
    case "SCENARIO_FAILED":
      return "error";
    default:
      return null;
  }
}

/* ---- result readiness ----
 * The backend emits SCENARIO_COMPLETE from inside the run, just before the finished result is
 * registered, so GET /runs/{id} can still answer with a RunStatus. That "not ready" answer is
 * retried a bounded number of times; real HTTP errors and failed runs are not retried.
 */

const RESULT_RETRY_DELAYS_MS = [150, 300, 600, 1000, 1500]; // 6 attempts, <= 3.55 s of waiting

/* A dropped event stream says nothing about the run, which keeps executing on the backend.
   Polling covers a long run (~2 min) before the UI gives up and calls it an error. */
const RECOVERY_RETRY_DELAYS_MS = Array<number>(60).fill(2000); // 61 attempts, <= 120 s

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchResultWhenReady(
  runId: string,
  delaysMs: number[] = RESULT_RETRY_DELAYS_MS,
): Promise<CompetitionRunResult> {
  for (let attempt = 0; ; attempt++) {
    const payload: CompetitionRunResult | RunStatus = await fetchResult(runId); // ApiError propagates
    if (isRunResult(payload)) return payload;
    if (payload.status === "failed") {
      throw new Error(payload.error ?? `Run failed${payload.stage ? ` during ${payload.stage}` : ""}`);
    }
    if (attempt >= delaysMs.length) {
      throw new Error(`Run result not available after ${attempt + 1} attempts`);
    }
    await sleep(delaysMs[attempt]);
  }
}

/* The stage never moves backwards. The backend emits in order, but a reconnect replay or a
   buffered event delivered after SCENARIO_COMPLETE must not drag the chip back to SCREENING. */
const STAGE_RANK: Record<RunStage, number> = {
  idle: 0,
  submitting: 1,
  ingesting: 2,
  propagating: 3,
  screening: 4,
  assessing: 5,
  searching_maneuver: 6,
  verifying: 7,
  complete: 8,
  error: 9,
};

function advanceStage(current: RunStage, next: RunStage | null): RunStage {
  if (!next) return current;
  return STAGE_RANK[next] > STAGE_RANK[current] ? next : current;
}

/* The backend's own detail is always the most accurate part of the message — a 404 from
   POST /competition/run means "tracked object not in the loaded data", not "run not found" —
   so the detail is shown verbatim and only the category is added. */
const STATUS_CATEGORY: Record<number, string> = {
  404: "Not found",
  409: "Backend not ready",
  422: "Invalid configuration",
  502: "Public data source unavailable",
};

function describeError(e: unknown): string {
  if (e instanceof ApiError) {
    const category = STATUS_CATEGORY[e.status];
    return category ? `${category} (${e.status}): ${e.detail}` : `${e.status}: ${e.detail}`;
  }
  if (e instanceof TypeError) return "Backend unreachable — is it running on the configured API URL?";
  return e instanceof Error ? e.message : "Unknown error";
}

/* ---- hook ---- */

export function useMissionRun() {
  const [state, setState] = useState<MissionRunState>(INITIAL);
  const esRef = useRef<{ close: () => void } | null>(null);
  const mountedRef = useRef(true);
  /** The run the UI currently owns; a late response from an older run is discarded. */
  const runIdRef = useRef<string | null>(null);
  /** Guarantees exactly one result fetch per run (React StrictMode re-runs effects). */
  const resultFetchRef = useRef<string | null>(null);
  /** SSE replays history after a reconnect; seq is monotonic per run. */
  const seenSeqRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      esRef.current?.close();
      esRef.current = null;
    };
  }, []);

  const closeStream = useCallback(() => {
    esRef.current?.close();
    esRef.current = null;
  }, []);

  const resetRefs = useCallback(() => {
    runIdRef.current = null;
    resultFetchRef.current = null;
    seenSeqRef.current = new Set();
  }, []);

  const reset = useCallback(() => {
    closeStream();
    resetRefs();
    setState(INITIAL);
  }, [closeStream, resetRefs]);

  /* Result + scene are fetched here — never inside a state updater. Runs once per run, either
     after SCENARIO_COMPLETE or, when the event stream dropped, by polling until the backend
     has the finished result. */
  useEffect(() => {
    const runId = state.runId;
    const completed = state.stage === "complete";
    if ((!completed && !state.recovering) || !runId || resultFetchRef.current === runId) return;
    resultFetchRef.current = runId;
    setState((s) => (s.runId === runId ? { ...s, resultPending: true } : s));

    void (async () => {
      try {
        const result = await fetchResultWhenReady(
          runId,
          completed ? RESULT_RETRY_DELAYS_MS : RECOVERY_RETRY_DELAYS_MS,
        );
        if (!mountedRef.current || runIdRef.current !== runId) return;

        let scene: SceneData | null = null;
        const sceneUrl = result.visualization?.scene_url;
        if (sceneUrl) {
          try {
            scene = await fetchScene(sceneUrl);
          } catch {
            /* scene is optional — the panels still work without it */
          }
        }
        if (!mountedRef.current || runIdRef.current !== runId) return;
        setState((s) =>
          s.runId === runId
            ? {
                ...s,
                result,
                scene,
                resultPending: false,
                recovering: false,
                // A recovered run really did complete; the lost-stream error no longer applies.
                stage: advanceStage(s.stage, "complete"),
                error: null,
              }
            : s,
        );
      } catch (e) {
        if (!mountedRef.current || runIdRef.current !== runId) return;
        setState((s) =>
          s.runId === runId
            ? {
                ...s,
                resultPending: false,
                recovering: false,
                stage: "error",
                error: describeError(e),
              }
            : s,
        );
      }
    })();
  }, [state.stage, state.runId, state.recovering]);

  const startRun = useCallback(
    async (config: CompetitionRunConfig) => {
      closeStream();
      resetRefs();
      setState({ ...INITIAL, stage: "submitting" });

      try {
        const runStatus = await apiStartRun(config);
        if (!mountedRef.current) return;

        const runId = runStatus.run_id;
        runIdRef.current = runId;
        setState((s) => ({ ...s, runId, stage: "ingesting" }));

        const { close } = openStream(
          runId,
          (event: SSEEvent) => {
            if (!mountedRef.current || runIdRef.current !== runId) return;
            // A reconnect replays the run's history; seq is monotonic, so drop what we already have.
            if (seenSeqRef.current.has(event.seq)) return;
            seenSeqRef.current.add(event.seq);

            if (event.type === "SCENARIO_FAILED" || event.type === "SCENARIO_COMPLETE") {
              closeStream();
            }

            setState((prev) => {
              const events = [...prev.events, event];
              if (event.type === "SCENARIO_FAILED") {
                const payload = event.payload as { error?: string };
                return { ...prev, events, stage: "error", error: payload.error ?? "Scenario failed" };
              }
              return { ...prev, events, stage: advanceStage(prev.stage, stageFromEventType(event.type)) };
            });
          },
          (err: Event) => {
            if (!mountedRef.current || runIdRef.current !== runId) return;
            // EventSource reconnects on its own; only a CLOSED socket is terminal.
            const es = err.target as EventSource | null;
            if (es?.readyState !== EventSource.CLOSED) return;
            closeStream();
            // Losing the stream says nothing about the run: the backend keeps executing it.
            // Poll for the finished result instead of failing a run that may well succeed.
            setState((prev) =>
              prev.stage === "complete" || prev.stage === "error"
                ? prev
                : { ...prev, recovering: true },
            );
          },
        );
        esRef.current = { close };
      } catch (e) {
        if (!mountedRef.current) return;
        setState((s) => ({ ...s, stage: "error", error: describeError(e) }));
      }
    },
    [closeStream, resetRefs],
  );

  return { state, startRun, reset };
}
