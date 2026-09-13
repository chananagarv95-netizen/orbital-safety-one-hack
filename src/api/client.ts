/**
 * Orbital-safety backend API client.
 * Uses native fetch / EventSource — no HTTP library.
 *
 * Types mirror the frozen backend contract (CompetitionRunResult and the scene payload).
 * The backend is authoritative: nothing here computes or reinterprets orbital data.
 */

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

/* ---- enums (exactly the backend's values) ---- */

export type RiskLevel = "LOW" | "WATCH" | "ELEVATED" | "CRITICAL";
export type MissionState = "SAFE" | "WATCH" | "ELEVATED" | "CRITICAL";
export type VerificationStatus =
  | "VERIFIED_SAFE"
  | "IMPROVED_BELOW_TARGET"
  | "NEW_CONJUNCTION_INTRODUCED"
  | "NOT_IMPROVED"
  | "FAILED";
export type DecisionAction =
  | "NO_EVENT_FOUND"
  | "MONITOR"
  | "NOT_ASSESSED"
  | "NO_MANEUVER_POSSIBLE"
  | "MANEUVER_INSUFFICIENT"
  | "MANEUVER_RECOMMENDED";
export type Provenance = "PUBLIC_TLE" | "USER_SUPPLIED" | "SYNTHETIC";
export type SourceKind = "CELESTRAK_GROUP" | "CELESTRAK_CATNR" | "INLINE_TLE_TEXT" | "INLINE_OBJECTS";

/* ---- request ---- */

export interface SourceSpec {
  group?: string;
  catnr?: string;
  max_cache_age_h?: number;
  allow_stale_cache?: boolean;
}

export interface CompetitionRunConfig {
  tracked_object_id: string;
  sources: SourceSpec[];
  /** Element sets supplied directly — the backend's offline fallback / user-upload path. */
  tle_text?: string;
  duration_h?: number;
  step_s?: number;
  screening_radius_km?: number;
  tracked_object_maneuverable?: boolean;
  run_maneuver_search?: boolean;
  label?: string;
}

export interface RunStatus {
  run_id: string;
  kind: string;
  status: "running" | "complete" | "failed";
  stage: string | null;
  error?: string | null;
  error_type?: string | null;
  finished_utc?: string | null;
}

/* ---- result sections ---- */

export interface SourceRecord {
  kind: SourceKind;
  descriptor: string;
  provenance: Provenance;
  source_url?: string | null;
  retrieved_utc?: string | null;
  from_cache?: boolean | null;
  stale_cache_used: boolean;
  fetch_error?: string | null;
  accepted_count: number;
  rejected_count: number;
}

export interface DataProvenance {
  sources: SourceRecord[];
  provenance_kinds: Provenance[];
  data_label: string;
  live_download_used: boolean;
  cached_data_used: boolean;
  stale_cache_used: boolean;
  analysis_time_utc: string;
  horizon_start_utc: string;
  horizon_end_utc: string;
  duration_h: number;
  step_s: number;
  screening_radius_km: number;
  object_count: number;
  rejected_count: number;
  stale_element_set_count: number;
  min_tle_age_days?: number | null;
  median_tle_age_days?: number | null;
  max_tle_age_days?: number | null;
}

export interface TrackedObjectSummary {
  object_id: string;
  name: string;
  object_type: string;
  provenance: Provenance;
  source: string;
  epoch_utc: string;
  tle_age_days: number;
  maneuverable: boolean;
  stale_elements: boolean;
  regime?: string | null;
  period_min?: number | null;
  perigee_altitude_km?: number | null;
  apogee_altitude_km?: number | null;
  inclination_deg?: number | null;
}

export interface CatalogSummary {
  object_count: number;
  rejected_count: number;
  propagation_failure_count: number;
  screened_pair_count: number;
  pairs_after_shell_filter_count: number;
  pairs_after_gap_gate_count: number;
  candidate_minima_count: number;
  event_count: number;
  boundary_event_count: number;
  events_by_level: Record<string, number>;
  screening_radius_km: number;
}

export interface EventCandidateView {
  event_id: string;
  rank: number;
  secondary_id: string;
  secondary_name: string;
  risk_level: RiskLevel;
  risk_score: number;
  priority_score: number;
  pc_used: number;
  miss_distance_km: number;
  relative_speed_km_s: number;
  time_to_tca_s: number;
  tca_utc: string;
  confidence: number;
  confidence_level: string;
  level_robust: boolean;
  excluded_reason?: string | null;
}

export interface EventSelection {
  selected_event_id: string | null;
  reason: string;
  ranking_factors: string[];
  required_lead_time_s: number;
  eligible_count: number;
  excluded_count: number;
  considered: EventCandidateView[];
}

export interface ConjunctionSummary {
  event_id: string;
  primary_id: string;
  secondary_id: string;
  secondary_name: string;
  secondary_type: string;
  tca_utc: string;
  time_to_tca_s: number;
  miss_distance_km: number;
  relative_speed_km_s: number;
  radial_separation_km: number;
  along_track_separation_km: number;
  cross_track_separation_km: number;
  approach_angle_deg: number;
  encounter_class: string;
  detection_method: string;
  refinement_converged: boolean;
  at_window_boundary: boolean;
}

export interface RiskFactor {
  name: string;
  role: string;
  value: number;
  /** Integer 0-10, ready for a bar: width = bar / 10. */
  bar: number;
  raw_value: number;
  raw_unit: string;
  statement: string;
}

export interface RiskSummary {
  model_version: string;
  risk_score: number;
  risk_level: RiskLevel;
  priority_score: number;
  confidence: number;
  confidence_level: string;
  pc_used: number;
  pc_basis: string;
  pc_assumed_covariance: number;
  likelihood: number;
  severity: number;
  urgency: number;
  level_robust: boolean;
  level_by_covariance_scale: Record<string, RiskLevel>;
  factors: RiskFactor[];
  explanation: string[];
  caveats: string[];
}

export interface UncertaintySummary {
  model: string;
  basis: string;
  encounter_plane_sigma_major_km: number;
  encounter_plane_sigma_minor_km: number;
  mahalanobis_miss: number;
  hard_body_radius_m: number;
  pc_assumed_covariance: number;
  pc_max_over_covariance_scale: number;
  dilution_region: boolean;
  short_encounter_valid: boolean;
  primary_tle_age_days: number;
  secondary_tle_age_days: number;
}

export interface ManeuverCost {
  delta_v_m_s: number;
  propellant_kg: number;
  burn_duration_s: number;
}

export interface FeasibilityCheck {
  name: string;
  passed: boolean;
  blocking: boolean;
  detail: string;
}

export interface ManeuverCandidate {
  id: string;
  target_object_id: string;
  maneuver_time_utc: string;
  lead_time_s: number;
  lead_time_rev: number;
  direction: string;
  delta_v_magnitude_m_s: number;
  predicted_tca_utc?: string | null;
  predicted_miss_distance_km?: number | null;
  predicted_pc?: number | null;
  predicted_risk_score?: number | null;
  predicted_risk_level?: RiskLevel | null;
  risk_reduction_points?: number | null;
  meets_target: boolean;
  feasible: boolean;
  feasibility: FeasibilityCheck[];
  cost: ManeuverCost;
  rank?: number | null;
  explanation: string[];
  label: string;
  model_fidelity: string;
}

export interface ManeuverSummary {
  search_id: string;
  maneuvering_object_id: string | null;
  maneuvering_object_rationale: string[];
  objective: string;
  target: Record<string, number>;
  evaluated_count: number;
  candidate_count: number;
  feasible_count: number;
  meeting_target_count: number;
  compute_time_s: number;
  selected: ManeuverCandidate | null;
  top_candidates: ManeuverCandidate[];
  selection_rationale: string[];
}

export interface VerificationCheck {
  name: string;
  passed: boolean;
  detail: string;
}

export interface RiskReduction {
  risk_score_before: number;
  risk_score_after: number;
  risk_score_delta: number;
  pc_before: number;
  pc_after: number;
  pc_reduction_factor?: number | null;
}

export type RobustnessLevel = "LOW" | "MEDIUM" | "HIGH";
export type PerturbationKind =
  | "NOMINAL"
  | "DELTA_V_MAGNITUDE"
  | "BURN_TIMING"
  | "BURN_DIRECTION";

/** One bounded stress case. A SIMULATION scenario, not a measured error. */
export interface RobustnessScenario {
  id: string;
  kind: PerturbationKind;
  label: string;
  magnitude: number;
  unit: string;
  delta_v_magnitude_m_s?: number | null;
  maneuver_time_utc?: string | null;
  direction_offset_deg?: number | null;
  post_miss_distance_km?: number | null;
  post_pc_used?: number | null;
  post_risk_level?: RiskLevel | null;
  verification_status?: VerificationStatus | null;
  target_met: boolean;
  new_event_count: number;
  passed: boolean;
  /** False when the model could not evaluate it — never a fabricated result. */
  supported: boolean;
  failure_reason?: string | null;
}

export interface CandidateRobustness {
  candidate_id: string;
  direction: string;
  delta_v_magnitude_m_s: number;
  propellant_kg?: number | null;
  nominal_miss_distance_km?: number | null;
  worst_case_miss_distance_km?: number | null;
  robustness_score: number;
  robustness_level: RobustnessLevel;
  scenarios_passed: number;
  scenarios_failed: number;
  new_conjunction_scenarios: number;
  verification_status?: VerificationStatus | null;
  selected: boolean;
  note: string;
}

export interface RobustnessSummary {
  report_id: string;
  model: string;
  scenario_count: number;
  passed_count: number;
  failed_count: number;
  unsupported_count: number;
  nominal_miss_distance_km?: number | null;
  worst_case_miss_distance_km?: number | null;
  worst_case_scenario_id?: string | null;
  min_miss_distance_km?: number | null;
  new_conjunction_scenarios: number;
  target_min_miss_km: number;
  robustness_score: number;
  robustness_level: RobustnessLevel;
  robustness_verified: boolean;
  reason: string;
  scenarios: RobustnessScenario[];
  candidates: CandidateRobustness[];
  challenges: string[];
  scoring_note: string;
  limitations: string[];
}

export interface SafetyCertificate {
  title: string;
  run_id: string;
  tracked_object_id: string;
  event_id?: string | null;
  data_label: string;
  provenance_kinds: Provenance[];
  conjunction_summary?: string | null;
  risk_level?: RiskLevel | null;
  selected_maneuver_id?: string | null;
  delta_v_m_s?: number | null;
  nominal_verification?: VerificationStatus | null;
  counterfactual_available: boolean;
  catalog_rescreen_passed?: boolean | null;
  robustness_verified: boolean;
  robustness_level?: RobustnessLevel | null;
  safe_label_allowed: boolean;
  decision_action: DecisionAction;
  decision_reason: string;
  evidence_chain: string[];
  limitations: string[];
}

export interface VerificationSummary {
  result_id: string;
  verification_status: VerificationStatus;
  safe: boolean;
  checks: VerificationCheck[];
  passed_check_count: number;
  failed_check_names: string[];
  risk_reduction?: RiskReduction | null;
  miss_distance_increase_km?: number | null;
  delta_v_cost_m_s: number;
  prediction_consistency_km?: number | null;
  dynamics_sensitivity?: Record<string, number> | null;
  new_event_count: number;
  new_event_ids: string[];
  post_horizon_worst_level?: RiskLevel | null;
  post_horizon_event_count: number;
  catalog_rescreen_statement: string;
  explanation: string[];
}

export interface ConjunctionSnapshot {
  tca_utc: string;
  miss_distance_km: number;
  relative_speed_km_s: number;
  radial_separation_km: number;
  probability_assumed_covariance: number;
  pc_used: number;
  risk_score: number;
  risk_level: RiskLevel;
}

export interface Counterfactual {
  event_id: string;
  do_nothing: ConjunctionSnapshot;
  with_maneuver: ConjunctionSnapshot | null;
  maneuver_id: string | null;
  verification_status: VerificationStatus | null;
  safe: boolean;
}

export interface MissionSafety {
  object_id: string;
  state: MissionState;
  driving_event_id: string | null;
  events_by_level: Record<string, number>;
  rationale: string[];
  verified_maneuver_id?: string | null;
}

export interface MissionSection {
  object_id: string;
  before: MissionSafety;
  after: MissionSafety;
  changed: boolean;
}

export interface RunDecision {
  action: DecisionAction;
  /** The ONLY source of a SAFE label. */
  safe_label_allowed: boolean;
  statement: string;
}

export interface RunSummary {
  run_id: string;
  label: string;
  stage: string;
  status: string;
  tracked_object_id: string;
  started_utc: string;
  completed_utc?: string | null;
  stage_timings_s: Record<string, number>;
  decision: RunDecision;
  notes: string[];
  disclaimers: string[];
}

export interface Narrative {
  kind: string;
  source: string;
  headline: string;
  body: string[];
  grounded: boolean;
  note?: string | null;
}

export interface TimelineRef {
  run_id: string;
  event_count: number;
  timeline_url: string;
  stream_url: string;
}

export interface VisualizationRef {
  available: boolean;
  event_id: string | null;
  result_id: string | null;
  scene_url: string | null;
  frame: string;
  render_hint: string;
}

/* ---- orbital externality (second decision layer) ---- */

export type GlobalClassification =
  | "LOCAL_WIN_GLOBAL_WIN"
  | "LOCAL_WIN_GLOBAL_NEUTRAL"
  | "LOCAL_WIN_GLOBAL_LOSS"
  | "FRAGILE_WIN"
  | "REJECT";
export type SafetyDebtLevel = "LOW" | "MODERATE" | "HIGH";
export type EnvironmentalImpactStatus = "EVALUATED" | "NOT_EVALUATED";

export interface EnvironmentEventRef {
  event_id: string;
  other_object_id: string;
  other_object_name: string;
  tca_utc: string;
  miss_distance_km: number;
  risk_score: number;
  risk_level: RiskLevel;
}

export interface EnvironmentBaseline {
  maneuvering_object_id: string;
  relevant_objects: number;
  relevant_pairs: number;
  horizon_h: number;
  screening_radius_km: number;
  primary_event_id: string;
  environment_events: EnvironmentEventRef[];
  /** Sum of risk-v1 scores: a simulation-derived relative burden, NOT a probability. */
  environment_risk_burden: number;
  primary_risk_score: number;
}

export interface CandidateExternality {
  candidate_id: string;
  /** Addresses this candidate's already-computed post-burn geometry. */
  result_id: string;
  delta_v_m_s: number;
  direction: string;
  verification_status: VerificationStatus;
  verified_safe: boolean;
  primary_risk_before: number;
  primary_risk_after?: number | null;
  primary_safety_gain: number;
  primary_miss_before_km: number;
  primary_miss_after_km?: number | null;
  environment_risk_before: number;
  environment_risk_after: number;
  environmental_risk_delta: number;
  environmental_risk_delta_pct?: number | null;
  new_conjunctions: EnvironmentEventRef[];
  resolved_conjunctions: EnvironmentEventRef[];
  new_conjunction_count: number;
  resolved_conjunction_count: number;
  new_high_risk_count: number;
  resolved_high_risk_count: number;
  robustness_score?: number | null;
  robustness_penalty?: number | null;
  safety_debt?: number | null;
  safety_debt_level?: SafetyDebtLevel | null;
  /** Relative comparison score between candidates. Never a probability. */
  global_safety_benefit?: number | null;
  classification: GlobalClassification;
  recommendation: string;
  explanation: string[];
}

export interface EnvironmentalImpactReport {
  id: string;
  event_id: string;
  status: EnvironmentalImpactStatus;
  model: string;
  baseline: EnvironmentBaseline | null;
  candidates: CandidateExternality[];
  selected_candidate_id?: string | null;
  best_candidate_id?: string | null;
  disagrees_with_selection: boolean;
  reason: string;
  unavailable_reason?: string | null;
  compute_time_s: number;
  scoring_note: string;
  limitations: string[];
}

export interface CompetitionRunResult {
  run: RunSummary;
  data: DataProvenance;
  tracked_object: TrackedObjectSummary;
  catalog: CatalogSummary;
  selection: EventSelection;
  conjunction: ConjunctionSummary | null;
  risk: RiskSummary | null;
  uncertainty: UncertaintySummary | null;
  maneuver: ManeuverSummary | null;
  verification: VerificationSummary | null;
  robustness?: RobustnessSummary | null;
  environmental_impact?: EnvironmentalImpactReport | null;
  certificate?: SafetyCertificate | null;
  mission: MissionSection;
  counterfactual: Counterfactual | null;
  explanation: { conjunction: Narrative | null; maneuver: Narrative | null };
  timeline: TimelineRef;
  visualization: VisualizationRef;
}

/* ---- scene payload (GET visualization.scene_url) ---- */

/** Backend emits null for non-finite samples; callers must filter. */
export type MaybeVec3 = (number | null)[];

export interface SceneTrack {
  object_id: string;
  t_utc: string[];
  position_teme_km: MaybeVec3[];
  velocity_teme_km_s?: MaybeVec3[];
  gmst_rad?: (number | null)[];
  altitude_km?: (number | null)[];
  sgp4_error_code?: number[];
}

export interface SceneEncounter {
  tca_utc: string;
  primary_position_teme_km: MaybeVec3;
  secondary_position_teme_km: MaybeVec3;
  relative_velocity_teme_km_s: MaybeVec3;
  miss_distance_km: number;
  sigma_ellipse_km: { major: number; minor: number; orientation_deg: number };
  hard_body_radius_m: number;
  risk_level: RiskLevel;
}

export interface SceneManeuver {
  result_id: string;
  object_id: string;
  burn_time_utc: string;
  burn_position_teme_km: MaybeVec3;
  delta_v_teme_m_s: number[];
  direction: string;
  delta_v_m_s: number;
  verification_status: VerificationStatus;
  safe: boolean;
  post_tca_utc?: string | null;
  post_miss_distance_km?: number | null;
}

export interface SceneCorridor {
  k_sigma: number;
  model: string;
  radial_axis_km: MaybeVec3[];
  normal_axis_km: MaybeVec3[];
  along_track_sigma_km: (number | null)[];
}

/** One screened encounter of the maneuvering object, placed in TEME for the 3-D view. */
export interface SceneEnvironmentMarker {
  object_id: string;
  name: string;
  tca_utc: string;
  position_teme_km: number[];
  miss_distance_km: number;
  risk_level: RiskLevel;
  risk_score: number;
}

/** Neighbourhood consequences of ONE candidate. Never a probability field. */
export interface SceneEnvironment {
  candidate_id: string;
  result_id: string;
  new: SceneEnvironmentMarker[];
  resolved: SceneEnvironmentMarker[];
  kept: SceneEnvironmentMarker[];
  environmental_risk_delta: number;
  classification: GlobalClassification;
  note: string;
}

export interface SceneData {
  frame: string;
  render_hint: string;
  event_id: string;
  tracks: Record<string, SceneTrack>;
  corridors: Record<string, SceneCorridor>;
  encounter: SceneEncounter;
  maneuver: SceneManeuver | null;
  environment?: SceneEnvironment | null;
  period_s?: number | null;
}

/* ---- SSE ---- */

export interface SSEEvent {
  id: string;
  run_id: string;
  seq: number;
  type: string;
  emitted_utc: string;
  sim_time_utc?: string | null;
  elapsed_s: number;
  payload: Record<string, unknown>;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public detail: string,
  ) {
    super(`API ${status}: ${detail}`);
    this.name = "ApiError";
  }
}

/* ---- helpers ---- */

/** FastAPI validation errors arrive as `detail: [{loc, msg}, ...]`, not a string. */
interface ValidationDetail {
  loc?: (string | number)[];
  msg?: string;
}

function readDetail(body: unknown, fallback: string): string {
  if (typeof body !== "object" || body === null) return fallback;
  const { detail, error } = body as { detail?: unknown; error?: unknown };
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    const lines = (detail as ValidationDetail[])
      .map((d) => {
        // Drop the "body"/"config" prefix — the field path is what the operator needs.
        const field = (d.loc ?? []).filter((p) => p !== "body" && p !== "config").join(".");
        return field ? `${field}: ${d.msg ?? "invalid"}` : (d.msg ?? "invalid");
      })
      .filter(Boolean);
    if (lines.length > 0) return lines.join("; ");
  }
  if (typeof error === "string") return error;
  return fallback;
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, init);
  if (!res.ok) {
    let detail = res.statusText;
    try {
      detail = readDetail(await res.json(), res.statusText);
    } catch {
      /* body not JSON */
    }
    throw new ApiError(res.status, detail);
  }
  return res.json() as Promise<T>;
}

/** GET /runs/{id} answers with a RunStatus until the finished result is registered. */
export function isRunResult(payload: CompetitionRunResult | RunStatus): payload is CompetitionRunResult {
  return "run" in payload && payload.run != null;
}

/* ---- API operations ---- */

/** GET /health — what the engine reports about itself. */
export interface BackendHealth {
  status: string;
  version: string;
  uptime_s: number;
  sgp4_accelerated: boolean;
  catalog_object_count: number;
  llm_provider: string;
}

export async function healthCheck(): Promise<BackendHealth> {
  return apiFetch("/health");
}

/** GET /runs — analysis history the engine has kept for this process. */
export interface RunListItem {
  run_id: string;
  kind: string;
  status: "running" | "complete" | "failed";
  stage: string | null;
  scenario_name: string | null;
  started_utc: string | null;
  finished_utc: string | null;
  error: string | null;
  error_type: string | null;
}

export async function fetchRuns(): Promise<RunListItem[]> {
  return apiFetch("/runs");
}

/** GET /telemetry — counters, gauges and timers the engine accumulated. */
export interface TelemetrySnapshot {
  metrics: {
    counters: Record<string, number>;
    gauges: Record<string, number>;
    timers: Record<string, { count: number; total_s: number; max_s: number; last_s: number; mean_s: number }>;
  };
}

export async function fetchTelemetry(): Promise<TelemetrySnapshot> {
  return apiFetch("/telemetry");
}

/** GET /config — the engine settings a run uses unless overridden. */
export interface EngineConfig {
  propagation: Record<string, number>;
  screening: Record<string, number>;
  uncertainty: Record<string, unknown>;
  risk: Record<string, unknown>;
  maneuver?: Record<string, unknown>;
  [section: string]: unknown;
}

export async function fetchEngineConfig(): Promise<EngineConfig> {
  return apiFetch("/config");
}

/** POST /competition/run { background: true } → RunStatus with run_id */
export async function startRun(config: CompetitionRunConfig): Promise<RunStatus> {
  return apiFetch<RunStatus>("/competition/run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ config, background: true }),
  });
}

/** GET /runs/{run_id} → the finished result, or a RunStatus while it is still running. */
export async function fetchResult(runId: string): Promise<CompetitionRunResult | RunStatus> {
  return apiFetch(`/runs/${encodeURIComponent(runId)}`);
}

/**
 * Scene URL for one maneuver candidate.
 *
 * Same endpoint the run-level scene uses; only `result_id` differs. The backend
 * already integrated that candidate's post-burn trajectory during verification,
 * so this addresses existing geometry rather than asking for new work.
 */
export function candidateSceneUrl(runId: string, eventId: string, resultId: string): string {
  return `/events/${encodeURIComponent(eventId)}/scene?run_id=${encodeURIComponent(runId)}&result_id=${encodeURIComponent(resultId)}`;
}

/** GET the scene payload using visualization.scene_url from the result (a relative path). */
export async function fetchScene(sceneUrl: string): Promise<SceneData> {
  return apiFetch(sceneUrl);
}

/** SSE: GET /runs/{run_id}/stream. Returns EventSource + close(). */
export function openStream(
  runId: string,
  onEvent: (event: SSEEvent) => void,
  onError: (err: Event) => void,
): { es: EventSource; close: () => void } {
  const url = `${API}/runs/${encodeURIComponent(runId)}/stream`;
  const es = new EventSource(url);

  const EVENT_TYPES = [
    "RUN_STARTED", "ORBIT_LOADED", "OBJECT_REJECTED",
    "PROPAGATION_STARTED", "PROPAGATION_COMPLETE", "PROPAGATION_FAILURE",
    "CONJUNCTION_SCREEN_STARTED", "CONJUNCTION_DETECTED",
    "TCA_REFINED", "RISK_EVALUATED",
    "MANEUVER_SEARCH_STARTED", "MANEUVER_CANDIDATE_FOUND",
    "MANEUVER_SELECTED", "MANEUVER_NOT_POSSIBLE",
    "POST_MANEUVER_VERIFIED", "ROBUSTNESS_EVALUATED",
    "ENVIRONMENTAL_BASELINE_COMPUTED", "MANEUVER_ENVIRONMENT_EVALUATED", "GLOBAL_SAFETY_DECISION",
    "MISSION_STATE",
    "SCENARIO_COMPLETE", "SCENARIO_FAILED",
  ] as const;

  for (const type of EVENT_TYPES) {
    es.addEventListener(type, (e) => {
      try {
        const parsed: SSEEvent = JSON.parse((e as MessageEvent).data);
        onEvent(parsed);
      } catch {
        /* malformed event — skip */
      }
    });
  }

  es.onerror = onError;
  return { es, close: () => es.close() };
}
