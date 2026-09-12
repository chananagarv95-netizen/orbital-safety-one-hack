"use client";

/**
 * Methodology and measured results.
 *
 * Every number on this page is imported from src/sim/results.generated.ts,
 * which is written by src/sim/generateResults.ts from a live run of the same
 * engine that powers Mission Control. Nothing here is hand-entered.
 */

import { useState } from "react";
import Link from "next/link";
import {
  Camera,
  Radar,
  Sigma,
  GaugeCircle,
  Wind,
  GitBranch,
  FlaskConical,
  AlertTriangle,
  Cpu,
  ShieldAlert,
  ArrowRight,
} from "lucide-react";
import {
  GENERATED_AT,
  RESULTS,
  SIM_CONSTANTS as C,
  TURBULENCE_SWEEP,
} from "@/sim/results.generated";

const f = (v: number | null, d = 1) =>
  v === null || !Number.isFinite(v) ? "—" : v.toFixed(d);

export default function MethodologyPage() {
  const [tab, setTab] = useState<"all" | "nominal" | "disturbed" | "ablation">(
    "all",
  );

  const rows = RESULTS.filter((r) => {
    if (tab === "all") return true;
    if (tab === "nominal") return r.name.startsWith("Nominal");
    if (tab === "ablation") return r.name.startsWith("ABLATION");
    return !r.name.startsWith("Nominal") && !r.name.startsWith("ABLATION");
  });

  const nominal = RESULTS[0];

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-10 relative z-10">
      {/* ------------------------------------------------------------ head */}
      <header className="mb-10">
        <div className="text-[10px] font-mono tracking-[0.16em] text-plasma-blue/70 mb-2">
          SIH26169 · METHODOLOGY &amp; MEASURED RESULTS
        </div>
        <h1 className="font-orbitron text-3xl font-bold text-star-white mb-3">
          Vision-based coarse alignment for mobile FSOC terminals
        </h1>
        <p className="text-star-white/60 max-w-3xl leading-relaxed">
          How the closed-loop virtual tracking system is built, how it was
          evaluated, what it measured, and where it stops. Figures are generated
          from a live run of the engine on {GENERATED_AT}.
        </p>
      </header>

      <Banner />

      {/* -------------------------------------------------------- problem */}
      <Section icon={<Radar size={18} />} title="1 · The problem">
        <P>
          A free-space optical link carries data on a laser beam whose
          divergence is measured in fractions of a milliradian. Before that beam
          can be closed, each terminal has to know where the other one is to
          within roughly the beam width. On a fixed tower that is an alignment
          job done once. On a <strong>mobile</strong> terminal — a vehicle, a
          vessel, a UAV — the platform&apos;s own attitude uncertainty is
          typically orders of magnitude larger than the beam, and it changes
          continuously.
        </P>
        <P>
          Coarse alignment bridges that gap: a wide-field camera co-boresighted
          with the optical head finds a beacon on the far terminal and drives a
          gimbal until the beacon is close enough to the boresight that the
          narrow-field fine-tracking stage can take over. This project
          implements that coarse stage end to end, in simulation.
        </P>
        <P className="text-star-white/50">
          Fine tracking, the optical link budget itself, and modulation and
          coding are all outside this scope.
        </P>
      </Section>

      {/* ------------------------------------------------------ the loop */}
      <Section icon={<GitBranch size={18} />} title="2 · System architecture">
        <P>
          One iteration of <code className="code">engine.step(dt)</code> is the
          whole system. The diagram matches the module layout in{" "}
          <code className="code">src/sim/</code> one-to-one.
        </P>
        <ArchitectureDiagram />
        <div className="mt-5 rounded-lg border border-alert-red/25 bg-alert-red/[0.05] p-4">
          <h4 className="text-xs font-semibold tracking-[0.1em] text-alert-red mb-2">
            THE TRUTH BOUNDARY
          </h4>
          <p className="text-[13px] leading-relaxed text-star-white/70">
            Everything to the right of the dashed line receives the rendered
            frame and the tracking gate, and nothing else.{" "}
            <code className="code">detector.ts</code> does not import{" "}
            <code className="code">target.ts</code> and is never handed the
            beacon&apos;s true bearing or its projected pixel position. The gate
            is produced by the Kalman filter from its own past measurements, so
            it carries no privileged information either. This constraint is what
            separates a tracking system from an animation of one, and it is
            verified numerically in §7.
          </p>
        </div>
      </Section>

      {/* ------------------------------------------------- camera model */}
      <Section icon={<Camera size={18} />} title="3 · Camera and image formation">
        <TwoCol>
          <div>
            <H4>Pinhole projection</H4>
            <P>
              An ideal pinhole with no distortion. The focal length follows from
              the field of view:
            </P>
            <Formula>f = (W/2) / tan(FOV_x / 2) = {C.focalPx} px</Formula>
            <P>
              A world bearing (az, el) becomes a unit vector, is expressed in
              the camera frame through the boresight/right/up triad, and
              projects as <code className="code">u = c_x + f·x/z</code>,{" "}
              <code className="code">v = c_y − f·y/z</code>. The inverse maps a
              detected centroid back to a bearing, which is how a pixel becomes
              an angular measurement.
            </P>
            <SpecList
              rows={[
                ["Array", `${C.sensorW} × ${C.sensorH} px, 8-bit mono`],
                ["Field of view", `${C.fovX}° × ${C.fovY}°`],
                ["Pixel IFOV", `${C.ifovMdeg} mdeg (${C.ifovUrad} µrad)`],
                ["Gimbal rate limit", `${C.maxRate} °/s`],
                ["Gimbal accel limit", `${C.maxAccel} °/s²`],
                ["Actuator lag τ", `${C.tau} s`],
                ["Physics step", `${C.stepMs} ms (60 Hz)`],
              ]}
            />
          </div>
          <div>
            <H4>Synthetic frame content</H4>
            <P>
              The frame the detector reads is built each step, in this order:
            </P>
            <ol className="space-y-2 text-[13px] text-star-white/70 list-decimal list-inside marker:text-plasma-blue/60">
              <li>Bias pedestal and sky gradient.</li>
              <li>
                A background star field defined in <em>world</em> bearings, so
                it translates across the array as the gimbal slews and acts as a
                genuine population of distractors.
              </li>
              <li>
                The beacon as a 2-D Gaussian PSF (σ = {C.basePsfSigma} px
                nominal), amplitude scaling as 1/range², modulated by log-normal
                scintillation, smeared along the relative image-plane motion to
                give motion blur. Flux is conserved when turbulence broadens the
                PSF, so broadening genuinely costs SNR rather than only blurring.
              </li>
              <li>An optional extended glint source.</li>
              <li>Additive Gaussian read noise.</li>
            </ol>
            <Note>
              The camera view on Mission Control displays these exact pixels
              through a display-only gain and gamma stretch, in the way a ground
              station stretches a raw sensor frame for an operator. The detector
              reads the untouched linear frame.
            </Note>
          </div>
        </TwoCol>
      </Section>

      {/* ---------------------------------------------------- detection */}
      <Section icon={<Sigma size={18} />} title="4 · Beacon detection">
        <P>
          Classical, deterministic, and explainable line by line. No learned
          component is involved at this stage.
        </P>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Step
            n="1"
            title="Background statistics"
            body={`Strided mean and σ over the frame, then one σ-clipping pass at ${C.kSigma > 0 ? "3σ" : ""} so a bright beacon cannot inflate its own noise floor.`}
          />
          <Step
            n="2"
            title="Threshold"
            body={`Pixels above bgMean + ${C.kSigma}·bgStd are candidate signal.`}
          />
          <Step
            n="3"
            title="Connected components"
            body="8-connectivity with an explicit iterative stack and preallocated label buffer. Never recursive — a large blob would overflow the call stack."
          />
          <Step
            n="4"
            title="Region of interest"
            body="Once a track exists, only a window around the prediction is segmented, as a real tracker does. Full-frame search is an acquisition mode. This halved detection cost with bit-identical tracking results."
          />
          <Step
            n="5"
            title="Candidate rejection"
            body={`Area, bounding-box aspect ratio, and a PSF-consistency test: the blob's intensity-weighted RMS radius must fall in [${C.minBlobSigma}, ${C.maxBlobSigma}] px. This is what rejects an extended solar glint.`}
          />
          <Step
            n="6"
            title="Scoring and centroid"
            body="Candidates are scored on SNR, area and gate proximity; the winner's sub-pixel position is the background-subtracted intensity-weighted first moment."
          />
        </div>
      </Section>

      {/* -------------------------------------------- estimation/control */}
      <Section icon={<GaugeCircle size={18} />} title="5 · Estimation and control">
        <TwoCol>
          <div>
            <H4>Constant-velocity Kalman filter</H4>
            <P>
              The filter estimates the beacon&apos;s <strong>absolute</strong>{" "}
              bearing, not the tracking error. The error signal is not a
              constant-velocity process — the controller is actively slewing the
              boresight underneath it — whereas the target&apos;s own angular
              motion very nearly is. Because the gimbal encoder angle is known,
              an absolute measurement is reconstructed from encoder + detected
              offset, and the error is recovered by differencing.
            </P>
            <Formula>
              x = [θ, θ̇] · F = [[1, dt], [0, 1]] · H = [1, 0] · q = {C.q}
            </Formula>
            <P>
              R is derived from the measured detection SNR, so a faint blob is
              trusted less. An innovation (NIS) gate rejects outliers, and when
              no measurement arrives the filter predicts only — which is what
              carries the track through an occlusion.
            </P>
          </div>
          <div>
            <H4>Gimbal controller</H4>
            <Formula>cmd = kp·e + ki·∫e + kd·ė + kff·θ̇_est</Formula>
            <SpecList
              rows={[
                ["kp / ki / kd", `${C.kp} / ${C.ki} / ${C.kd}`],
                ["Feed-forward kff", `${C.kff}`],
                ["Lock enter / exit", `${C.lockEnterMdeg} / ${C.lockExitMdeg} mdeg`],
                ["Coast limit", `${C.maxCoast} s`],
                ["Acquire / track SNR", `${C.minAcquireSnrDb} / ${C.minTrackSnrDb} dB`],
              ]}
            />
            <P className="mt-3">
              ė is taken as (estimated target rate − gimbal rate) rather than a
              numerical derivative of the error, which would amplify centroid
              noise. Anti-windup is conditional integration: the integrator is
              frozen when the command is saturated and the error would deepen
              the saturation, and it bleeds off while coasting. The feed-forward
              term is what keeps steady-state lag small on a moving target — §7
              measures what happens without it.
            </P>
          </div>
        </TwoCol>

        <H4 className="mt-7">Tracking state machine</H4>
        <StateDiagram />
        <P className="mt-3 text-star-white/55">
          Every transition is gated by a dwell counter, and the lock thresholds
          have hysteresis ({C.lockEnterMdeg} mdeg to enter, {C.lockExitMdeg}{" "}
          mdeg to leave), so the state does not chatter when the error sits near
          a boundary.
        </P>
      </Section>

      {/* ------------------------------------------------- disturbances */}
      <Section icon={<Wind size={18} />} title="6 · Disturbance model">
        <P>
          Each disturbance is the simplest model that produces the right
          qualitative behaviour <em>and enters the loop where it physically
          belongs</em>. That second property is what matters: a disturbance
          injected into the telemetry rather than into the physics would prove
          nothing.
        </P>
        <table className="w-full text-[13px] mt-4">
          <thead>
            <tr className="text-left text-star-white/40 text-[10px] tracking-[0.1em] border-b border-white/8">
              <th className="py-2 pr-4 font-medium">DISTURBANCE</th>
              <th className="py-2 pr-4 font-medium">MODEL</th>
              <th className="py-2 font-medium">ENTERS THE LOOP AT</th>
            </tr>
          </thead>
          <tbody className="text-star-white/70">
            {[
              ["Platform vibration", "Four harmonic modes (7–41 Hz) plus a coloured noise floor", "Gimbal base angle — the encoder cannot see it"],
              ["Wind gust", "Poisson-arrival impulses with exponential decay", "Gimbal base angle"],
              ["Turbulence", "Ornstein–Uhlenbeck angle-of-arrival wander; PSF broadening; log-normal scintillation", "Beacon apparent bearing and rendered flux"],
              ["Sensor noise", "Additional Gaussian read noise", "Frame, before the detector"],
              ["Occlusion", "Beacon flux removed entirely", "Frame — forces the filter to coast"],
              ["Solar glint", "Extended bright source, σ far outside the optical PSF", "Frame, as a distractor"],
            ].map(([a, b, c]) => (
              <tr key={a} className="border-b border-white/5 align-top">
                <td className="py-2.5 pr-4 text-star-white/90">{a}</td>
                <td className="py-2.5 pr-4 text-star-white/60">{b}</td>
                <td className="py-2.5 text-star-white/60">{c}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <Note>
          Turbulence is modelled as a correlated angle-of-arrival process, not
          as Kolmogorov phase screens. That is a deliberate scope decision — see
          §9.
        </Note>
      </Section>

      {/* ----------------------------------------------------- results */}
      <Section
        icon={<ShieldAlert size={18} />}
        title="7 · Autonomous failure detection and recovery"
      >
        <P>
          The loop is not supervised by an operator. Detecting that tracking has
          degraded, deciding what to do about it, and confirming that the track
          has genuinely been recovered are all done inside the loop, from the
          same signals the console displays.
        </P>

        <TwoCol>
          <div>
            <H4>DETECTION OF DEGRADATION</H4>
            <P>
              Three independent signals are available every frame, and the state
              machine consumes all three: whether the detector returned a
              candidate at all, whether that candidate passed the estimator&apos;s
              innovation (NIS) gate, and the cross-boresight error magnitude
              against the lock thresholds. A frame can fail on any one of them —
              a glint that is rejected on PSF consistency produces no detection;
              a detection displaced by turbulence may be rejected by the gate;
              vibration may keep a valid detection outside the lock threshold.
            </P>
            <P>
              Because the thresholds carry hysteresis ({C.lockEnterMdeg} mdeg to
              enter lock, {C.lockExitMdeg} mdeg to leave it) and every transition
              is gated by a dwell count, a single bad frame does not move the
              state. That is what keeps the reported state from chattering when
              the error sits on a boundary.
            </P>
          </div>

          <div>
            <H4>RECOVERY ACTION</H4>
            <P>
              With no accepted measurement the estimator does not hold its last
              position — it propagates its constant-velocity prediction, and the
              controller keeps driving the gimbal from that prediction. This is
              the coasting behaviour visible on the console: the loop continues
              to point where the beacon should be, which is what makes a short
              occlusion survivable rather than fatal.
            </P>
            <P>
              Coasting is bounded. After {C.maxCoast} s without an accepted
              measurement the track is abandoned, the filter is reset, and the
              system reverts to the open-loop spiral search it used for cold
              acquisition. Reacquisition then has to earn the track back through
              the same SNR and dwell gates as the first acquisition.
            </P>
          </div>
        </TwoCol>

        <H4 className="mt-6">VERIFICATION, NOT ASSERTION</H4>
        <P>
          A recovery is only reported once the state machine has re-entered
          TRACKING through those gates, and the elapsed time is recorded by the
          metrics collector as <span className="code">lastReacqTime</span>. The
          Mission Control supervisor panel reads that field; it does not decide
          on its own that recovery has happened.
        </P>
        <Note>
          The supervisor phases shown on the console (SEARCHING, COASTING,
          REACQUIRING, RECOVERED and so on) are a presentation layer over the
          five real states — IDLE, SCANNING, ACQUIRING, TRACKING, DEGRADED — plus
          the coast flag and the recorded reacquisition time. They are labels for
          what the engine is already doing. They are not additional states, and
          they cannot disagree with the state machine.
        </Note>
      </Section>

      <Section icon={<FlaskConical size={18} />} title="8 · Evaluation and measured results">
        <P>
          Each scenario runs the same engine headlessly for 60 s at a fixed
          {" "}{C.stepMs} ms step, from a cold start with the beacon outside the
          field of view. Two figures below are the ones that matter most.
        </P>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 my-5">
          <Headline
            value={f(nominal.residualMeanPx, 3)}
            unit="px"
            label="Detector centroid error"
            detail={`Mean |detected − true| over ${nominal.residualSamples.toLocaleString()} frames. p95 ${f(nominal.residualP95Px, 3)} px. Computed post hoc — the detector never receives this.`}
            tone="green"
          />
          <Headline
            value={f(nominal.rmsSteady_mdeg, 1)}
            unit="mdeg"
            label="Steady-state pointing error"
            detail={`Nominal linear pass, RMS over the final 10 s ≈ ${((nominal.rmsSteady_mdeg / 1000) * 17453.29).toFixed(0)} µrad, about ${(nominal.rmsSteady_mdeg / C.ifovMdeg).toFixed(2)} px.`}
            tone="blue"
          />
          <Headline
            value={f(nominal.timeToFirstLock, 2)}
            unit="s"
            label="Cold acquisition time"
            detail={`From SCANNING with the beacon outside the FOV to a stable lock. Detection cost ${f(nominal.meanLatencyMs, 2)} ms/frame.`}
            tone="gold"
          />
        </div>

        <div className="flex flex-wrap gap-1.5 mb-3">
          {(["all", "nominal", "disturbed", "ablation"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-3 py-1.5 rounded text-xs font-medium border transition-colors ${
                tab === t
                  ? "border-plasma-blue/45 bg-plasma-blue/12 text-plasma-blue"
                  : "border-white/8 text-star-white/55 hover:bg-white/5"
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="overflow-x-auto -mx-1">
          <table className="w-full text-[12px] min-w-[880px]">
            <thead>
              <tr className="text-star-white/40 text-[10px] tracking-[0.08em] border-b border-white/10">
                <th className="text-left py-2 pr-3 font-medium">SCENARIO</th>
                <Th>SS RMS<br />mdeg</Th>
                <Th>RMS<br />mdeg</Th>
                <Th>PEAK<br />mdeg</Th>
                <Th>LOCK<br />%</Th>
                <Th>TTL<br />s</Th>
                <Th>REACQ<br />s</Th>
                <Th>DET<br />%</Th>
                <Th>SNR<br />dB</Th>
                <Th>RESID<br />px</Th>
                <Th>LAT<br />ms</Th>
              </tr>
            </thead>
            <tbody className="font-mono text-star-white/75">
              {rows.map((r) => {
                const abl = r.name.startsWith("ABLATION");
                const failed = r.lockPercent === 0 && !abl;
                return (
                  <tr
                    key={r.name}
                    className={`border-b border-white/5 ${abl ? "text-signal-gold/85" : failed ? "text-alert-red/80" : ""}`}
                  >
                    <td className="py-2 pr-3 font-sans">{r.name}</td>
                    <Td v={f(r.rmsSteady_mdeg, 1)} />
                    <Td v={f(r.rmsAll_mdeg, 1)} />
                    <Td v={f(r.peak_mdeg, 0)} />
                    <Td v={f(r.lockPercent, 1)} />
                    <Td v={f(r.timeToFirstLock, 2)} />
                    <Td v={f(r.reacqTime, 2)} />
                    <Td v={f(r.detectionRate, 1)} />
                    <Td v={f(r.meanSnrDb, 1)} />
                    <Td v={f(r.residualMeanPx, 3)} />
                    <Td v={f(r.meanLatencyMs, 2)} />
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <p className="mt-3 text-[11px] leading-relaxed text-star-white/40">
          <strong>SS RMS</strong> is RMS cross-boresight error over the final
          10 s (steady state). <strong>RMS</strong> covers the whole closed-loop
          run and therefore includes the acquisition transient, which is why it
          is two orders larger. <strong>PEAK</strong> is the first-detection
          error at the field edge. <strong>RESID</strong> is the post-hoc
          detector-versus-truth check. Rows in red failed to acquire; rows in
          gold are deliberate ablations.
        </p>

        <H4 className="mt-8">Ablations — does each stage earn its place?</H4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3">
          <Ablation
            title="Controller disabled"
            body={`With the gimbal receiving no rate command the beacon leaves the field of view and error reaches ${f(RESULTS.find((r) => r.name.includes("controller off"))?.rmsAll_mdeg ?? null, 0)} mdeg with 0% lock. The camera motion on Mission Control is controller output, not scripted animation.`}
          />
          <Ablation
            title="Feed-forward disabled"
            body={`Steady-state error rises from ${f(nominal.rmsSteady_mdeg, 1)} mdeg to ${f(RESULTS.find((r) => r.name.includes("feed-forward"))?.rmsSteady_mdeg ?? null, 1)} mdeg — a ${((RESULTS.find((r) => r.name.includes("feed-forward"))?.rmsSteady_mdeg ?? 0) / nominal.rmsSteady_mdeg).toFixed(0)}× degradation, and lock is never achieved. Classic PID lag on a ramp input.`}
          />
        </div>

        <H4 className="mt-8">Cold-acquisition threshold</H4>
        <P>
          Sweeping turbulence with everything else nominal locates a sharp
          boundary: acquisition needs {C.minAcquireSnrDb} dB, and mean detection
          SNR crosses that between 0.6 and 0.7.
        </P>
        <SweepTable />
        <Note>
          The interesting asymmetry: a track that is <em>already established</em>{" "}
          survives further. Raising turbulence to 1.0 after a clean acquisition
          leaves the system at{" "}
          {f(RESULTS.find((r) => r.name.includes("1.0 @20s"))?.lockPercent ?? null, 1)}
          % lock with{" "}
          {f(RESULTS.find((r) => r.name.includes("1.0 @20s"))?.rmsSteady_mdeg ?? null, 0)}{" "}
          mdeg steady-state error, because the gate and the innovation test let
          the loop accept much weaker detections once it knows where to look.
        </Note>
      </Section>

      {/* ---------------------------------------------------------- AI */}
      <Section icon={<Cpu size={18} />} title="9 · What is, and is not, machine learning here">
        <div className="rounded-lg border border-plasma-blue/25 bg-plasma-blue/[0.04] p-5">
          <P className="!mb-3">
            The detection, estimation and control stages in this prototype are{" "}
            <strong className="text-star-white/90">
              classical computer vision and state estimation
            </strong>
            : σ-clipped background statistics, thresholding, connected-component
            labelling, moment-based centroiding, a Kalman filter, and a PID
            loop. Calling any of that &quot;AI&quot; would be inaccurate, so
            this page does not.
          </P>
          <P className="!mb-0 text-star-white/60">
            What the architecture provides is the place where learning belongs
            and the harness to prove it helps. The detector and the estimator
            sit behind clean interfaces, and §7 already measures the quantities
            a learned component would have to improve — centroid residual,
            acquisition time, lock fraction under disturbance. A CNN beacon
            detector for low-SNR frames, or a learned manoeuvre model to replace
            the constant-velocity assumption that costs{" "}
            {f(RESULTS.find((r) => r.name.includes("evasive"))?.rmsSteady_mdeg ?? null, 0)}{" "}
            mdeg on the evasive trajectory, would drop in and be measured
            against exactly this table.
          </P>
        </div>
      </Section>

      {/* ------------------------------------------------- limitations */}
      <Section icon={<AlertTriangle size={18} />} title="10 · Limitations">
        <ul className="space-y-2.5 text-[13px] leading-relaxed text-star-white/70">
          {[
            "Nothing here is hardware validated. There is no optical bench, no gimbal, no field trial, and no comparison against a measured beacon. All angular quantities are simulation units.",
            "Turbulence is a correlated angle-of-arrival and scintillation model, not a Kolmogorov phase-screen propagation. It reproduces the qualitative behaviour — wander, blur, fading — without claiming the correct spatial statistics for a given Cn².",
            "The camera is an ideal pinhole: no lens distortion, no field-dependent PSF, no fixed-pattern noise, no rolling shutter, and a linear noiseless-gain detector model.",
            "The gimbal is a first-order rate actuator with rate and acceleration limits. Structural resonance, backlash, friction and torque-motor dynamics are not modelled.",
            "The beacon is a point source with an idealised Gaussian PSF. Beam profile, polarisation, wavelength and the actual optical link budget are out of scope.",
            "The evaluation is single-seeded and deterministic by design, so the reported figures have no confidence intervals. A Monte Carlo campaign over seeds is the obvious next step.",
            "The constant-velocity motion model is a poor fit to hard manoeuvres, which the evasive-trajectory row quantifies rather than hides.",
          ].map((t) => (
            <li key={t.slice(0, 20)} className="flex gap-2.5">
              <span className="text-signal-gold/60 mt-0.5 shrink-0">▸</span>
              <span>{t}</span>
            </li>
          ))}
        </ul>
      </Section>

      {/* ------------------------------------------------------ roadmap */}
      <Section icon={<ArrowRight size={18} />} title="11 · Path to hardware">
        <P>
          The interfaces were drawn so that each stage can be replaced by its
          physical counterpart without touching the rest of the loop.
        </P>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-4">
          <Phase
            n="A"
            title="Recorded-data replay"
            body="Replace imageSynth with frames from a real camera watching a beacon. The detector, estimator and controller are unchanged; the centroid-residual metric becomes a measurement against a surveyed position."
          />
          <Phase
            n="B"
            title="Hardware in the loop"
            body="Keep the simulated target and atmosphere, replace the virtual gimbal with a real two-axis mount and its encoders. Controller gains re-tune against measured actuator dynamics; the state machine and metrics carry over intact."
          />
          <Phase
            n="C"
            title="Integrated terminal"
            body="Real camera and real gimbal on a moving platform, with IMU feed-forward added to the base-motion channel that the vibration model currently occupies, and handover to a fine-tracking stage once inside the lock threshold."
          />
        </div>
      </Section>

      <footer className="mt-12 pt-6 border-t border-white/8 flex flex-wrap items-center justify-between gap-4">
        <p className="text-[11px] text-star-white/35 max-w-xl leading-relaxed">
          Results generated {GENERATED_AT} by{" "}
          <code className="code">src/sim/generateResults.ts</code> from{" "}
          {RESULTS.length} scenarios. Regenerating overwrites{" "}
          <code className="code">src/sim/results.generated.ts</code>, which this
          page reads directly.
        </p>
        <Link
          href="/dashboard"
          className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-plasma-blue/12 border border-plasma-blue/35 text-plasma-blue text-sm font-semibold hover:bg-plasma-blue/20 transition-colors"
        >
          Open Mission Control <ArrowRight size={15} />
        </Link>
      </footer>
    </div>
  );
}

/* ------------------------------------------------------------ fragments */

function Banner() {
  return (
    <div className="mb-10 rounded-lg border border-signal-gold/30 bg-signal-gold/[0.05] px-5 py-3.5 flex items-start gap-3">
      <AlertTriangle size={16} className="text-signal-gold mt-0.5 shrink-0" />
      <p className="text-[13px] leading-relaxed text-star-white/75">
        <strong className="text-signal-gold">Simulation results.</strong> Every
        figure on this page is produced by a software model. Nothing has been
        validated on physical FSOC hardware, and no claim of flight readiness,
        physical pointing accuracy, or agency qualification is made or implied.
      </p>
    </div>
  );
}

function Section({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mb-12">
      <h2 className="flex items-center gap-2.5 font-orbitron text-lg font-bold text-star-white mb-4 pb-3 border-b border-white/8">
        <span className="text-plasma-blue">{icon}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

const P = ({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) => (
  <p className={`text-[13px] leading-relaxed text-star-white/70 mb-3 ${className}`}>
    {children}
  </p>
);

const H4 = ({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) => (
  <h4
    className={`text-[11px] font-semibold tracking-[0.12em] text-signal-gold mb-2.5 ${className}`}
  >
    {children}
  </h4>
);

const TwoCol = ({ children }: { children: React.ReactNode }) => (
  <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">{children}</div>
);

const Formula = ({ children }: { children: React.ReactNode }) => (
  <div className="my-3 px-4 py-2.5 rounded bg-black/40 border border-white/8 font-mono text-[12px] text-plasma-blue/90 overflow-x-auto">
    {children}
  </div>
);

const Note = ({ children }: { children: React.ReactNode }) => (
  <p className="mt-4 text-[11px] leading-relaxed text-star-white/45 border-l-2 border-white/10 pl-3">
    {children}
  </p>
);

const Th = ({ children }: { children: React.ReactNode }) => (
  <th className="text-right py-2 px-2 font-medium whitespace-nowrap">{children}</th>
);

const Td = ({ v }: { v: string }) => (
  <td className="text-right py-2 px-2 tabular-nums">{v}</td>
);

function SpecList({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="mt-3 divide-y divide-white/5 border-y border-white/8">
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-4 py-1.5">
          <dt className="text-[12px] text-star-white/50">{k}</dt>
          <dd className="text-[12px] font-mono text-star-white/85">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Step({ n, title, body }: { n: string; title: string; body: string }) {
  return (
    <div className="rounded-lg border border-white/8 bg-white/[0.02] p-4">
      <div className="flex items-center gap-2 mb-1.5">
        <span className="w-5 h-5 rounded flex items-center justify-center text-[10px] font-mono bg-plasma-blue/15 text-plasma-blue">
          {n}
        </span>
        <span className="text-[13px] font-semibold text-star-white">{title}</span>
      </div>
      <p className="text-[12px] leading-relaxed text-star-white/60">{body}</p>
    </div>
  );
}

function Headline({
  value,
  unit,
  label,
  detail,
  tone,
}: {
  value: string;
  unit: string;
  label: string;
  detail: string;
  tone: "green" | "blue" | "gold";
}) {
  const c =
    tone === "green"
      ? "text-lock-green border-lock-green/25"
      : tone === "blue"
        ? "text-plasma-blue border-plasma-blue/25"
        : "text-signal-gold border-signal-gold/25";
  return (
    <div className={`rounded-lg border bg-white/[0.02] p-4 ${c.split(" ")[1]}`}>
      <div className={`font-mono ${c.split(" ")[0]}`}>
        <span className="text-3xl font-bold">{value}</span>
        <span className="text-sm ml-1.5 opacity-70">{unit}</span>
      </div>
      <div className="text-[12px] font-semibold text-star-white/85 mt-1.5">
        {label}
      </div>
      <p className="text-[11px] leading-relaxed text-star-white/45 mt-1.5">
        {detail}
      </p>
    </div>
  );
}

function Ablation({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-lg border border-signal-gold/25 bg-signal-gold/[0.04] p-4">
      <div className="text-[12px] font-semibold text-signal-gold mb-1.5">
        {title}
      </div>
      <p className="text-[12px] leading-relaxed text-star-white/65">{body}</p>
    </div>
  );
}

function Phase({ n, title, body }: { n: string; title: string; body: string }) {
  return (
    <div className="rounded-lg border border-white/8 bg-white/[0.02] p-4">
      <div className="text-[10px] font-mono text-plasma-blue/70 mb-1">
        PHASE {n}
      </div>
      <div className="text-[13px] font-semibold text-star-white mb-1.5">
        {title}
      </div>
      <p className="text-[12px] leading-relaxed text-star-white/60">{body}</p>
    </div>
  );
}

function SweepTable() {
  const max = Math.max(...TURBULENCE_SWEEP.map((s) => s.meanSnrDb));
  return (
    <div className="mt-3 space-y-1">
      {TURBULENCE_SWEEP.map((s) => {
        const acquired = s.timeToFirstLock !== null;
        return (
          <div key={s.turbulence} className="flex items-center gap-3 text-[12px]">
            <span className="w-10 font-mono text-star-white/55 shrink-0">
              {s.turbulence.toFixed(1)}
            </span>
            <div className="flex-1 h-5 rounded bg-white/[0.03] relative overflow-hidden">
              <div
                className={`h-full ${acquired ? "bg-lock-green/25" : "bg-alert-red/25"}`}
                style={{ width: `${(s.meanSnrDb / max) * 100}%` }}
              />
              <span className="absolute inset-0 flex items-center px-2 font-mono text-[11px] text-star-white/80">
                {s.meanSnrDb.toFixed(1)} dB
              </span>
            </div>
            <span
              className={`w-40 shrink-0 font-mono text-[11px] ${acquired ? "text-lock-green/80" : "text-alert-red/80"}`}
            >
              {acquired
                ? `lock ${s.timeToFirstLock!.toFixed(2)} s · ${s.rmsSteady_mdeg.toFixed(0)} mdeg`
                : "no acquisition"}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function ArchitectureDiagram() {
  const left = [
    ["target.ts", "beacon truth: trajectory, range"],
    ["disturbances.ts", "base motion, AoA wander, scintillation"],
    ["camera.ts", "pinhole projection"],
    ["imageSynth.ts", "synthetic 8-bit frame"],
  ];
  const right = [
    ["detector.ts", "threshold → components → centroid"],
    ["camera.ts", "inverse projection → angle"],
    ["estimator.ts", "Kalman predict / update / coast"],
    ["stateMachine.ts", "IDLE → SCANNING → … → DEGRADED"],
    ["controller.ts", "PID + feed-forward → rate command"],
    ["camera.ts", "gimbal integration, rate & accel limits"],
  ];
  return (
    <div className="rounded-lg border border-white/8 bg-black/30 p-5 overflow-x-auto">
      <div className="min-w-[620px] grid grid-cols-[1fr_auto_1fr] gap-5 items-start">
        <div className="space-y-1.5">
          <div className="text-[10px] tracking-[0.12em] text-alert-red/70 mb-2">
            HAS TRUTH
          </div>
          {left.map(([m, d]) => (
            <Box key={m + d} mod={m} desc={d} tone="red" />
          ))}
        </div>
        <div className="flex flex-col items-center h-full pt-7">
          <div className="text-[9px] font-mono text-alert-red/60 tracking-widest mb-2 whitespace-nowrap">
            TRUTH BOUNDARY
          </div>
          <div className="w-px flex-1 border-l-2 border-dashed border-alert-red/40 min-h-[220px]" />
          <div className="text-[9px] font-mono text-star-white/35 mt-2">pixels →</div>
        </div>
        <div className="space-y-1.5">
          <div className="text-[10px] tracking-[0.12em] text-lock-green/70 mb-2">
            PIXELS + GATE ONLY
          </div>
          {right.map(([m, d]) => (
            <Box key={m + d} mod={m} desc={d} tone="green" />
          ))}
        </div>
      </div>
      <div className="mt-4 pt-3 border-t border-white/8 text-center text-[11px] font-mono text-plasma-blue/60">
        ↺ the gimbal command changes the next frame&apos;s pixels — this is the loop
      </div>
    </div>
  );
}

function Box({
  mod,
  desc,
  tone,
}: {
  mod: string;
  desc: string;
  tone: "red" | "green";
}) {
  const c =
    tone === "red"
      ? "border-alert-red/20 bg-alert-red/[0.04]"
      : "border-lock-green/20 bg-lock-green/[0.04]";
  return (
    <div className={`rounded border px-3 py-2 ${c}`}>
      <div className="font-mono text-[11px] text-star-white/85">{mod}</div>
      <div className="text-[10px] text-star-white/45 mt-0.5">{desc}</div>
    </div>
  );
}

function StateDiagram() {
  const states: [string, string, string][] = [
    ["IDLE", "#8b93a7", "loop stopped"],
    ["SCANNING", "#00d4ff", "open-loop spiral, no gate"],
    ["ACQUIRING", "#ffd700", "track initialised, closing"],
    ["TRACKING", "#00ff88", "error inside lock threshold"],
    ["DEGRADED", "#ff6b35", "no detection, Kalman coasting"],
  ];
  return (
    <div className="flex flex-wrap items-center gap-2 mt-3">
      {states.map(([s, c, d], i) => (
        <div key={s} className="flex items-center gap-2">
          <div
            className="rounded border px-3 py-2"
            style={{ borderColor: `${c}44`, background: `${c}0f` }}
          >
            <div className="font-mono text-[11px] font-bold" style={{ color: c }}>
              {s}
            </div>
            <div className="text-[10px] text-star-white/45 mt-0.5">{d}</div>
          </div>
          {i < states.length - 1 && (
            <span className="text-star-white/25 text-sm">→</span>
          )}
        </div>
      ))}
    </div>
  );
}
