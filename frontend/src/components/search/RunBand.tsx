import React from "react";
import { useSetup } from "@/contexts/SetupContext";
import { lengthText } from "@/lib/setupFields";
import { Segmented, StatusTag } from "@/components/kit";
import { focusRing, focusRingInset } from "@/components/kit/styles";
import { chi2Text, compact, plural } from "@/lib/format";
import { modesText } from "@/lib/runChanges";
import { CHI2_TOOLTIP, chi2Label, chi2Unit, isSnrWeighted, runChi2 } from "@/lib/runMetrics";
import { originText, type RunNode } from "@/lib/runUtils";
import { cn } from "@/lib/utils";
import type { OpticalConfig, ParsedImages, RunMark } from "@/types/session";
import { SETUP_CELL_WIDTH, type RunColumns } from "./useRunColumns";

export type SearchView = "detail" | "compare" | "tree";

const VIEWS: { value: SearchView; label: string }[] = [
  { value: "detail", label: "Detail" },
  { value: "compare", label: "Compare" },
  { value: "tree", label: "Tree" },
];

const MARKS: { value: RunMark; tone: "success" | "error"; hover: string }[] = [
  { value: "good", tone: "success", hover: "hover:bg-success hover:text-primary-foreground" },
  { value: "bad", tone: "error", hover: "hover:bg-error hover:text-error-foreground" },
];

/** Neutral: both words, to choose one. Marked: its tag alone, a click removes it. */
const MarkButtons: React.FC<{
  mark: RunMark | null;
  className: string;
  onMark: (mark: RunMark | null) => void;
}> = ({ mark, className, onMark }) =>
  MARKS.filter(({ value }) => mark === null || mark === value).map(({ value, tone, hover }) => (
    <button
      key={value}
      type="button"
      aria-pressed={mark === value}
      title={mark ? "Remove the mark" : `Mark as ${value}`}
      onClick={() => onMark(mark ? null : value)}
      className={cn("pointer-events-auto flex cursor-pointer", focusRing, !mark && className)}
    >
      {mark ? (
        <StatusTag tone={tone} className="font-mono">
          {value}
        </StatusTag>
      ) : (
        <span className={cn("px-1.5 py-px font-mono text-[12px]", hover)}>{value}</span>
      )}
    </button>
  ));

interface RunActions {
  onOpen: (id: string) => void;
  onMark: (id: string, mark: RunMark | null) => void;
}

const RunCell: React.FC<RunActions & { node: RunNode; isOpen: boolean; width: number }> =
  React.memo(({ node, isOpen, width, onOpen, onMark }) => {
    const { run, runNumber, mark } = node;
    const chi2 = chi2Text(runChi2(run));
    const unit = chi2Unit(isSnrWeighted(run));

    // Always in sight on the open run, under the pointer or the focus on the others
    const action = isOpen
      ? ""
      : "opacity-0 group-hover:opacity-100 group-has-[:focus-visible]:opacity-100";

    return (
      <div
        role="group"
        aria-label={`Run ${runNumber}`}
        style={{ width }}
        className={cn(
          "group border-border relative shrink-0 border-r",
          isOpen ? "bg-primary text-primary-foreground" : "hover:bg-muted"
        )}
      >
        <button
          type="button"
          aria-pressed={isOpen}
          aria-label={`Open run ${runNumber}, ${originText(node)}, ${chi2Label(run)}, ${modesText(run)}${mark ? `, ${mark}` : ""}`}
          title={CHI2_TOOLTIP}
          onClick={() => onOpen(run.id)}
          className={cn(
            "absolute inset-0 cursor-pointer",
            focusRingInset,
            isOpen && "focus-visible:outline-primary-foreground"
          )}
        />
        <div className="pointer-events-none relative flex h-full flex-col justify-between px-4 pt-2.5 pb-2">
          <div className="flex justify-between gap-2 text-[13px]">
            <span className="font-semibold whitespace-nowrap">Run {runNumber}</span>
            <span className={cn("truncate", !isOpen && "text-muted-foreground")}>
              {originText(node)}
            </span>
          </div>
          <p className="font-display truncate text-[30px] leading-[44px] font-medium tracking-[-0.02em] xl:text-[42px]">
            {chi2}
            <span className="text-[13px] tracking-normal xl:text-[18px]"> {unit}</span>
          </p>
          <div className="flex min-h-5 items-center gap-2 text-[12px]">
            <span className={cn("flex-1 truncate", !isOpen && "text-muted-foreground")}>
              {modesText(run)}
            </span>
            <span className="flex gap-1">
              <MarkButtons
                mark={mark}
                className={action}
                onMark={(value) => onMark(run.id, value)}
              />
            </span>
          </div>
        </div>
      </div>
    );
  });
RunCell.displayName = "RunCell";

/** Before the first run: where a run starts without another one */
const SetupCell: React.FC<{ isOpen: boolean; onOpen: () => void }> = ({ isOpen, onOpen }) => (
  <button
    type="button"
    aria-pressed={isOpen}
    onClick={onOpen}
    style={{ width: SETUP_CELL_WIDTH }}
    className={cn(
      "border-border flex shrink-0 cursor-pointer flex-col justify-between border-r px-4 pt-2.5 pb-2 text-left text-[13px]",
      focusRingInset,
      isOpen
        ? "bg-primary text-primary-foreground focus-visible:outline-primary-foreground"
        : "hover:bg-muted"
    )}
  >
    <span className="font-semibold whitespace-nowrap">Initial setup</span>
    <span
      className={cn("flex min-h-5 items-center text-[12px]", !isOpen && "text-muted-foreground")}
    >
      zero phase
    </span>
  </button>
);

interface RunBandProps extends Omit<RunActions, "onOpen"> {
  /** null = initial setup */
  onOpen: (id: string | null) => void;
  images: ParsedImages;
  config: OpticalConfig | null;
  nodes: RunNode[];
  openId: string | null;
  view: SearchView;
  onViewChange: (view: SearchView) => void;
  leftWidth: number;
  columnWidth: number;
  columns: RunColumns;
}

export const RunBand: React.FC<RunBandProps> = ({
  images,
  config,
  nodes,
  openId,
  onOpen,
  onMark,
  view,
  onViewChange,
  leftWidth,
  columnWidth,
  columns,
}) => {
  const { units } = useSetup();
  const files = [...new Set(images.image_info.map((info) => info.source_file))];
  const [count, width, height] = images.stats.shape;

  return (
    <section aria-label="Runs" className="border-rule flex h-[124px] shrink-0 border-b">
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
        ref={columns.bandRef}
        onScroll={columns.onBandScroll}
        className="scroll-line flex min-w-0 flex-1 overflow-x-auto overflow-y-hidden"
      >
        {/* Compare: only what can be compared, each card above its column */}
        {view !== "compare" && <SetupCell isOpen={openId === null} onOpen={() => onOpen(null)} />}
        {nodes.map((node) => (
          <RunCell
            key={node.run.id}
            node={node}
            isOpen={node.run.id === openId}
            width={columnWidth}
            onOpen={onOpen}
            onMark={onMark}
          />
        ))}
        {nodes.length === 0 && (
          <p className="text-muted-foreground flex items-center px-4 text-[13px]">
            Each run appears here, with its χ² and its number of modes.
          </p>
        )}
      </div>
    </section>
  );
};
