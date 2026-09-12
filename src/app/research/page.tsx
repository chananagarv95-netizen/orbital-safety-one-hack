"use client";

/**
 * Methodology — how the system actually works, and what it refuses to claim.
 *
 * Content is drawn from the analysis engine's own design documents
 * (ORBITAL_ENGINE, CONJUNCTION_ENGINE, RISK_MODEL, MANEUVER_ENGINE) and from
 * the configuration the engine reports at /config. Numeric thresholds shown as
 * "engine defaults" are read live from that endpoint rather than transcribed,
 * so this page cannot drift away from the engine it documents.
 *
 * Nothing here asserts accuracy, validation against operational data, or
 * operational fitness. The limitations section is not a disclaimer bolted on
 * the end — it is the part that makes the rest credible.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Satellite,
  ShieldCheck,
  Sigma,
  Binoculars,
  Crosshair,
  Rocket,
  GitCompareArrows,
  TriangleAlert,
  FileCheck2,
  ArrowRight,
  Database,
} from "lucide-react";
import { fetchEngineConfig, type EngineConfig } from "@/api/client";

const SECTIONS = [
  { id: "problem", n: "01", title: "The problem" },
  { id: "data", n: "02", title: "Orbital data & validation" },
  { id: "propagation", n: "03", title: "SGP4 propagation" },
  { id: "screening", n: "04", title: "Coarse-to-fine screening" },
  { id: "tca", n: "05", title: "TCA refinement & geometry" },
  { id: "covariance", n: "06", title: "Assumed covariance" },
  { id: "pc", n: "07", title: "Collision probability" },
  { id: "risk", n: "08", title: "Explainable risk model" },
  { id: "maneuver", n: "09", title: "Maneuver search" },
  { id: "verification", n: "10", title: "Verification & re-screen" },
  { id: "counterfactual", n: "11", title: "Counterfactual" },
  { id: "limitations", n: "12", title: "Limitations" },
  { id: "provenance", n: "13", title: "Provenance & integrity" },
];

export default function MethodologyPage() {
  const [config, setConfig] = useState<EngineConfig | null>(null);

  useEffect(() => {
    let alive = true;
    fetchEngineConfig()
      .then((c) => alive && setConfig(c))
      .catch(() => alive && setConfig(null));
    return () => {
      alive = false;
    };
  }, []);

  const screening = config?.screening;
  const propagation = config?.propagation;
  const risk = config?.risk as Record<string, number> | undefined;
  const maneuver = config?.maneuver as Record<string, unknown> | undefined;
  const uncertainty = config?.uncertainty as Record<string, unknown> | undefined;

  return (
    <div className="max-w-[1720px] mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="grid grid-cols-1 lg:grid-cols-[220px_minmax(0,1fr)] gap-8">
        {/* ---------------- contents ---------------- */}
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="os-label mb-3">CONTENTS</div>
          <nav className="space-y-0.5">
            {SECTIONS.map((s) => (
              <a
                key={s.id}
                href={`#${s.id}`}
                className="flex items-baseline gap-2 py-1 text-[12px] text-star-white/50 hover:text-orbit-cyan transition-colors"
              >
                <span className="os-readout text-[10px] text-star-white/25">{s.n}</span>
                {s.title}
              </a>
            ))}
          </nav>
          <Link
            href="/mission-control"
            className="mt-6 flex items-center gap-1.5 text-[10px] font-mono tracking-widest text-orbit-cyan hover:underline"
          >
            RUN AN ANALYSIS <ArrowRight size={11} />
          </Link>
        </aside>

        {/* ---------------- body ---------------- */}
        <article className="min-w-0 space-y-5">
          <header className="mb-2">
            <div className="os-label mb-1.5">METHODOLOGY</div>
            <h1 className="font-orbitron text-2xl sm:text-3xl text-star-white leading-tight">
              How a conjunction becomes a verified decision
            </h1>
            <p className="mt-3 text-[14px] text-star-white/60 max-w-3xl leading-relaxed">
              This is the full computational path, in order, with the assumptions stated at each
              step. Threshold values marked{" "}
              <span className="text-orbit-cyan">engine default</span> are read live from the running
              backend, so this page documents the engine that is actually loaded.
            </p>
            {!config && (
              <p className="mt-3 text-[11px] font-mono text-warn-amber/70">
                The engine is not reachable, so live configuration values are shown as “—”. The
                method described below is unchanged.
              </p>
            )}
          </header>

          <Section id="problem" n="01" icon={<Satellite size={15} />} title="The problem">
            <P>
              Low Earth orbit holds tens of thousands of tracked objects, most of them debris. An
              operator needs to answer three questions for a spacecraft they control: is anything
              going to come close, does that closeness actually matter, and if it does, what is the
              smallest thing they can do about it.
            </P>
            <P>
              Each question has a different failure mode. Miss an approach and you are blind; flag
              every approach and the warnings become noise; propose a maneuver without checking it
              and you may create a worse encounter than the one you avoided. The pipeline below is
              organised around those three failure modes.
            </P>
          </Section>

          <Section id="data" n="02" icon={<Database size={15} />} title="Orbital data & validation">
            <P>
              Input is public two-line element sets, fetched at runtime from CelesTrak or supplied
              directly by the operator. No catalog is bundled and no object is preselected — the
              tracked object is named at run time.
            </P>
            <P>
              Every element set is validated before it is used: line-length and checksum, field
              parse, alpha-5 catalog identifiers, epoch sanity, and epoch age. Element sets older
              than{" "}
              <Val>{fmt(propagation?.stale_tle_age_days)}</Val> days are flagged stale and carried
              into the confidence calculation; older than{" "}
              <Val>{fmt(propagation?.max_tle_age_days)}</Val> days they are rejected outright.
              Rejections are counted and reported, never silently dropped.
            </P>
          </Section>

          <Section id="propagation" n="03" icon={<Satellite size={15} />} title="SGP4 propagation">
            <P>
              Objects are propagated with SGP4/SDP4 in the WGS-72 system, which is the model the
              element sets are defined against — using anything more sophisticated on a TLE would be
              a category error, because the elements are mean elements fitted for this propagator.
            </P>
            <P>
              Propagation is vectorised across the catalog. Output is TEME position and velocity;
              frame conversion to ECEF and geodetic coordinates uses the IAU-82 GMST formulation.
              Per-object propagation failures are recorded and excluded rather than being allowed to
              poison a screen.
            </P>
          </Section>

          <Section
            id="screening"
            n="04"
            icon={<Binoculars size={15} />}
            title="Coarse-to-fine screening"
          >
            <P>
              All pairs are screened in three widening-to-narrowing stages, each of which may only
              discard pairs it can prove are out of reach.
            </P>
            <Steps
              items={[
                [
                  "Radial-shell filter",
                  "Pairs whose propagated radial ranges never overlap within the screening radius cannot approach, and are dropped.",
                ],
                [
                  "Conservative gap gate",
                  "Over each coarse interval a lower bound on separation is formed from the endpoint distances and a bound on relative speed. An interval whose lower bound exceeds the screening radius cannot contain an approach. The gate widens automatically with step size and speed, so a coarser step loses performance, not detections.",
                ],
                [
                  "Minimum location",
                  "Inside surviving intervals, a minimum is where the range rate changes sign from closing to opening.",
                ],
              ]}
            />
            <P>
              Screening radius is <Val>{fmt(screening?.screening_radius_km)}</Val> km and the coarse
              step <Val>{fmt(screening?.coarse_step_s)}</Val> s by engine default; both are set per
              run. The funnel counts — pairs, after shell filter, after gap gate, candidate minima,
              events — are reported with every analysis, so the selectivity of each stage is visible
              rather than assumed.
            </P>
          </Section>

          <Section id="tca" n="05" icon={<Crosshair size={15} />} title="TCA refinement & geometry">
            <P>
              Each candidate minimum is refined by finding the root of the range-rate function with
              Brent&apos;s method, to a tolerance of{" "}
              <Val>{fmt(screening?.tca_tolerance_s, 4)}</Val> s. Miss vector and relative velocity
              are read at the root rather than at the nearest coarse sample.
            </P>
            <P>
              From that state the engine derives the encounter geometry: radial, along-track and
              cross-track separation, approach angle, relative speed, and an encounter class
              (head-on, crossing, or shallow). Approaches sitting at the edge of the analysis window
              are flagged, because their geometry is only partially observed.
            </P>
          </Section>

          <Section id="covariance" n="06" icon={<Sigma size={15} />} title="Assumed covariance">
            <P className="text-warn-amber/80">
              This is the single most important assumption in the system, and the one that most
              limits what any of the numbers downstream can mean.
            </P>
            <P>
              Public TLEs are published without covariance. There is no uncertainty information in
              the input at all. The engine therefore applies an explicit, named growth model —{" "}
              <Val>{String(uncertainty?.model_name ?? "—")}</Val> — in which radial, along-track and
              cross-track uncertainty grow linearly with the age of the element set, with
              along-track growing fastest, as it does physically.
            </P>
            <P>
              Every probability in this system is conditional on that model. The interface never
              presents a probability without saying so.
            </P>
          </Section>

          <Section id="pc" n="07" icon={<Sigma size={15} />} title="Collision probability">
            <P>
              For short, fast encounters the relative motion through the encounter is effectively a
              straight line, which permits the standard two-dimensional formulation: project both
              objects&apos; combined covariance into the plane perpendicular to the relative
              velocity, and integrate the resulting Gaussian over a hard-body circle.
            </P>
            <P>
              The engine checks that assumption instead of asserting it — a long or slow encounter
              is flagged and the result is marked degraded.
            </P>
            <P>
              <Strong>Probability dilution</Strong> is handled explicitly. When covariance is very
              large, Pc falls, and a naive reading rewards ignorance: the less you know, the safer
              you look. The engine therefore also computes the maximum probability over all scalings
              of the covariance, and when the encounter sits in the dilution region it scores against
              that conservative bound rather than the diluted value. The result says when it has done
              this.
            </P>
          </Section>

          <Section id="risk" n="08" icon={<ShieldCheck size={15} />} title="Explainable risk model">
            <P>
              Probability alone does not rank encounters — a likely tap from a small object and an
              unlikely hypervelocity strike are not the same problem. The score separates the two:
            </P>
            <Formula>risk_score = 100 × likelihood × severity</Formula>
            <P>
              <Strong>Likelihood</Strong> is the probability mapped logarithmically onto 0–1 between
              a floor of <Val>{exp(risk?.pc_floor)}</Val> and a ceiling of{" "}
              <Val>{exp(risk?.pc_ceiling)}</Val>. <Strong>Severity</Strong> comes from specific
              kinetic energy against the{" "}
              <Val>{fmt(risk?.catastrophic_emr_j_per_g)}</Val> J/g threshold at which an impact is
              considered catastrophic — above it, mass ratio stops mattering because the target is
              destroyed either way. Masses are unknown for public objects, so the engine assumes the
              conservative case rather than a flattering one.
            </P>
            <P>
              Level boundaries are anchored at probabilities of{" "}
              <Val>{exp(risk?.critical_pc)}</Val> (CRITICAL), <Val>{exp(risk?.elevated_pc)}</Val>{" "}
              (ELEVATED) and <Val>{exp(risk?.watch_pc)}</Val> (WATCH). Urgency — how soon closest
              approach is — is deliberately kept out of the risk score and applied only to the
              ordering of the work queue, so that a distant threat is never scored as less dangerous
              than it is simply because it is far away.
            </P>
            <P>
              Confidence is reported separately and can never raise a risk level. Degraded inputs —
              stale elements, a dilution-region encounter, an unconverged refinement, a
              window-boundary event — lower confidence while leaving the risk where it is.
            </P>
            <P>
              Each contributing factor is returned with its own numeric value, a 0–10 bar and a
              plain-language statement, which is what the risk panel renders. The explanation is not
              generated after the fact; it is the model&apos;s own decomposition.
            </P>
          </Section>

          <Section id="maneuver" n="09" icon={<Rocket size={15} />} title="Maneuver search">
            <P>
              The engine searches a grid of lead times × burn directions × delta-v magnitudes,
              bounded by <Val>{fmt(maneuver?.max_delta_v_m_s as number)}</Val> m/s and requiring at
              least <Val>{fmt(maneuver?.min_command_lead_s as number)}</Val> s of commanding lead
              time.
            </P>
            <P>
              Deviation is propagated as a <Strong>differential</Strong> against the unmaneuvered
              trajectory under a J2 integrator, so the model mismatch between SGP4 and the integrator
              largely cancels — the quantity of interest is the difference the burn makes, not the
              absolute path. Clohessy–Wiltshire linear theory provides an independent cross-check,
              and each candidate reports the propagated displacement beside the linear prediction.
            </P>
            <P>
              Selection is lexicographic: among candidates that meet the miss-distance and
              probability targets and pass feasibility, take the smallest delta-v. No weighted sum,
              therefore no arbitrary weights to tune, and the choice is explainable in one sentence.
              Feasibility covers perigee floor, burn duration, commanding lead and propellant, costed
              through the rocket equation.
            </P>
          </Section>

          <Section
            id="verification"
            n="10"
            icon={<FileCheck2 size={15} />}
            title="Verification & whole-catalog re-screen"
          >
            <P>
              A proposed maneuver is not trusted because the search proposed it. It is re-verified as
              an independent step, and only the verification stage can authorise a safe label.
            </P>
            <Steps
              items={[
                ["Re-refine", "Closest approach is recomputed from the post-maneuver trajectory."],
                [
                  "Dual dynamics",
                  "The target must be met under two independent dynamics models; disagreement beyond tolerance fails verification.",
                ],
                [
                  "Whole-catalog re-screen",
                  "The maneuvered object is screened against the entire loaded catalog again. A burn that resolves one conjunction while creating another is not a solution.",
                ],
                [
                  "Execution error",
                  "Post-maneuver covariance includes burn-execution error, so the verified state is not the perfect-burn state.",
                ],
              ]}
            />
            <P>
              The outcome is one of five statuses. Only <Code>VERIFIED_SAFE</Code> — improved, target
              met under both models, nothing new introduced — permits the interface to display{" "}
              <span className="text-lock-green">VERIFIED SAFE</span>. The interface reads that single
              backend flag and never infers safety from a low probability, a larger miss distance, the
              existence of a maneuver, or a successful request.
            </P>
          </Section>

          <Section
            id="counterfactual"
            n="11"
            icon={<GitCompareArrows size={15} />}
            title="Counterfactual"
          >
            <P>
              Every analysis that produces a maneuver also produces the comparison that justifies it:
              the do-nothing case beside the with-maneuver case, each with miss distance, probability
              and risk level, computed the same way. A decision that cannot be compared against
              inaction cannot really be audited.
            </P>
          </Section>

          <Section
            id="limitations"
            n="12"
            icon={<TriangleAlert size={15} />}
            title="Limitations"
            tone="warn"
          >
            <P>
              These are properties of the method, not defects to be fixed by tuning, and they bound
              every result the system produces.
            </P>
            <Limits
              items={[
                [
                  "No operational covariance",
                  "TLEs carry none. Probabilities are conditional on an assumed growth model and are screening quantities, not operational Pc values.",
                ],
                [
                  "TLE and SGP4 fidelity",
                  "Mean elements with a matched analytic propagator. Accuracy degrades with element age and is not comparable to an operator's own ephemeris.",
                ],
                [
                  "Maneuvers are simulated",
                  "Impulsive burns applied to a propagated deviation. No attitude, no thruster model, no operational command path.",
                ],
                [
                  "Detection assumptions",
                  "The gap gate is valid under a bounded relative acceleration, and minimum location assumes one minimum per gated interval.",
                ],
                [
                  "Catalog completeness",
                  "Only what is in the loaded public data is screened. Untracked debris cannot be assessed by any system, including this one.",
                ],
                [
                  "Unmodelled forces",
                  "Drag, solar radiation pressure and third-body effects are not modelled beyond what SGP4 itself carries.",
                ],
                [
                  "No validation against operational data",
                  "The engine is tested against published reference values and internal consistency checks. No accuracy percentage is claimed, because none has been established against operational truth.",
                ],
              ]}
            />
          </Section>

          <Section id="provenance" n="13" icon={<Database size={15} />} title="Provenance & integrity">
            <P>
              Each data source is reported with what it actually delivered: live download, cached
              copy, stale cached copy, synthetic fixture, or operator-supplied elements, with
              retrieval time and accepted/rejected counts. Cached data is never presented as live,
              and a stale fallback after a failed download is labelled as such along with the error
              that caused it.
            </P>
            <P>
              When no approach is found within the screening radius, the result is{" "}
              <Code>NO_EVENT_FOUND</Code> and the interface presents it as the analytical result it
              is. No conjunction is ever manufactured to make the output more interesting.
            </P>
          </Section>

          <footer className="os-panel p-5 mt-6">
            <div className="os-label mb-2">STANDING POSITION</div>
            <p className="text-[13px] text-star-white/65 leading-relaxed">
              No probability is reported without the covariance assumption attached. No accuracy
              percentage is claimed. No operational validity is asserted. The score ranks and
              explains encounters; decisions about real spacecraft require operational covariance and
              higher-fidelity propagation than public element sets can support.
            </p>
          </footer>
        </article>
      </div>
    </div>
  );
}

/* ---------------- pieces ---------------- */

function Section({
  id,
  n,
  icon,
  title,
  tone,
  children,
}: {
  id: string;
  n: string;
  icon: React.ReactNode;
  title: string;
  tone?: "warn";
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="os-panel p-6 scroll-mt-24">
      <h2 className="flex items-center gap-2.5 mb-4 pb-3 border-b border-white/[0.07]">
        <span className="os-readout text-[11px] text-star-white/25">{n}</span>
        <span className={tone === "warn" ? "text-warn-amber" : "text-orbit-cyan"}>{icon}</span>
        <span className="font-orbitron text-base text-star-white">{title}</span>
      </h2>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

function P({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <p className={`text-[13.5px] leading-relaxed text-star-white/65 ${className}`}>{children}</p>
  );
}

function Strong({ children }: { children: React.ReactNode }) {
  return <strong className="text-star-white/90 font-semibold">{children}</strong>;
}

function Code({ children }: { children: React.ReactNode }) {
  return <span className="code">{children}</span>;
}

function Val({ children }: { children: React.ReactNode }) {
  return <span className="os-readout text-orbit-cyan/90">{children}</span>;
}

function Formula({ children }: { children: React.ReactNode }) {
  return (
    <div className="my-1 px-4 py-3 rounded-md bg-void/70 border border-white/[0.07] os-readout text-[13px] text-star-white/85">
      {children}
    </div>
  );
}

function Steps({ items }: { items: [string, string][] }) {
  return (
    <ol className="space-y-2.5 my-1">
      {items.map(([t, b], i) => (
        <li key={t} className="flex gap-3">
          <span className="os-readout text-[11px] text-orbit-cyan/60 pt-0.5 shrink-0">
            {String(i + 1).padStart(2, "0")}
          </span>
          <span>
            <span className="block text-[13px] text-star-white/85">{t}</span>
            <span className="block text-[12.5px] text-star-white/55 leading-relaxed">{b}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

function Limits({ items }: { items: [string, string][] }) {
  return (
    <ul className="space-y-2.5 my-1">
      {items.map(([t, b]) => (
        <li key={t} className="pl-3 border-l border-warn-amber/30">
          <span className="block text-[13px] text-warn-amber/85">{t}</span>
          <span className="block text-[12.5px] text-star-white/55 leading-relaxed">{b}</span>
        </li>
      ))}
    </ul>
  );
}

/* ---------------- formatting ---------------- */

function fmt(v: unknown, digits = 1): string {
  return typeof v === "number" && Number.isFinite(v) ? String(Number(v.toFixed(digits))) : "—";
}

function exp(v: unknown): string {
  return typeof v === "number" && Number.isFinite(v) ? v.toExponential(0) : "—";
}
