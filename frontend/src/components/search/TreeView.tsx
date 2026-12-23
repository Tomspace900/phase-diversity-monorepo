import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Colorbar, Segmented, StatusTag, TextButton } from "@/components/kit";
import { focusRing } from "@/components/kit/styles";
import { compact } from "@/lib/format";
import { DIVERGING_COLORSCALE } from "@/lib/plotUtils";
import { describeRun, modesText } from "@/lib/runChanges";
import { phaseBound } from "@/lib/runMaps";
import { chi2Label, showsPhase } from "@/lib/runMetrics";
import { entriesAt, layoutTree, type RunPlace } from "@/lib/runTree";
import { lineageOf, originText, type RunNode } from "@/lib/runUtils";
import { cn } from "@/lib/utils";
import { PhaseThumbnail } from "./RunMaps";
import { SCALE_OPTIONS, type ScaleMode } from "./scale";

/** Of a generation */
const COLUMN_WIDTH = { min: 208, max: 280 };
const ROW_HEIGHT = 194;
const MAP_SIZE = 104;
/** Of a map in its row, and in its column: aligned with the text of the cards */
const TOP = 24;
const LEFT = 16;
/** Vertical lines, from the left side of the maps of the next column */
const GUTTER = 20;

const xOf = (column: number, columnWidth: number): number => column * columnWidth + LEFT;
const lineAt = (row: number): number => row * ROW_HEIGHT + TOP + MAP_SIZE / 2 - 1;

const Line: React.FC<{
  left: number;
  top: number;
  width?: number;
  height?: number;
  isDimmed: boolean;
}> = ({ left, top, width = 2, height = 2, isDimmed }) => (
  <span
    aria-hidden
    className={cn("bg-foreground pointer-events-none absolute", isDimmed && "opacity-20")}
    style={{ left, top, width, height }}
  />
);

/** Along the row, or down to a lower one right after the column of the parent */
const Link: React.FC<{
  parent: RunPlace | null;
  place: RunPlace;
  columnWidth: number;
  isDimmed: boolean;
}> = ({ parent, place, columnWidth, isDimmed }) => {
  const end = xOf(place.column, columnWidth);
  const y = lineAt(place.row);
  if (!parent) return <Line left={0} top={y} width={end} isDimmed={isDimmed} />;
  const start = xOf(parent.column, columnWidth) + MAP_SIZE;
  if (parent.row === place.row)
    return <Line left={start} top={y} width={end - start} isDimmed={isDimmed} />;
  const gutter = xOf(parent.column + 1, columnWidth) - GUTTER;
  const top = lineAt(parent.row);
  return (
    <>
      <Line left={start} top={top} width={gutter - start} isDimmed={isDimmed} />
      <Line left={gutter} top={top} height={y - top} isDimmed={isDimmed} />
      <Line left={gutter} top={y} width={end - gutter} isDimmed={isDimmed} />
    </>
  );
};

const RunItem: React.FC<{
  place: RunPlace;
  columnWidth: number;
  bound: number;
  showsScale: boolean;
  isOpen: boolean;
  isDimmed: boolean;
  onHover: (node: RunNode | null) => void;
  onOpen: (id: string) => void;
  onOpenDetail: (id: string) => void;
}> = React.memo(
  ({ place, columnWidth, bound, showsScale, isOpen, isDimmed, onHover, onOpen, onOpenDetail }) => {
    const { node, row } = place;
    const { run, runNumber, mark } = node;
    const title = describeRun(node);
    const detail = `${modesText(run)}, ${chi2Label(run)}`;

    return (
      <div
        onMouseEnter={() => onHover(node)}
        onMouseLeave={() => onHover(null)}
        onFocus={(e) => e.target.matches(":focus-visible") && onHover(node)}
        onBlur={() => onHover(null)}
        style={{
          left: xOf(place.column, columnWidth),
          top: row * ROW_HEIGHT + TOP,
          width: columnWidth - GUTTER - 8,
        }}
        className={cn(
          "group absolute text-[13px] leading-[18px]",
          "transition-opacity duration-150 motion-reduce:transition-none",
          isDimmed && "opacity-30"
        )}
      >
        <button
          type="button"
          aria-pressed={isOpen}
          aria-label={`Open run ${runNumber}, ${originText(node)}: ${title}, ${detail}${mark ? `, ${mark}` : ""}`}
          onClick={() => onOpen(run.id)}
          className={cn("absolute inset-0 cursor-pointer", focusRing)}
        />
        <div className="pointer-events-none relative">
          <div className="flex gap-2.5">
            <span
              style={{ width: MAP_SIZE, height: MAP_SIZE }}
              className={cn(
                "bg-muted relative flex shrink-0 items-center justify-center text-center",
                isOpen
                  ? "shadow-[inset_0_0_0_4px_var(--primary)]"
                  : "shadow-[inset_0_0_0_1px_var(--rule)] group-hover:shadow-[inset_0_0_0_3px_var(--rule)]"
              )}
            >
              <PhaseThumbnail node={node} bound={bound} className="w-[84px]" />
            </span>
            {/* On both sides of the line that goes on to the next run */}
            <div className="min-w-0 whitespace-nowrap">
              <strong className="block pt-[26px] font-semibold">Run {runNumber}</strong>
              <div className="h-8 pt-[14px]">
                {mark && (
                  <StatusTag tone={mark === "good" ? "success" : "error"} className="font-mono">
                    {mark}
                  </StatusTag>
                )}
              </div>
              <TextButton
                aria-label={`Open detail of run ${runNumber}`}
                onClick={() => onOpenDetail(run.id)}
                className="pointer-events-auto mt-1.5 block text-[12px] font-medium opacity-0 group-hover:opacity-100 group-has-[:focus-visible]:opacity-100"
              >
                Open detail
              </TextButton>
            </div>
          </div>
          <strong className="mt-2 line-clamp-2 font-semibold" title={title}>
            {title}
          </strong>
          <span className="text-muted-foreground block truncate text-[12px]" title={detail}>
            {detail}
            {showsScale && showsPhase(run) && `, ±${compact(bound)} nm`}
          </span>
        </div>
      </div>
    );
  }
);
RunItem.displayName = "RunItem";

interface TreeViewProps {
  nodes: RunNode[];
  /** Displayed run, null = initial setup */
  openId: string | null;
  leftWidth: number;
  /** Of the page without its left column */
  boardWidth: number;
  scale: ScaleMode;
  onScaleChange: (scale: ScaleMode) => void;
  /** null = initial setup */
  onOpen: (id: string | null) => void;
  onOpenDetail: (id: string) => void;
  leftHandle: React.ReactNode;
}

/** One column per generation: each run is right of the one it started from */
export const TreeView: React.FC<TreeViewProps> = ({
  nodes,
  openId,
  leftWidth,
  boardWidth,
  scale,
  onScaleChange,
  onOpen,
  onOpenDetail,
  leftHandle,
}) => {
  const tree = useMemo(() => layoutTree(nodes), [nodes]);
  const { places, columnCount, rowCount } = tree;
  const shared = useMemo(
    () => phaseBound(nodes.filter((node) => showsPhase(node.run)).map((node) => node.run)),
    [nodes]
  );
  const [hovered, setHovered] = useState<RunNode | null>(null);
  const lineage = useMemo(() => hovered && new Set(lineageOf(hovered)), [hovered]);

  const columnWidth = Math.max(
    COLUMN_WIDTH.min,
    Math.min(COLUMN_WIDTH.max, (boardWidth - LEFT) / columnCount)
  );
  const scrollRef = useRef<HTMLDivElement>(null);
  /** Leftmost visible generation */
  const [first, setFirst] = useState(0);

  const open = places.find((place) => place.node.run.id === openId);
  const [openLeft, openTop] = open
    ? [open.column * columnWidth, open.row * ROW_HEIGHT]
    : [null, null];
  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element || openLeft === null) return;
    const into = (at: number, size: number, from: number, visible: number) =>
      at < from ? at : at + size > from + visible ? at + size - visible : from;
    const { scrollLeft, scrollTop, clientWidth, clientHeight } = element;
    element.scrollLeft = into(openLeft, columnWidth, scrollLeft, clientWidth - leftWidth);
    element.scrollTop = into(openTop, ROW_HEIGHT, scrollTop, clientHeight);
    setFirst(Math.round(element.scrollLeft / columnWidth));
  }, [openLeft, openTop, columnWidth, leftWidth]);

  // The initial setup is written once, on its first row; its other lines come down from it
  const entries = entriesAt(tree, first);
  const setupRow = entries.find((entry) => entry.source === null)?.row;
  const isDimmed = (node: RunNode) => !!lineage && !lineage.has(node);

  const sourceButton = (node: RunNode | null, top: number) => {
    const id = node?.run.id ?? null;
    return (
      <button
        type="button"
        aria-pressed={id === openId}
        onClick={() => onOpen(id)}
        style={{ top }}
        className={cn(
          "border-rule absolute left-4 cursor-pointer border px-2.5 py-[3px] text-[13px] leading-5 font-semibold whitespace-nowrap",
          focusRing,
          id === openId ? "bg-primary text-primary-foreground" : "bg-background hover:bg-muted"
        )}
      >
        {node ? `Run ${node.runNumber}` : "Initial setup"}
      </button>
    );
  };

  return (
    <div className="relative min-h-0 flex-1">
      <div
        ref={scrollRef}
        onScroll={(e) => setFirst(Math.round(e.currentTarget.scrollLeft / columnWidth))}
        className="scroll-line absolute inset-0 overflow-auto"
      >
        <div
          className="flex min-h-full"
          style={{ width: leftWidth + columnCount * columnWidth, minWidth: "100%" }}
        >
          <div
            style={{ width: leftWidth }}
            className="border-rule bg-background sticky left-0 z-10 flex shrink-0 flex-col justify-end border-r"
          >
            {setupRow === undefined && sourceButton(null, TOP)}
            {entries.map(({ row, source }) => (
              <React.Fragment key={row}>
                {source === null && setupRow !== undefined && row !== setupRow ? (
                  <>
                    <Line
                      left={leftWidth - 24}
                      top={lineAt(setupRow)}
                      height={lineAt(row) - lineAt(setupRow)}
                      isDimmed={false}
                    />
                    <Line left={leftWidth - 24} top={lineAt(row)} width={24} isDimmed={false} />
                  </>
                ) : (
                  <>
                    <Line left={LEFT} top={lineAt(row)} width={leftWidth - LEFT} isDimmed={false} />
                    {sourceButton(source, lineAt(row) - 13)}
                  </>
                )}
              </React.Fragment>
            ))}
            <div className="bg-background border-border sticky bottom-0 z-10 flex flex-col gap-3 border-t px-4 py-3 text-[13px]">
              <p className="text-muted-foreground text-[12px] leading-[17px]">
                Phase without tip, tilt, defocus
              </p>
              {scale === "all" && (
                <Colorbar
                  label="Phase"
                  colorscale={DIVERGING_COLORSCALE}
                  ticks={[`−${compact(shared)}`, "0", `+${compact(shared)} nm`]}
                />
              )}
              <div>
                <p className="text-muted-foreground pb-1 text-[12px]">Colour scale</p>
                <Segmented
                  label="Colour scale"
                  options={SCALE_OPTIONS}
                  value={scale}
                  onChange={onScaleChange}
                  className="h-7"
                />
              </div>
            </div>
          </div>

          <div
            className="relative shrink-0"
            style={{ width: columnCount * columnWidth, height: rowCount * ROW_HEIGHT + LEFT }}
          >
            {places.map((place) => (
              <Link
                key={place.node.run.id}
                place={place}
                parent={place.node.parent && places[place.node.parent.index]}
                columnWidth={columnWidth}
                isDimmed={isDimmed(place.node)}
              />
            ))}
            {places.map((place) => (
              <RunItem
                key={place.node.run.id}
                place={place}
                columnWidth={columnWidth}
                bound={scale === "all" ? shared : phaseBound([place.node.run])}
                showsScale={scale === "each"}
                isOpen={place.node.run.id === openId}
                isDimmed={isDimmed(place.node)}
                onHover={setHovered}
                onOpen={onOpen}
                onOpenDetail={onOpenDetail}
              />
            ))}
          </div>
        </div>
      </div>
      <div
        style={{ width: leftWidth }}
        className="pointer-events-none absolute inset-y-0 left-0 z-20"
      >
        <div className="pointer-events-auto">{leftHandle}</div>
      </div>
    </div>
  );
};
