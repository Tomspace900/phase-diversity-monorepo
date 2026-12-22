import React, { useState } from "react";
import { KeyValue, Segmented, StatusTag, TextButton } from "@/components/kit";
import { integer } from "@/lib/format";
import { pupilCropSide } from "@/lib/pupilCrop";
import { checkSampling, toCorrect } from "@/lib/setupFields";
import { cn } from "@/lib/utils";
import type { CachedPreview } from "@/types/session";
import type { PreviewState } from "./usePreview";

type Map = "pupil" | "illumination";

const MAPS: { value: Map; label: string; caption: string }[] = [
  { value: "pupil", label: "Pupil", caption: "Pupil transmission, 0 to 1" },
  {
    value: "illumination",
    label: "Illumination",
    caption: "Illumination in the pupil, from its minimum to its maximum",
  },
];

/** Image of the core over the whole computation square, enlarged around the pupil */
const PupilImage: React.FC<{ cached: CachedPreview; map: Map; isOutdated: boolean }> = ({
  cached: { preview, config },
  map,
  isOutdated,
}) => {
  const size = parseInt(preview.config_info.computation_format, 10);
  const zoom = size / pupilCropSide(config, preview.config_info.pdiam, size);
  // The core centres the pupil on pixel N/2: half a pixel right of the middle, and above it
  const left = 50 - (zoom * 100 * (size / 2 + 0.5)) / size;
  const top = 50 - (zoom * 100 * (size / 2 - 0.5)) / size;

  return (
    <img
      src={map === "pupil" ? preview.pupil_image : preview.illumination_image}
      alt={map === "pupil" ? "Pupil" : "Illumination of the pupil"}
      style={{ width: `${zoom * 100}%`, left: `${left}%`, top: `${top}%` }}
      className={cn("absolute max-w-none [image-rendering:pixelated]", isOutdated && "opacity-40")}
    />
  );
};

const STATUS_TEXT: Record<PreviewState["status"], string | null> = {
  current: null,
  computing: "Computing the preview…",
  run: "A run is being computed: the preview refreshes when it ends",
  failed: "No preview for this setup",
  offline: "No preview online: this copy has no server to compute",
};

interface PreviewPanelProps extends PreviewState {
  /** Texts that did not reach the setup: the preview does not show them */
  refusedCount: number;
}

export const PreviewPanel: React.FC<PreviewPanelProps> = ({
  preview: cached,
  status,
  failure,
  retry,
  refusedCount,
}) => {
  const [map, setMap] = useState<Map>("pupil");
  const isOutdated = status !== "current";
  const info = status === "failed" ? undefined : cached?.preview.config_info;
  const sampling = info && checkSampling(info.sampling_factor);
  const warnings = isOutdated ? [] : (cached?.preview.warnings ?? []);
  const statusText =
    STATUS_TEXT[status] ?? (refusedCount > 0 ? `Outdated: ${toCorrect(refusedCount)}` : null);

  const figure = (value: string | undefined) => (
    <span className={cn(isOutdated && "text-muted-foreground")}>{value ?? "—"}</span>
  );

  return (
    <section aria-label="Preview" className="flex min-w-0 flex-1 flex-col">
      <div className="border-border h-12 shrink-0 border-b">
        <Segmented
          label="Map"
          bordered={false}
          options={MAPS}
          value={map}
          onChange={setMap}
          className="h-[47px]"
        />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="[container-type:size] relative flex aspect-square max-h-[max(240px,calc(100%-230px))] w-full items-center justify-center bg-black">
          <div className="relative aspect-square w-[min(100cqw,100cqh)] overflow-hidden">
            {cached && status !== "failed" && (
              <PupilImage cached={cached} map={map} isOutdated={isOutdated} />
            )}
          </div>
          <p
            role="status"
            className={cn(
              "bg-image text-image-foreground absolute top-2.5 left-2.5 px-1.5 py-0.5 text-[12px]",
              !statusText && "hidden"
            )}
          >
            {statusText}
          </p>
        </div>

        {failure && (
          <div role="alert" className="border-border border-b px-4 py-3 text-[13px]">
            <p className="flex items-center gap-3">
              <StatusTag tone="error">{failure.title}</StatusTag>
              <TextButton onClick={retry}>Try again</TextButton>
            </p>
            <p className="pt-2 whitespace-pre-line">{failure.message}</p>
          </div>
        )}

        <div className="px-4 pt-3.5 pb-4">
          <p className="text-muted-foreground mb-2 text-[12px]">
            {MAPS.find(({ value }) => value === map)?.caption}
          </p>
          <KeyValue
            size="lg"
            label="Sampling"
            tag={
              sampling && !isOutdated && <StatusTag tone={sampling.tone}>{sampling.text}</StatusTag>
            }
            value={figure(info?.sampling_factor.toFixed(2))}
            unit="px per λ·f/D"
          />
          <KeyValue
            size="lg"
            label="Pupil diameter"
            value={figure(info?.pdiam.toFixed(1))}
            unit="px"
          />
          <KeyValue
            size="lg"
            label="Phase points in the pupil"
            value={figure(info && integer(info.nphi))}
          />
          <KeyValue
            size="lg"
            label="Computation size"
            value={figure(info && String(parseInt(info.computation_format, 10)))}
            unit="px"
          />
        </div>

        {warnings.length > 0 && (
          <div className="border-border border-t px-4 py-3 text-[13px]">
            <h2 className="pb-2 font-semibold">Warnings of the core ({warnings.length})</h2>
            <ul className="space-y-2">
              {warnings.map((warning, i) => (
                <li key={i} className="border-error border-l-2 pl-2.5 whitespace-pre-line">
                  {/* The core wraps its messages at 80 columns */}
                  {warning.replace(/([^\n])\n(?!\n)/g, "$1 ")}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
};
