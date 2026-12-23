import React, { useDeferredValue, useMemo } from "react";
import { useSetup } from "@/contexts/SetupContext";
import { defocusText, fieldUnit } from "@/lib/setupFields";
import { Colorbar } from "@/components/kit";
import { focusRing, focusRingInset } from "@/components/kit/styles";
import { compact } from "@/lib/format";
import { DIVERGING_COLORSCALE, toDisplay } from "@/lib/plotUtils";
import { differenceBound, greyRange, mapStats, psfDisplay } from "@/lib/runMaps";
import type { AnalysisRun, OpticalConfig, ParsedImages } from "@/types/session";
import { cn } from "@/lib/utils";
import { MapCanvas } from "@/components/maps/MapCanvas";

const Tag: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className,
}) => (
  <span
    className={cn(
      "bg-image text-image-foreground absolute left-2 px-1.5 py-0.5 font-mono text-[12px] leading-4 whitespace-nowrap",
      className
    )}
  >
    {children}
  </span>
);

const cellClass = cn("relative block cursor-pointer text-left", focusRingInset);

const RunRow: React.FC<{
  run: AnalysisRun;
  index: number;
  contrast: number;
  bound: number;
  onOpen: (index: number) => void;
}> = React.memo(({ run, index, contrast, bound, onOpen }) => {
  const { units } = useSetup();
  const { origin_images, model_images, image_differences, background, defoc_z } =
    run.response.results;
  const [observed, model, difference] = [
    origin_images[index],
    model_images[index],
    image_differences[index],
  ];
  const level = background[index] ?? 0;
  const maps = useMemo(
    () => ({
      observed: psfDisplay(observed, level),
      model: psfDisplay(model, level),
      difference: psfDisplay(difference),
      grey: greyRange([observed, model], level),
    }),
    [observed, model, difference, level]
  );
  const name = `${defocusText(defoc_z[index], units)} ${fieldUnit("defoc_z.0", units)}`;
  const { rms, peak } = mapStats(difference);
  const open = { onClick: () => onOpen(index), title: `Open ${name} in Blink` };

  return (
    <>
      <button type="button" {...open} className={cn("bg-image", cellClass)}>
        <MapCanvas
          z={maps.observed}
          range={maps.grey}
          colors="grey"
          contrast={contrast}
          label={`Observed, defocus ${name}`}
        />
        <Tag className="top-2">{name}</Tag>
      </button>
      <button type="button" {...open} className={cn("bg-image", cellClass)}>
        <MapCanvas
          z={maps.model}
          range={maps.grey}
          colors="grey"
          contrast={contrast}
          label={`Model, defocus ${name}`}
        />
      </button>
      <button
        type="button"
        onClick={open.onClick}
        title={`${open.title}. Observed − model over the whole image: rms ${compact(rms)}, max ${compact(peak)} ADU`}
        className={cn("bg-muted @container", cellClass)}
      >
        <MapCanvas
          z={maps.difference}
          range={[-bound, bound]}
          colors="diverging"
          label={`Difference, defocus ${name}`}
        />
        {/* Small cells: only on hover, and in Parameters */}
        <Tag className="bottom-2 hidden text-[11px] leading-[14px] @min-[132px]:block">
          rms {compact(rms)}
          <br />
          max {compact(peak)}
        </Tag>
      </button>
    </>
  );
});
RunRow.displayName = "RunRow";

/** Uploaded image: not shifted, unlike the images of a run */
const RawRow: React.FC<{ image: number[][]; name: string; contrast: number }> = React.memo(
  ({ image, name, contrast }) => {
    const z = useMemo(() => toDisplay(image), [image]);
    return (
      <>
        <div className="bg-image relative">
          <MapCanvas
            z={z}
            range={greyRange([image])}
            colors="grey"
            contrast={contrast}
            label={`Observed, ${name}`}
          />
          <Tag className="top-2">{name}</Tag>
        </div>
        <div className="bg-muted" />
        <div className="bg-muted" />
      </>
    );
  }
);
RawRow.displayName = "RawRow";

interface ImagesPanelProps {
  run: AnalysisRun | null;
  images: ParsedImages;
  config: OpticalConfig | null;
  contrast: number;
  onContrastChange: (contrast: number) => void;
  /** Click on an image of a run */
  onOpenImage: (index: number) => void;
}

/** Rows visible without scrolling, as in the mockup */
const VISIBLE_ROWS = 3;

export const ImagesPanel: React.FC<ImagesPanelProps> = React.memo(
  ({ run, images, config, contrast, onContrastChange, onOpenImage }) => {
    const { units } = useSetup();
    const deferredContrast = useDeferredValue(contrast);
    const count = images.images.length;
    const bound = useMemo(() => (run ? differenceBound([run]) : 1), [run]);
    // Square cells: the width of the panel, or what lets 3 rows (or all of them) fit, but
    // never below 90 px: a short window scrolls instead
    const width = `min(100cqw, max(270px, (100cqh - 36px) * ${3 / Math.min(count, VISIBLE_ROWS)}))`;

    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="[container-type:size] min-h-0 flex-1 [scrollbar-width:thin] overflow-x-hidden overflow-y-auto">
          <div className="border-border bg-background sticky top-0 z-10 h-9 border-b">
            <div style={{ width }} className="grid h-full grid-cols-3 items-center">
              {["Observed", "Model", "Difference"].map((title) => (
                <h2 key={title} className="truncate px-3 text-[13px] font-semibold">
                  {title}
                </h2>
              ))}
            </div>
          </div>
          <div style={{ width }} className="grid grid-cols-3 gap-px">
            {Array.from({ length: count }, (_, index) =>
              run ? (
                <RunRow
                  key={index}
                  run={run}
                  index={index}
                  contrast={deferredContrast}
                  bound={bound}
                  onOpen={onOpenImage}
                />
              ) : (
                <RawRow
                  key={index}
                  image={images.images[index]}
                  name={
                    config?.defoc_z[index] !== undefined
                      ? `${defocusText(config.defoc_z[index], units)} ${fieldUnit("defoc_z.0", units)}`
                      : `image ${index + 1}`
                  }
                  contrast={deferredContrast}
                />
              )
            )}
          </div>
        </div>

        <div className="border-border flex h-[46px] shrink-0 items-center gap-3 border-t px-3">
          <label htmlFor="contrast" className="text-[12px] whitespace-nowrap">
            Contrast α
          </label>
          <input
            id="contrast"
            type="range"
            min={0.1}
            max={1}
            step={0.05}
            value={contrast}
            onChange={(e) => onContrastChange(Number(e.target.value))}
            title="Grey = |value|^α, background removed. Same scale for observed and model."
            className={cn("range-square min-w-10 flex-1 cursor-pointer", focusRing)}
          />
          <span className="font-mono text-[12px]">{contrast.toFixed(2)}</span>
          {run && (
            <Colorbar
              label="Difference"
              colorscale={DIVERGING_COLORSCALE}
              ticks={[`−${compact(bound)}`, "0", `+${compact(bound)} ADU`]}
              className="ml-2 min-w-0 flex-[0_1_160px]"
            />
          )}
        </div>
      </div>
    );
  }
);
ImagesPanel.displayName = "ImagesPanel";
