import React, { useEffect, useMemo, useState } from "react";
import { useSetup } from "@/contexts/SetupContext";
import { defocusText, fieldUnit } from "@/lib/setupFields";
import { Segmented } from "@/components/kit";
import { adu } from "@/lib/format";
import { createBasicSquareLayout } from "@/lib/plotUtils";
import { applyContrast } from "@/lib/raster";
import { greyRange, psfDisplay } from "@/lib/runMaps";
import type { AnalysisRun } from "@/types/session";
import { PlotArea } from "./PlotArea";

const PERIOD_MS = 500;

const prefersStill = (): boolean => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Alternates the observed and the model image, with one grey scale. Starts by itself, except with
 * reduced motion: one change per click then.
 */
export const BlinkTab: React.FC<{
  run: AnalysisRun;
  contrast: number;
  /** Image shown, also chosen by a click in the list of images */
  index: number;
  onIndexChange: (index: number) => void;
}> = ({ run, contrast, index, onIndexChange }) => {
  const { origin_images, model_images, background, defoc_z } = run.response.results;
  const { units } = useSetup();
  const unit = fieldUnit("defoc_z.0", units);
  const [isPlaying, setIsPlaying] = useState(() => !prefersStill());
  const [showsModel, setShowsModel] = useState(false);

  useEffect(() => {
    if (!isPlaying) return;
    const timer = setInterval(() => setShowsModel((shown) => !shown), PERIOD_MS);
    return () => clearInterval(timer);
  }, [isPlaying]);

  const [observed, model] = useMemo(() => {
    const level = background[index] ?? 0;
    const pair = [origin_images[index], model_images[index]];
    const [low, high] = greyRange(pair, level);
    return pair.map((image) => {
      const values = psfDisplay(image, level);
      const data = [
        {
          z: values.map((row) => row.map((v) => applyContrast(v, contrast))),
          type: "heatmap" as const,
          colorscale: "Greys",
          zmin: applyContrast(low, contrast),
          zmax: applyContrast(high, contrast),
          showscale: false,
          hoverinfo: "none" as const,
        },
      ];
      return { values, data };
    });
  }, [origin_images, model_images, background, index, contrast]);

  const layout = useMemo(
    () => ({ ...createBasicSquareLayout(), uirevision: `${run.id}-${index}` }),
    [run.id, index]
  );
  const shown = showsModel ? "model" : "observed";
  const { values, data } = showsModel ? model : observed;

  return (
    <>
      <PlotArea
        data={data}
        values={values}
        valueText={(v) => `${adu(v)} ADU`}
        tag={showsModel ? "Model" : "Observed"}
        layout={layout}
        label={`${showsModel ? "Model" : "Observed"} image, defocus ${defocusText(defoc_z[index], units)} ${unit}`}
        className="bg-image"
      />
      <div className="border-border flex shrink-0 border-t">
        <Segmented
          label="Image shown"
          bordered={false}
          options={[
            { value: "observed", label: "Observed" },
            { value: "model", label: "Model" },
          ]}
          value={shown}
          onChange={(value) => {
            setIsPlaying(false);
            setShowsModel(value === "model");
          }}
          className="h-[35px] flex-[2]"
        />
        <Segmented
          label="Blink"
          bordered={false}
          options={[
            {
              value: "play",
              label: isPlaying ? "Pause" : prefersStill() ? "Switch" : "Play",
            },
          ]}
          value={"" as "play"}
          onChange={() => {
            if (!isPlaying && prefersStill()) setShowsModel(!showsModel);
            else setIsPlaying(!isPlaying);
          }}
          className="h-[35px] flex-1"
        />
      </div>
      <div className="border-border max-h-[142px] shrink-0 overflow-y-auto border-t">
        <Segmented
          label="Defocus"
          bordered={false}
          options={defoc_z.map((z, i) => ({
            value: String(i),
            label: `${defocusText(z, units)}${defoc_z.length > 5 ? "" : ` ${unit}`}`,
          }))}
          value={String(index)}
          onChange={(value) => onIndexChange(Number(value))}
          // Many images: several lines
          className="grid h-auto auto-rows-[35px] grid-cols-[repeat(auto-fit,minmax(68px,1fr))]"
        />
      </div>
    </>
  );
};
