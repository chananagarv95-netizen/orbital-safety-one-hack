"use client";

/**
 * Operations — what the analysis engine is, what it has done, and how it is
 * configured.
 *
 * Every figure on this page is read from the engine's own reporting endpoints
 * (/health, /telemetry, /runs, /config). Nothing is synthesised and nothing is
 * held over from a previous session: if the engine is unreachable, the page
 * says so and shows no numbers at all.
 *
 * This page deliberately does NOT compute orbital results. It reports on the
 * system; Mission Control is where analyses are run.
 */

import Link from "next/link";
import {
  Activity,
  RefreshCw,
  ServerCrash,
  Radar,
  Gauge,
  Settings2,
  History,
  AlertTriangle,
  ArrowRight,
} from "lucide-react";
import { useOperations } from "@/hooks/useOperations";
import { AUTHORITY_NOTE } from "@/lib/brand";
import type { RunListItem } from "@/api/client";

export default function OperationsPage() {
  const { health, telemetry, runs, config, loaded, offline, refresh } = useOperations();

  const counters = telemetry?.metrics.counters ?? {};
  const timers = telemetry?.metrics.timers ?? {};

  return (
    <div className="max-w-[1720px] mx-auto px-4 sm:px-6 lg:px-8 py-7">
      {/* ---------------- header ---------------- */}
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="os-label mb-1.5">OPERATIONS</div>
          <h1 className="font-orbitron text-2xl text-star-white">Analysis Engine Status</h1>
          <p className="mt-1.5 text-[13px] text-star-white/50 max-w-2xl">
            Live reporting from the orbital-safety backend. Screening statistics, stage timings,
            engine configuration and analysis history — all read from the engine itself.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={refresh}
            className="flex items-center gap-1.5 px-3 py-2 rounded-md border border-white/10 text-[10px] font-mono tracking-widest text-star-white/60 hover:text-star-white hover:border-white/25 transition-colors"
          >
            <RefreshCw size={12} /> REFRESH
          </button>
          <Link
            href="/mission-control"
            className="flex items-center gap-1.5 px-3 py-2 rounded-md bg-orbit-cyan/12 border border-orbit-cyan/35 text-[10px] font-mono tracking-widest text-orbit-cyan hover:bg-orbit-cyan/20 transition-colors"
          >
            <Radar size={12} /> RUN AN ANALYSIS <ArrowRight size={11} />
          </Link>
        </div>
      </header>

      {/* ---------------- offline ---------------- */}
      {loaded && offline && (
        <div className="os-panel p-8 text-center">
          <ServerCrash size={30} className="mx-auto mb-3 text-alert-red/70" />
          <h2 className="font-orbitron text-base text-alert-red mb-2">ANALYSIS ENGINE UNREACHABLE</h2>
          <p className="text-[13px] text-star-white/55 max-w-lg mx-auto leading-relaxed">
            No figures are shown because none could be read. Start the backend and refresh — this
            page never displays cached or placeholder values.
          </p>
          <code className="mt-4 inline-block px-3 py-2 rounded-md bg-void/70 border border-white/10 text-[11px] font-mono text-star-white/60">
            uvicorn orbital_safety.api.app:app --port 8000
          </code>
        </div>
      )}

      {!loaded && <div className="os-label py-16 text-center">READING ENGINE STATUS…</div>}

      {loaded && !offline && (
        <div className="space-y-5">
          {/* ---------------- engine ---------------- */}
          <section className="grid grid-cols-2 lg:grid-cols-5 gap-px bg-white/[0.06] rounded-xl overflow-hidden">
            <Metric
              label="ENGINE"
              value={health ? "ONLINE" : "—"}
              sub={health ? `v${health.version}` : ""}
              tone="good"
              live
            />
            <Metric
              label="UPTIME"
              value={health ? formatUptime(health.uptime_s) : "—"}
              sub="this process"
            />
            <Metric
              label="OBJECTS RESIDENT"
              value={health ? String(health.catalog_object_count) : "—"}
              sub="loaded in the workspace"
            />
            <Metric
              label="SGP4"
              value={health?.sgp4_accelerated ? "VECTORISED" : health ? "SCALAR" : "—"}
              sub="propagator mode"
            />
            <Metric
              label="NARRATIVE"
              value={health ? health.llm_provider.toUpperCase() : "—"}
              sub={
                health?.llm_provider === "template"
                  ? "deterministic generator"
                  : "language model"
              }
            />
          </section>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
            {/* ---------------- screening statistics ---------------- */}
            <section className="os-panel p-5 xl:col-span-2">
              <PanelHead icon={<Gauge size={13} />} title="CUMULATIVE WORK" hint="since engine start" />
              {Object.keys(counters).length === 0 ? (
                <Empty>No work recorded yet. Run an analysis to populate these counters.</Empty>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-3">
                  <Counter label="OBJECTS LOADED" v={counters["objects.loaded"]} />
                  <Counter label="PROPAGATION STATES" v={counters["propagation.state_evaluations"]} />
                  <Counter label="PAIRS SCREENED" v={counters["screening.pair_evaluations"]} />
                  <Counter label="CANDIDATE MINIMA" v={counters["screening.candidate_minima"]} />
                  <Counter label="CONJUNCTIONS FOUND" v={counters["screening.events"]} />
                  <Counter label="MANEUVERS EVALUATED" v={counters["maneuver.candidates_evaluated"]} />
                  <Counter
                    label="VERIFIED SAFE"
                    v={counters["verification.verified_safe"]}
                    tone="good"
                  />
                  <Counter
                    label="CLIENT ERRORS (4XX)"
                    v={sumPrefix(counters, "api.errors.4")}
                    tone={sumPrefix(counters, "api.errors.4") > 0 ? "warn" : undefined}
                  />
                  <Counter
                    label="UPSTREAM ERRORS (5XX)"
                    v={sumPrefix(counters, "api.errors.5")}
                    tone={sumPrefix(counters, "api.errors.5") > 0 ? "warn" : undefined}
                  />
                </div>
              )}
            </section>

            {/* ---------------- data policy ---------------- */}
            <section className="os-panel p-5">
              <PanelHead icon={<Settings2 size={13} />} title="ENGINE CONFIGURATION" hint="defaults" />
              {!config ? (
                <Empty>Configuration not available.</Empty>
              ) : (
                <dl className="space-y-2.5">
                  <Row
                    k="Screening radius"
                    v={`${num(config.screening?.screening_radius_km)} km`}
                  />
                  <Row k="Coarse step" v={`${num(config.screening?.coarse_step_s)} s`} />
                  <Row
                    k="TCA tolerance"
                    v={`${num(config.screening?.tca_tolerance_s, 4)} s`}
                  />
                  <Row
                    k="Elements flagged stale"
                    v={`> ${num(config.propagation?.stale_tle_age_days)} days`}
                  />
                  <Row
                    k="Elements rejected"
                    v={`> ${num(config.propagation?.max_tle_age_days)} days`}
                  />
                  <Row
                    k="Uncertainty model"
                    v={String(
                      (config.uncertainty as Record<string, unknown> | undefined)?.model_name ?? "—",
                    )}
                    wrap
                  />
                </dl>
              )}
            </section>
          </div>

          {/* ---------------- stage timings ---------------- */}
          <section className="os-panel p-5">
            <PanelHead
              icon={<Activity size={13} />}
              title="STAGE TIMINGS"
              hint="mean / max seconds, measured by the engine"
            />
            {Object.keys(timers).length === 0 ? (
              <Empty>No stages timed yet.</Empty>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left os-readout text-[11px]">
                  <thead>
                    <tr className="os-label">
                      <th className="pb-2 font-normal">OPERATION</th>
                      <th className="pb-2 font-normal text-right">CALLS</th>
                      <th className="pb-2 font-normal text-right">MEAN s</th>
                      <th className="pb-2 font-normal text-right">MAX s</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(timers)
                      .sort((a, b) => b[1].total_s - a[1].total_s)
                      .slice(0, 10)
                      .map(([name, t]) => (
                        <tr key={name} className="os-rule">
                          <td className="py-1.5 pr-4 text-star-white/70">{name}</td>
                          <td className="py-1.5 text-right text-star-white/50">{t.count}</td>
                          <td className="py-1.5 text-right text-star-white/80">
                            {t.mean_s.toFixed(3)}
                          </td>
                          <td className="py-1.5 text-right text-star-white/50">
                            {t.max_s.toFixed(3)}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* ---------------- run history ---------------- */}
          <section className="os-panel p-5">
            <PanelHead
              icon={<History size={13} />}
              title="ANALYSIS HISTORY"
              hint={runs ? `${runs.length} run(s) held by this engine process` : ""}
            />
            {!runs || runs.length === 0 ? (
              <Empty>
                No analyses yet. Open Mission Control to run one — every run will appear here.
              </Empty>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left os-readout text-[11px]">
                  <thead>
                    <tr className="os-label">
                      <th className="pb-2 font-normal">RUN</th>
                      <th className="pb-2 font-normal">LABEL</th>
                      <th className="pb-2 font-normal">STATUS</th>
                      <th className="pb-2 font-normal">STAGE</th>
                      <th className="pb-2 font-normal text-right">DURATION</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...runs].reverse().slice(0, 12).map((r) => (
                      <tr key={r.run_id} className="os-rule">
                        <td className="py-1.5 pr-4 text-star-white/55">{r.run_id}</td>
                        <td className="py-1.5 pr-4 text-star-white/75 max-w-[220px] truncate">
                          {r.scenario_name ?? "—"}
                        </td>
                        <td className="py-1.5 pr-4">
                          <StatusChip status={r.status} />
                        </td>
                        <td className="py-1.5 pr-4 text-star-white/45">{r.stage ?? "—"}</td>
                        <td className="py-1.5 text-right text-star-white/70">{duration(r)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {runs.some((r) => r.status === "failed") && (
                  <p className="mt-3 flex items-start gap-1.5 text-[10px] font-mono text-warn-amber/70">
                    <AlertTriangle size={11} className="mt-px shrink-0" />
                    Failed runs are kept deliberately — a rejected input or an unreachable data
                    source is a real outcome, not something to hide.
                  </p>
                )}
              </div>
            )}
          </section>

          <p className="text-[10px] font-mono text-star-white/30 leading-relaxed pt-1">
            {AUTHORITY_NOTE} Figures on this page are the engine&apos;s own counters and timers,
            read live; they are not benchmarks and are not comparable across machines.
          </p>
        </div>
      )}
    </div>
  );
}

/* ---------------- pieces ---------------- */

function PanelHead({
  icon,
  title,
  hint,
}: {
  icon: React.ReactNode;
  title: string;
  hint?: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 mb-4">
      <h2 className="flex items-center gap-2 os-label text-star-white/70">
        <span className="text-orbit-cyan">{icon}</span>
        {title}
      </h2>
      {hint && <span className="text-[10px] font-mono text-star-white/30">{hint}</span>}
    </div>
  );
}

function Metric({
  label,
  value,
  sub,
  tone,
  live = false,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: "good";
  live?: boolean;
}) {
  return (
    <div className="bg-void px-4 py-4">
      <div className="os-label mb-1.5 flex items-center gap-1.5">
        {live && <span className="h-1.5 w-1.5 rounded-full bg-lock-green os-live-dot" />}
        {label}
      </div>
      <div
        className={`font-orbitron text-lg leading-none ${
          tone === "good" ? "text-lock-green" : "text-star-white"
        }`}
      >
        {value}
      </div>
      {sub && <div className="mt-1.5 text-[10px] font-mono text-star-white/35">{sub}</div>}
    </div>
  );
}

function Counter({
  label,
  v,
  tone,
}: {
  label: string;
  v: number | undefined;
  tone?: "good" | "warn";
}) {
  const color =
    tone === "good" ? "text-lock-green" : tone === "warn" ? "text-warn-amber" : "text-star-white/85";
  return (
    <div>
      <div className="os-label mb-1">{label}</div>
      <div className={`os-readout text-base ${color}`}>
        {v == null ? "—" : Math.round(v).toLocaleString()}
      </div>
    </div>
  );
}

function Row({ k, v, wrap = false }: { k: string; v: string; wrap?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 os-rule pt-2 first:border-0 first:pt-0">
      <dt className="text-[11px] text-star-white/50 shrink-0">{k}</dt>
      <dd
        className={`os-readout text-[11px] text-star-white/85 text-right ${
          wrap ? "" : "whitespace-nowrap"
        }`}
      >
        {v}
      </dd>
    </div>
  );
}

function StatusChip({ status }: { status: RunListItem["status"] }) {
  const map = {
    complete: "text-lock-green border-lock-green/30 bg-lock-green/10",
    running: "text-orbit-cyan border-orbit-cyan/30 bg-orbit-cyan/10",
    failed: "text-alert-red border-alert-red/30 bg-alert-red/10",
  } as const;
  return (
    <span className={`px-1.5 py-0.5 rounded border text-[9px] tracking-widest ${map[status]}`}>
      {status.toUpperCase()}
    </span>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-[12px] font-mono text-star-white/35 leading-relaxed">{children}</p>;
}

/* ---------------- formatting ---------------- */

function num(v: unknown, digits = 1): string {
  return typeof v === "number" && Number.isFinite(v) ? String(Number(v.toFixed(digits))) : "—";
}

function sumPrefix(counters: Record<string, number>, prefix: string): number {
  return Object.entries(counters)
    .filter(([k]) => k.startsWith(prefix))
    .reduce((a, [, v]) => a + v, 0);
}

function formatUptime(s: number): string {
  if (!Number.isFinite(s)) return "—";
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function duration(r: RunListItem): string {
  if (!r.started_utc || !r.finished_utc) return r.status === "running" ? "running…" : "—";
  const ms = new Date(r.finished_utc).getTime() - new Date(r.started_utc).getTime();
  if (!Number.isFinite(ms) || ms < 0) return "—";
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(2)} s`;
}
