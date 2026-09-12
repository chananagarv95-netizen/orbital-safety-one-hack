"use client";

import type { DisturbanceSettings, FSOCFrame } from "@/sim/types";
import { SIM_CONSTANTS } from "@/sim/results.generated";
import { deriveErrorDrivers, type DriverTone } from "@/lib/telemetry/supervisor";

const toneClass: Record<DriverTone, string> = {
  good: "text-lock-green",
  warn: "text-signal-gold",
  bad: "text-alert-red",
  neutral: "text-star-white/70",
};

export default function ErrorDriversPanel({
  frame,
  settings,
}: {
  frame: FSOCFrame | null;
  settings: DisturbanceSettings;
}) {
  const drivers = deriveErrorDrivers(frame, settings);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        <ConfigStat label="SENSOR" value={`${SIM_CONSTANTS.sensorW}×${SIM_CONSTANTS.sensorH}`} sub="px synthetic camera" />
        <ConfigStat label="IFOV" value={`${SIM_CONSTANTS.ifovMdeg}`} sub="mdeg / px" />
        <ConfigStat label="LOCK ENTER" value={`${SIM_CONSTANTS.lockEnterMdeg}`} sub="mdeg threshold" />
        <ConfigStat label="MAX COAST" value={`${SIM_CONSTANTS.maxCoast}`} sub="s before search" />
      </div>

      <div>
        <div className="mb-2 text-[9px] font-mono text-star-white/35">ERROR DRIVERS</div>
        <div className="space-y-2">
          {drivers.map((driver) => (
            <div key={driver.label} className="rounded-md border border-white/7 bg-black/20 p-3">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-[11px] text-star-white/55">{driver.label}</span>
                <span className={`font-mono text-[12px] ${toneClass[driver.tone]}`}>{driver.value}</span>
              </div>
              <p className="mt-1.5 text-[10px] leading-relaxed text-star-white/35">{driver.detail}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function ConfigStat({
  label,
  value,
  sub,
}: {
  label: string;
  value: string | number;
  sub: string;
}) {
  return (
    <div className="rounded-md border border-white/7 bg-white/[0.02] px-3 py-2.5">
      <div className="text-[9px] font-mono text-star-white/35">{label}</div>
      <div className="mt-1 font-mono text-sm text-star-white/85">{value}</div>
      <div className="mt-0.5 text-[9px] text-star-white/30">{sub}</div>
    </div>
  );
}
