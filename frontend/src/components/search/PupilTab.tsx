import React, { useMemo, useState } from "react";
import { Colorbar, Segmented } from "@/components/kit";
import { compact, fixed } from "@/lib/format";
import { createPhaseMapLayout, toDisplay } from "@/lib/plotUtils";
import { GREY_COLORSCALE } from "@/lib/raster";
import { mapStats } from "@/lib/runMaps";
import type { AnalysisRun } from "@/types/session";
import { PlotArea } from "./PlotArea";

type PupilView = "pupil" | "before" | "after";

const VIEWS: { value: PupilView; label: string }[] = [
  { value: "after", label: "Illumination, fitted" },
  { value: "before", label: "At the start" },
  { value: "pupil", label: "Pupil" },
];

export const PupilTab: React.FC<{ run: AnalysisRun }> = ({ run }) => {
  const [view, setView] = useState<PupilView>("after");
  const { results, config_info, illumination_image } = run.response;
  const map = view === "pupil" ? results.pupilmap : results.pupillum;
  const z = useMemo(() => toDisplay(map), [map]);
  const { min, max } = mapStats(z);

  const data = useMemo(
    () => [
      {
        z,
        type: "heatmap" as const,
        colorscale: "Greys",
        zmin: min,
        zmax: max,
        showscale: false,
        hoverinfo: "none" as const,
      },
    ],
    [z, min, max]
  );
  const layout = useMemo(
    () => ({ ...createPhaseMapLayout(z.length, config_info.pdiam, ""), uirevision: run.id }),
    [z.length, config_info.pdiam, run.id]
  );

  const illum = view === "before" ? (run.config.initial_illum ?? run.config.illum) : results.illum;
  const title =
    view === "pupil"
      ? "Pupil"
      : view === "before"
        ? "Illumination at the start of the run"
        : run.flags.illum_flag
          ? "Illumination after the fit"
          : "Illumination, not fitted: same as the start";

  return (
    <>
      {view === "before" ? (
        // Only stored as an image: same crop around the pupil as the maps
        <div className="bg-muted [container-type:size] flex min-h-0 flex-1 items-center justify-center">
          <div
            style={{ width: "min(100cqw - 16px, 100cqh - 16px)" }}
            className="flex aspect-square items-center justify-center overflow-hidden"
          >
            <img
              src={illumination_image}
              alt="Illumination at the start of the run"
              style={{ width: `${(100 * z.length) / (1.1 * config_info.pdiam)}%` }}
              className="max-w-none shrink-0 [image-rendering:pixelated]"
            />
          </div>
        </div>
      ) : (
        <PlotArea
          data={data}
          layout={layout}
          label={title}
          values={z}
          valueText={(v) => fixed(v, 4)}
          padding={8}
          className="bg-muted"
        />
      )}
      <div className="border-border shrink-0 border-t">
        <Segmented
          label="Map shown"
          bordered={false}
          options={VIEWS}
          value={view}
          onChange={setView}
          className="h-[35px]"
        />
      </div>
      <div className="border-border flex min-h-[54px] shrink-0 items-start gap-5 border-t px-4 py-[9px]">
        <p className="min-w-0 flex-1 text-[12px] leading-[17px]">
          {title}
          <br />
          <strong className="font-semibold">
            {view === "pupil"
              ? `diameter ${config_info.pdiam.toFixed(1)} px, obscuration ${compact(run.config.obscuration)}`
              : `coefficients ${illum.map((v) => fixed(v, 3)).join(", ")}`}
          </strong>
        </p>
        {view !== "before" && (
          <Colorbar
            label={title}
            colorscale={GREY_COLORSCALE}
            ticks={[compact(min), compact(max)]}
            className="w-[140px] shrink-0"
          />
        )}
      </div>
    </>
  );
};
