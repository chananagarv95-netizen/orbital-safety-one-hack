"use client";

/**
 * The hero element: the synthetic camera feed.
 *
 * The pixels drawn here are the SAME Uint8ClampedArray the detector consumed
 * this frame — `engine.synth.gray`. There is no second, prettier rendering
 * path. Overlays are drawn on top in display space:
 *
 *   - boresight reticle (where the camera is pointing)
 *   - detected centroid, sub-pixel, from the detector
 *   - tracking gate (the Kalman prediction the detector was allowed to use)
 *   - rejected/accepted candidate bounding boxes
 *   - optional ground-truth marker, clearly labelled as an overlay
 *
 * Painting is imperative and runs from the simulation's rAF loop.
 */

import { useEffect, useRef, useState } from 'react';
import { Painter } from '@/hooks/useTrackingSim';
import { TrackingEngine } from '@/sim/engine';
import { FSOCFrame } from '@/sim/types';
import { grayToRgba } from '@/sim/imageSynth';
import { STATE_META } from '@/sim/stateMachine';
import { IFOV_DEG, SENSOR, TRACK } from '@/sim/config';

const SCALE = 2;
const DW = SENSOR.width * SCALE;
const DH = SENSOR.height * SCALE;

export default function CameraView({
  register,
  engine,
}: {
  register: (p: Painter) => () => void;
  engine: TrackingEngine;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [showTruth, setShowTruth] = useState(true);
  const [showCandidates, setShowCandidates] = useState(true);
  const showTruthRef = useRef(showTruth);
  const showCandRef = useRef(showCandidates);
  showTruthRef.current = showTruth;
  showCandRef.current = showCandidates;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    // Offscreen buffer at native sensor resolution; scaled up on blit so the
    // viewer sees real pixels rather than an interpolated smear.
    const off = document.createElement('canvas');
    off.width = SENSOR.width;
    off.height = SENSOR.height;
    const offCtx = off.getContext('2d', { alpha: false });
    if (!offCtx) return;
    const imageData = offCtx.createImageData(SENSOR.width, SENSOR.height);
    const rgba = imageData.data as unknown as Uint8ClampedArray;

    const paint: Painter = (frame: FSOCFrame, eng: TrackingEngine) => {
      grayToRgba(eng.synth.gray, rgba);
      offCtx.putImageData(imageData, 0, 0);

      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(off, 0, 0, DW, DH);

      const meta = STATE_META[frame.track.state];

      // ---- sensor border + graticule -----------------------------------
      ctx.strokeStyle = 'rgba(0,212,255,0.30)';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, DW - 2, DH - 2);

      ctx.strokeStyle = 'rgba(0,212,255,0.18)';
      ctx.lineWidth = 1;
      for (let i = 1; i < 6; i++) {
        const x = (DW / 6) * i;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, 8);
        ctx.moveTo(x, DH);
        ctx.lineTo(x, DH - 8);
        ctx.stroke();
      }
      for (let i = 1; i < 5; i++) {
        const y = (DH / 5) * i;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(8, y);
        ctx.moveTo(DW, y);
        ctx.lineTo(DW - 8, y);
        ctx.stroke();
      }

      // ---- boresight reticle -------------------------------------------
      const cx = DW / 2;
      const cy = DH / 2;
      ctx.strokeStyle = 'rgba(232,230,240,0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - 26, cy);
      ctx.lineTo(cx - 8, cy);
      ctx.moveTo(cx + 8, cy);
      ctx.lineTo(cx + 26, cy);
      ctx.moveTo(cx, cy - 26);
      ctx.lineTo(cx, cy - 8);
      ctx.moveTo(cx, cy + 8);
      ctx.lineTo(cx, cy + 26);
      ctx.stroke();
      // Lock threshold ring, in real angular units.
      const lockPx = (TRACK.lockEnter / IFOV_DEG) * SCALE;
      ctx.strokeStyle = 'rgba(232,230,240,0.22)';
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.arc(cx, cy, lockPx, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // ---- candidate boxes ---------------------------------------------
      if (showCandRef.current) {
        const boxes = eng.detector.candidateBoxes;
        ctx.strokeStyle = 'rgba(255,215,0,0.42)';
        ctx.lineWidth = 1;
        for (let i = 0; i < boxes.length; i += 4) {
          ctx.strokeRect(
            boxes[i] * SCALE - 2,
            boxes[i + 1] * SCALE - 2,
            boxes[i + 2] * SCALE + 4,
            boxes[i + 3] * SCALE + 4,
          );
        }
      }

      // ---- tracking gate -----------------------------------------------
      if (frame.estimate.valid && frame.track.state !== 'SCANNING') {
        const gr =
          Math.min(
            TRACK.gateMax,
            Math.max(
              TRACK.gateMin,
              (frame.estimate.sigma_mdeg / 1000 / IFOV_DEG) * TRACK.gateSigmaK + 10,
            ),
          ) * SCALE;
        // The gate is centred on the projected Kalman prediction, which is
        // where the detector was told to look.
        const gu = cx + (frame.estimate.azErr_mdeg / 1000 / IFOV_DEG) * SCALE;
        const gv = cy - (frame.estimate.elErr_mdeg / 1000 / IFOV_DEG) * SCALE;
        ctx.strokeStyle = frame.estimate.coasting
          ? 'rgba(255,107,53,0.85)'
          : 'rgba(0,212,255,0.5)';
        ctx.lineWidth = frame.estimate.coasting ? 2 : 1;
        ctx.setLineDash(frame.estimate.coasting ? [6, 4] : [2, 3]);
        ctx.beginPath();
        ctx.arc(gu, gv, gr, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // ---- ground truth (overlay only) ---------------------------------
      if (showTruthRef.current && frame.truth.visible) {
        const tu = frame.truth.u * SCALE;
        const tv = frame.truth.v * SCALE;
        ctx.strokeStyle = 'rgba(255,45,85,0.75)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(tu, tv, 13, 0, Math.PI * 2);
        ctx.stroke();
      }

      // ---- detection ----------------------------------------------------
      if (frame.detection) {
        const du = frame.detection.u * SCALE;
        const dv = frame.detection.v * SCALE;
        ctx.strokeStyle = meta.color;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(du - 20, dv);
        ctx.lineTo(du - 6, dv);
        ctx.moveTo(du + 6, dv);
        ctx.lineTo(du + 20, dv);
        ctx.moveTo(du, dv - 20);
        ctx.lineTo(du, dv - 6);
        ctx.moveTo(du, dv + 6);
        ctx.lineTo(du, dv + 20);
        ctx.stroke();
        ctx.strokeRect(du - 9, dv - 9, 18, 18);

        ctx.font = '11px ui-monospace, monospace';
        ctx.fillStyle = meta.color;
        ctx.fillText(
          `${frame.detection.snrDb.toFixed(1)} dB`,
          Math.min(du + 13, DW - 62),
          Math.max(dv - 13, 14),
        );
      }

      // ---- corner HUD ---------------------------------------------------
      ctx.font = '11px ui-monospace, monospace';
      ctx.fillStyle = 'rgba(232,230,240,0.75)';
      ctx.fillText(
        `AZ ${(frame.camera.az_mdeg / 1000).toFixed(3)}°  EL ${(frame.camera.el_mdeg / 1000).toFixed(3)}°`,
        10,
        DH - 12,
      );
      ctx.fillText(
        `FOV ${SENSOR.fovX.toFixed(1)}° × ${SENSOR.fovY.toFixed(1)}°   ${SENSOR.width}×${SENSOR.height}`,
        10,
        16,
      );
      const rt = `SEQ ${frame.seq}`;
      ctx.fillText(rt, DW - ctx.measureText(rt).width - 10, 16);

      ctx.fillStyle = meta.color;
      const st = frame.track.state;
      ctx.fillText(st, DW - ctx.measureText(st).width - 10, DH - 12);
    };

    return register(paint);
  }, [register]);

  return (
    <div className="relative">
      <div className="relative rounded-lg overflow-hidden border border-plasma-blue/20 bg-black flex justify-center">
        <canvas
          ref={canvasRef}
          width={DW}
          height={DH}
          className="w-full h-auto block mx-auto"
          style={{ imageRendering: 'pixelated', maxHeight: 'clamp(300px, 46vh, 560px)', width: 'auto', maxWidth: '100%' }}
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] font-mono text-star-white/55">
        <LegendSwatch color="#e8e6f0" label="Boresight + lock ring" />
        <LegendSwatch color="#00ff88" label="Detected centroid" />
        <LegendSwatch color="#00d4ff" label="Kalman gate" dashed />
        <LegendSwatch color="#ffd700" label="Candidate blobs" />
        <LegendSwatch color="#ff2d55" label="Ground truth (overlay)" />

        <label className="flex items-center gap-1.5 cursor-pointer ml-auto">
          <input
            type="checkbox"
            checked={showCandidates}
            onChange={(e) => setShowCandidates(e.target.checked)}
            className="accent-signal-gold"
          />
          candidates
        </label>
        <label className="flex items-center gap-1.5 cursor-pointer">
          <input
            type="checkbox"
            checked={showTruth}
            onChange={(e) => setShowTruth(e.target.checked)}
            className="accent-alert-red"
          />
          truth overlay
        </label>
      </div>
    </div>
  );
}

function LegendSwatch({
  color,
  label,
  dashed,
}: {
  color: string;
  label: string;
  dashed?: boolean;
}) {
  return (
    <span className="flex items-center gap-1.5">
      <span
        className="inline-block w-4 h-0"
        style={{
          borderTop: `2px ${dashed ? 'dashed' : 'solid'} ${color}`,
        }}
      />
      {label}
    </span>
  );
}
