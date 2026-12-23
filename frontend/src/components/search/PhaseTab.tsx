import React, { useMemo, useState } from "react";
import { Colorbar, Segmented } from "@/components/kit";
import { compact, fixed } from "@/lib/format";
import { createPhaseMapLayout, DIVERGING_COLORSCALE } from "@/lib/plotUtils";
import { mapStats, phaseDisplay, scaleBound, type PhaseKind } from "@/lib/runMaps";
import { showsPhase } from "@/lib/runMetrics";
import type { AnalysisRun } from "@/types/session";
import { PlotArea } from "./PlotArea";
import { ViewerMessage } from "./ViewerMessage";

const KINDS: { value: PhaseKind; label: string }[] = [
  { value: "notiltdef", label: "Without tip, tilt, defocus" },
  { value: "notilt", label: "Without tip, tilt" },
];

export const PhaseTab: React.FC<{ run: AnalysisRun }> = ({ run }) => {
  const [kind, setKind] = useState<PhaseKind>("notiltdef");
  const { results, config_info } = run.response;
  const z = useMemo(() => phaseDisplay(results, kind), [results, kind]);
  const bound = scaleBound([mapStats(z).peak]);

  const data = useMemo(
    () => [
      {
        z,
        type: "heatmap" as const,
        colorscale: DIVERGING_COLORSCALE,
        zmin: -bound,
        zmax: bound,
        showscale: false,
        hoverongaps: false,
        hoverinfo: "none" as const,
      },
    ],
    [z, bound]
  );
  const layout = useMemo(
    () => ({ ...createPhaseMapLayout(z.length, config_info.pdiam, ""), uirevision: run.id }),
    [z.length, config_info.pdiam, run.id]
  );

  if (z.length === 0) return <ViewerMessage>No phase map stored for this run.</ViewerMessage>;
  if (!showsPhase(run)) return <ViewerMessage>Phase not fitted.</ViewerMessage>;

  const rms =
    kind === "notiltdef" ? results.rms_stats.weighted_notiltdef : results.rms_stats.weighted_notilt;

  return (
    <>
      <PlotArea
        data={data}
        layout={layout}
        label="Phase map over the pupil"
        values={z}
        valueText={(v) => `${fixed(v, 1)} nm`}
        padding={8}
        className="bg-muted"
      />
      <div className="border-border shrink-0 border-t">
        <Segmented
          label="Phase shown"
          bordered={false}
          options={KINDS}
          value={kind}
          onChange={setKind}
          className="h-[35px]"
        />
      </div>
      <div className="border-border flex min-h-[54px] shrink-0 items-start gap-5 border-t px-4 py-[9px]">
        <p className="shrink-0 text-[12px] leading-[17px] whitespace-nowrap">
          {run.flags.phase_flag ? "Phase" : "Phase of the starting run, not fitted"}
          <br />
          <strong className="font-semibold">{rms.toFixed(1)} nm rms, weighted</strong>
        </p>
        <Colorbar
          label="Phase"
          colorscale={DIVERGING_COLORSCALE}
          ticks={[`−${compact(bound)}`, "0", `+${compact(bound)} nm`]}
          className="min-w-0 flex-1"
        />
      </div>
    </>
  );
};
