import { ArrowDown01Icon, ArrowUp01Icon } from "@hugeicons/core-free-icons";
import React, { useMemo, useState } from "react";
import Plot from "react-plotly.js";
import { scientificPlotConfig } from "../../lib/plotUtils";
import {
  CORE_NORMALISED_MODES,
  modeName,
  modeNmRms,
  nollIndexOfMode,
  zernikeName,
} from "../../lib/runMetrics";
import type { PhaseResults } from "../../types/session";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";

interface ModalCoefficientsChartProps {
  results: PhaseResults;
  basis: string; // config_info.basis_type: 'eigen', 'eigenfull', 'zernike' or 'zonal'
}

const COLLAPSED_MODES = 21;
const ZERNIKE_THUMBNAILS = 55; // frontend/public/zernike-modes/Z01..Z55.png

const describeMode = (mode: number, basis: string, inNm: boolean): string => {
  const name = modeName(mode, basis);
  const label = basis === "zernike" ? name : name ? `Mode ${mode} · ${name}` : `Mode ${mode}`;
  if (!inNm) return label;
  return `${label}<br>${mode <= CORE_NORMALISED_MODES ? "core's Zernike normalisation" : "weighted RMS"}`;
};

/**
 * Bar chart of the fitted modal coefficients, in nm rms per mode (modeNmRms: modes 1-3 =
 * the core's Zernike-normalised tip/tilt/defocus, modes >= 4 = weighted RMS, as the
 * coefficient table and the exports). x = fitted mode number
 * (1 = tip); Zernike names and shapes only for the zernike basis, whose mode k is Noll
 * Z(k+1). Runs without phase_nm_rms (before Lot 3) fall back to raw basis coefficients.
 */
export const ModalCoefficientsChart: React.FC<ModalCoefficientsChartProps> = ({
  results,
  basis,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [hoveredMode, setHoveredMode] = useState<number | null>(null);

  const nmRms = modeNmRms(results);
  const inNm = nmRms !== null && nmRms.length === results.phase.length;
  const values = inNm ? nmRms : results.phase;
  const unit = inNm ? "nm rms" : "basis units";

  const displayCount = isExpanded ? values.length : Math.min(values.length, COLLAPSED_MODES);

  const barData = useMemo(() => {
    const shown = values.slice(0, displayCount);
    const modes = shown.map((_, idx) => idx + 1);
    return [
      {
        x: modes,
        y: shown,
        customdata: modes.map((mode) => describeMode(mode, basis, inNm)),
        type: "bar" as const,
        marker: {
          // Same sign convention as the phase maps: red = positive, blue = negative
          color: shown.map((v) =>
            v >= 0 ? "rgba(178, 24, 43, 0.65)" : "rgba(33, 102, 172, 0.65)"
          ),
        },
        hovertemplate: inNm
          ? "%{customdata}<br>%{y:.1f} nm rms<extra></extra>"
          : "%{customdata}<br>%{y:.3e} (basis units)<extra></extra>",
      },
    ];
  }, [values, displayCount, basis, inNm]);

  const layout = useMemo(
    () => ({
      xaxis: {
        title: { text: "Fitted mode (1 = tip, 2 = tilt, 3 = defocus)" },
        tickmode: "auto" as const,
        rangemode: "tozero" as const,
      },
      yaxis: {
        title: { text: inNm ? "RMS per mode (nm)" : "Coefficient (basis units)" },
        zeroline: true,
      },
      // Hover the whole column: modes fitted at ~0 nm have no bar to point at
      hovermode: "x" as const,
      margin: { l: 60, r: 20, t: 20, b: 50 },
      paper_bgcolor: "rgba(0,0,0,0)",
      plot_bgcolor: "rgba(0,0,0,0)",
      autosize: true,
      height: 300,
    }),
    [inNm]
  );

  const config = useMemo(() => ({ ...scientificPlotConfig, displayModeBar: false }), []);

  if (basis === "zonal") {
    return (
      <p className="text-muted-foreground text-xs">
        Zonal basis: the phase is fitted pixel by pixel, there are no modal coefficients to plot.
      </p>
    );
  }

  const hoveredNoll = hoveredMode !== null ? nollIndexOfMode(hoveredMode, basis) : null;
  const thumbnailUrl =
    hoveredNoll !== null && hoveredNoll <= ZERNIKE_THUMBNAILS
      ? `/zernike-modes/Z${hoveredNoll.toString().padStart(2, "0")}.png`
      : null;

  return (
    <Card className="border-accent-pink/20" data-testid="modal-coefficients-chart">
      <CardHeader className="bg-accent-pink/5 pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CardTitle className="text-accent-pink text-sm">Modal Coefficients ({unit})</CardTitle>
            <Badge variant="outline" className="text-xs">
              {basis === "zernike" ? "Zernike basis (mode k = Noll Z(k+1))" : `${basis} basis`}
            </Badge>
          </div>
          {values.length > COLLAPSED_MODES && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setIsExpanded(!isExpanded)}
              icon={isExpanded ? ArrowUp01Icon : ArrowDown01Icon}
            >
              {isExpanded ? `Show modes 1-${COLLAPSED_MODES}` : `Show all ${values.length} modes`}
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="p-4">
        <div className={basis === "zernike" ? "grid grid-cols-3 gap-4" : ""}>
          <div className={basis === "zernike" ? "col-span-2" : ""}>
            <Plot
              data={barData}
              layout={layout}
              config={config}
              onHover={(event) => {
                const point = event.points?.[0];
                if (point) setHoveredMode(point.x as number);
              }}
              onUnhover={() => setHoveredMode(null)}
              useResizeHandler
              className="w-full"
              style={{ width: "100%", height: 300 }}
            />
          </div>

          {basis === "zernike" && (
            <div className="flex flex-col items-center justify-center rounded border p-2">
              {thumbnailUrl && hoveredNoll !== null ? (
                <div className="w-full">
                  <img
                    src={thumbnailUrl}
                    alt={`Zernike mode Z${hoveredNoll}`}
                    className="h-auto w-full"
                    onError={(e) => {
                      (e.target as HTMLImageElement).style.display = "none";
                    }}
                  />
                  <p className="text-muted-foreground mt-2 text-xs">
                    Z{hoveredNoll} · {zernikeName(hoveredNoll)}
                  </p>
                  <p className="text-muted-foreground text-[10px]">
                    x → right, y → up (as diversity.py); red = positive
                  </p>
                </div>
              ) : (
                <p className="text-muted-foreground text-center text-xs">
                  {hoveredNoll !== null
                    ? `No thumbnail beyond Z${ZERNIKE_THUMBNAILS}`
                    : "Hover over a mode to see its shape"}
                </p>
              )}
            </div>
          )}
        </div>
        {inNm && (
          <p className="text-muted-foreground mt-2 text-xs">
            Modes 1-3 (tip, tilt, defocus): the core&apos;s own values (Zernike normalisation, as in
            its tip/tilt/defocus table). Modes ≥ 4: RMS of the mode over the pupil, weighted by the
            pupil illumination.
          </p>
        )}
        {!inNm && (
          <p className="text-muted-foreground mt-2 text-xs">
            Run computed before nm rms per mode were available: raw coefficients of the modal basis
            (no physical unit). Re-run to get nm rms.
          </p>
        )}
      </CardContent>
    </Card>
  );
};
