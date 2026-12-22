import React from "react";
import { useSetup } from "@/contexts/SetupContext";
import { lengthText } from "@/lib/setupFields";
import { Segmented } from "@/components/kit";
import { focusRing, focusRingInset } from "@/components/kit/styles";
import { chi2Text, compact, plural } from "@/lib/format";
import { CHI2_TOOLTIP, runChi2, runWfeNm } from "@/lib/runMetrics";
import { originText, type RunNode } from "@/lib/runUtils";
import { cn } from "@/lib/utils";
import type { OpticalConfig, ParsedImages } from "@/types/session";
import { Chi2Tag } from "./Chi2Tag";
import { VISIBLE_RUNS, type RunColumns } from "./useRunColumns";

export type SearchView = "detail" | "compare" | "tree";

const VIEWS: { value: SearchView; label: string }[] = [
  { value: "detail", label: "Detail" },
  { value: "compare", label: "Compare" },
  { value: "tree", label: "Tree" },
];

const RunCell: React.FC<{
  node: RunNode;
  isOpen: boolean;
  width: number;
  onOpen: (id: string) => void;
}> = React.memo(({ node, isOpen, width, onOpen }) => {
  const wfe = runWfeNm(node.run);
  const chi2 = runChi2(node.run);

  return (
    <button
      type="button"
      aria-pressed={isOpen}
      onClick={() => onOpen(node.run.id)}
      style={{ width }}
      className={cn(
        "border-border flex shrink-0 cursor-pointer flex-col justify-between border-l px-4 py-3 text-left first:border-l-0 last:border-r",
        focusRingInset,
        isOpen
          ? "bg-primary text-primary-foreground focus-visible:outline-primary-foreground"
          : "hover:bg-muted"
      )}
    >
      <span className="flex w-full justify-between gap-2 text-[13px]">
        <span className="font-semibold whitespace-nowrap">Run {node.runNumber}</span>
        <span className={cn("truncate", !isOpen && "text-muted-foreground")}>
          {node.origin === "initial" ? "initial setup" : originText(node)}
        </span>
      </span>
      <span
        title="Weighted rms wavefront error, without tip, tilt and defocus"
        className="font-display max-w-full truncate text-[42px] leading-[44px] font-medium tracking-[-0.02em]"
      >
        {wfe === null ? "—" : wfe.toFixed(1)}
        <span className="text-[18px] tracking-normal">
          {" "}
          {wfe === null ? "phase not fitted" : "nm rms WFE"}
        </span>
      </span>
      <span className="flex w-full items-center justify-between gap-2 font-mono text-[12px] leading-[18px] whitespace-nowrap">
        <span title={CHI2_TOOLTIP} className="truncate">
          χ²/nfree {chi2Text(chi2)}
        </span>
        <Chi2Tag node={node} onPrimary={isOpen} />
      </span>
    </button>
  );
});
RunCell.displayName = "RunCell";

interface RunBandProps {
  images: ParsedImages;
  config: OpticalConfig | null;
  nodes: RunNode[];
  openId: string | null;
  onOpen: (id: string) => void;
  view: SearchView;
  onViewChange: (view: SearchView) => void;
  leftWidth: number;
  columnWidth: number;
  columns: RunColumns;
}

const rangeText = (first: number, count: number): string => {
  if (count === 0) return "No run yet";
  if (count === 1) return "Run 1 of 1";
  return `Runs ${first + 1}–${Math.min(first + VISIBLE_RUNS, count)} of ${count}`;
};

const pagerClass = cn(
  "hover:bg-muted disabled:text-disabled h-6 w-7 cursor-pointer text-[18px] leading-5 disabled:cursor-default disabled:hover:bg-transparent",
  focusRing
);

export const RunBand: React.FC<RunBandProps> = ({
  images,
  config,
  nodes,
  openId,
  onOpen,
  view,
  onViewChange,
  leftWidth,
  columnWidth,
  columns,
}) => {
  const { units } = useSetup();
  const { first, lastFirst, scrollTo, bandRef, onBandScroll } = columns;
  const files = [...new Set(images.image_info.map((info) => info.source_file))];
  const [count, width, height] = images.stats.shape;

  return (
    <section aria-label="Runs" className="border-rule flex h-[140px] shrink-0 border-b">
      <div style={{ width: leftWidth }} className="border-rule flex shrink-0 flex-col border-r">
        <div className="min-h-0 flex-1 px-4 pt-[11px]">
          <p className="flex gap-1 text-[14px] leading-5 font-semibold" title={files.join("\n")}>
            <span className="truncate">{files[0]}</span>
            {files.length > 1 && (
              <span className="shrink-0">+ {plural(files.length - 1, "file")}</span>
            )}
          </p>
          <p className="text-muted-foreground truncate font-mono text-[12px] leading-[17px]">
            {plural(count, "image")}, {width} × {height} px
            <br />
            {config
              ? `λ ${lengthText("wvl", config.wvl, units, 5)}, f/${compact(config.fratio, 4)}, ${lengthText("pixelSize", config.pixelSize, units, 4)}`
              : "setup not configured"}
          </p>
        </div>
        <div className="flex items-center pr-2 pb-1 pl-4 text-[12px]">
          <span className="flex-1">{rangeText(first, nodes.length)}</span>
          <button
            type="button"
            aria-label="Earlier runs"
            disabled={first <= 0}
            onClick={() => scrollTo(first - 1)}
            className={pagerClass}
          >
            ‹
          </button>
          <button
            type="button"
            aria-label="Later runs"
            disabled={first >= lastFirst}
            onClick={() => scrollTo(first + 1)}
            className={pagerClass}
          >
            ›
          </button>
        </div>
        <div className="border-border border-t">
          <Segmented
            label="View"
            bordered={false}
            options={VIEWS}
            value={view}
            onChange={onViewChange}
          />
        </div>
      </div>

      <div
        ref={bandRef}
        onScroll={onBandScroll}
        className="flex min-w-0 flex-1 [scrollbar-width:none] overflow-x-auto overflow-y-hidden"
      >
        {nodes.map((node) => (
          <RunCell
            key={node.run.id}
            node={node}
            isOpen={node.run.id === openId}
            width={columnWidth}
            onOpen={onOpen}
          />
        ))}
        {nodes.length === 0 && (
          <p className="text-muted-foreground flex items-center px-4 text-[13px]">
            Each run appears here, with its wavefront error and its χ².
          </p>
        )}
      </div>
    </section>
  );
};
