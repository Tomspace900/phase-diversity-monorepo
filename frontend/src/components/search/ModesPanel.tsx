import React, { useMemo, useState } from "react";
import { PanelHeader } from "@/components/kit";
import { compact } from "@/lib/format";
import { scaleBound } from "@/lib/runMaps";
import {
  CORE_NORMALISED_MODES,
  formatMode,
  modeLabel,
  modeName,
  modeValues,
  nollIndexOfMode,
  runWfeNm,
} from "@/lib/runMetrics";
import type { AnalysisRun } from "@/types/session";
import { cn } from "@/lib/utils";

const ZERNIKE_THUMBNAILS = 55; // frontend/public/zernike-modes/Z01..Z55.png

const ZernikeShape: React.FC<{ mode: number }> = ({ mode }) => {
  const noll = nollIndexOfMode(mode, "zernike") ?? 0;
  return (
    <div className="border-border flex h-[76px] shrink-0 items-center gap-3 border-t px-3">
      {noll <= ZERNIKE_THUMBNAILS && (
        <img
          src={`/zernike-modes/Z${String(noll).padStart(2, "0")}.png`}
          alt={`Shape of Z${noll}, red is positive`}
          className="h-16"
        />
      )}
      <span className="text-[12px] leading-[17px]">{modeName(mode, "zernike")}</span>
    </div>
  );
};

/** Signed value of each mode of the opened run */
export const ModesPanel: React.FC<{ run: AnalysisRun | null }> = React.memo(({ run }) => {
  const [pointed, setPointed] = useState(1);
  const basis = run?.response.config_info.basis_type ?? "";
  const { values, unit } = useMemo(
    () => (run ? modeValues(run.response.results) : { values: [], unit: "nm rms" as const }),
    [run]
  );
  const bound = scaleBound(values.map(Math.abs));
  const notFitted = run !== null && runWfeNm(run) === null && values.every((v) => v === 0);
  const empty = !run
    ? "No run selected."
    : notFitted
      ? "Phase not fitted."
      : basis === "zonal"
        ? "Zonal basis: the phase is fitted point by point, there are no modes."
        : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PanelHeader bordered title="Modes" className="px-3">
        {basis !== "zonal" && (
          <span className="text-muted-foreground whitespace-nowrap">
            {unit === "nm rms" ? "nm rms per mode" : "basis units"}
          </span>
        )}
      </PanelHeader>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2.5">
        {empty ? (
          <p className="text-muted-foreground text-[13px]">{empty}</p>
        ) : (
          <ol>
            {values.map((v, i) => {
              const mode = i + 1;
              const width = Math.max((Math.abs(v) / bound) * 50, 0.4);
              const noll = nollIndexOfMode(mode, basis);
              return (
                <li
                  key={mode}
                  title={modeName(mode, basis) || `mode ${mode}`}
                  onPointerEnter={() => setPointed(mode)}
                  className="hover:bg-muted flex h-4 items-center gap-2 font-mono text-[12px] leading-4"
                >
                  <span className="text-muted-foreground min-w-4 text-right">{mode}</span>
                  <span className="relative h-2.5 min-w-0 flex-1">
                    <span
                      className={cn(
                        "absolute inset-y-0",
                        i < CORE_NORMALISED_MODES ? "bg-muted-foreground" : "bg-primary"
                      )}
                      style={{ left: `${v >= 0 ? 50 : 50 - width}%`, width: `${width}%` }}
                    />
                    <span className="bg-foreground absolute inset-y-0 left-1/2 w-px" />
                  </span>
                  <span className={cn("text-right", unit === "nm rms" ? "w-[42px]" : "w-[62px]")}>
                    {formatMode(v, unit)}
                  </span>
                  <span className="text-muted-foreground w-[46px] font-sans">
                    {noll ? `Z${noll}` : modeLabel(mode)}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </div>
      {!empty && basis === "zernike" && <ZernikeShape mode={Math.min(pointed, values.length)} />}
      {!empty && (
        <p className="text-muted-foreground shrink-0 px-3 pt-1.5 pb-2.5 text-[12px] leading-4">
          Bars: ±{compact(bound)} {unit === "nm rms" ? "nm" : unit}
          <br />
          {unit === "nm rms" ? (
            <>
              1–3: Zernike normalisation
              <br />4 and above: weighted
            </>
          ) : (
            "Run of an old version: raw coefficients, without physical unit"
          )}
        </p>
      )}
    </div>
  );
});
ModesPanel.displayName = "ModesPanel";
