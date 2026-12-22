import React, { useLayoutEffect, useMemo, useRef } from "react";
import { Colorbar, Segmented, TextButton } from "@/components/kit";
import { focusRing } from "@/components/kit/styles";
import { compact } from "@/lib/format";
import { DIVERGING_COLORSCALE } from "@/lib/plotUtils";
import { describeRun } from "@/lib/runChanges";
import { laneLabels, layoutLanes, type RunPlace } from "@/lib/runLanes";
import { phaseBound } from "@/lib/runMaps";
import { runWfeNm } from "@/lib/runMetrics";
import { originText, type RunNode } from "@/lib/runUtils";
import { cn } from "@/lib/utils";
import { Chi2Tag } from "./Chi2Tag";
import { PhaseThumbnail } from "./RunMaps";
import { SCALE_OPTIONS, type ScaleMode } from "./scale";
import { VISIBLE_RUNS, type RunColumns } from "./useRunColumns";

const LANE_HEIGHT = 292;
const CARD_TOP = 24;
const CARD_LEFT = 16;
const CARD_SIZE = 172;
/** Lines, from the top of the lane */
const LINE_TOP = 110;
/** Vertical lines, from the right side of the column of the parent */
const GUTTER = 9;

const lineAt = (lane: number): number => lane * LANE_HEIGHT + LINE_TOP;

const Line: React.FC<{ left: number; top: number; width?: number; height?: number }> = ({
  left,
  top,
  width = 2,
  height = 2,
}) => (
  <span
    aria-hidden
    className="bg-foreground pointer-events-none absolute"
    style={{ left, top, width, height }}
  />
);

/** From the parent to the run: along its lane, or down the gutter to a lower lane */
const Link: React.FC<{ place: RunPlace; parent: RunPlace | null; columnWidth: number }> = ({
  place,
  parent,
  columnWidth,
}) => {
  const end = place.column * columnWidth + CARD_LEFT;
  const y = lineAt(place.lane);
  if (place.node.origin === "deleted") return null;
  if (!parent) return <Line left={0} top={y} width={end} />;

  const start = parent.column * columnWidth + CARD_LEFT + CARD_SIZE;
  if (parent.lane === place.lane) return <Line left={start} top={y} width={end - start} />;

  const gutter = Math.max(start, (parent.column + 1) * columnWidth - GUTTER);
  const parentY = lineAt(parent.lane);
  return (
    <>
      <Line left={start} top={parentY} width={gutter - start} />
      <Line left={gutter} top={parentY} height={y - parentY} />
      <Line left={gutter} top={y} width={end - gutter} />
    </>
  );
};

const RunItem: React.FC<{
  place: RunPlace;
  columnWidth: number;
  bound: number;
  showsScale: boolean;
  isOpen: boolean;
  /** Number of the run that starts from this one: the next one, or the one being computed */
  startedRun: number | null;
  onOpen: (id: string) => void;
  onOpenDetail: (id: string) => void;
}> = React.memo(
  ({ place, columnWidth, bound, showsScale, isOpen, startedRun, onOpen, onOpenDetail }) => {
    const { node, column, lane } = place;
    const { title, detail } = describeRun(node);

    return (
      <div
        className="absolute"
        style={{
          left: column * columnWidth,
          width: columnWidth,
          top: lane * LANE_HEIGHT + CARD_TOP,
          height: LANE_HEIGHT - CARD_TOP,
        }}
      >
        <button
          type="button"
          aria-pressed={isOpen}
          aria-label={`Open run ${node.runNumber}`}
          onClick={() => onOpen(node.run.id)}
          style={{ left: CARD_LEFT, width: CARD_SIZE, height: CARD_SIZE }}
          className={cn(
            "bg-muted absolute top-0 flex cursor-pointer items-center justify-center",
            focusRing,
            isOpen
              ? "shadow-[inset_0_0_0_4px_var(--primary)]"
              : "shadow-[inset_0_0_0_1px_var(--rule)] hover:shadow-[inset_0_0_0_3px_var(--rule)]"
          )}
        >
          <PhaseThumbnail node={node} bound={bound} className="w-36" />
        </button>
        {startedRun !== null && (
          <span
            className="absolute flex items-center"
            style={{ left: CARD_LEFT + CARD_SIZE, top: 144 }}
          >
            <span aria-hidden className="border-foreground w-5 border-t-2 border-dashed" />
            <span
              title={`Run ${startedRun} starts from run ${node.runNumber}`}
              className="bg-foreground text-background px-2 py-1 text-[13px] leading-[18px] font-semibold whitespace-nowrap"
            >
              Run {startedRun}
            </span>
          </span>
        )}
        <div
          style={{ left: CARD_LEFT, right: GUTTER + 5, top: 180 }}
          className="absolute text-[13px] leading-[19px]"
        >
          <strong className="line-clamp-2 font-semibold" title={title}>
            {title}
          </strong>
          <p>
            {detail}
            {showsScale && runWfeNm(node.run) !== null && (
              <span className="text-muted-foreground font-mono text-[12px]">
                , ±{compact(bound)} nm
              </span>
            )}
          </p>
          <p className="text-muted-foreground flex items-center gap-1.5 text-[12px] whitespace-nowrap">
            <Chi2Tag node={node} />
            {node.parent ? `vs run ${node.parent.runNumber}` : originText(node)}
          </p>
          <TextButton
            aria-label={`Open detail of run ${node.runNumber}`}
            onClick={() => onOpenDetail(node.run.id)}
          >
            Open detail
          </TextButton>
        </div>
      </div>
    );
  }
);
RunItem.displayName = "RunItem";

const labelClass =
  "border-rule cursor-pointer border px-2.5 py-[3px] text-[13px] leading-5 font-semibold whitespace-nowrap";

interface TreeViewProps {
  nodes: RunNode[];
  /** Displayed run, null = initial setup */
  openId: string | null;
  /** Start of the next run, or of the one being computed: null = initial setup */
  startId: string | null;
  nextRunNumber: number;
  leftWidth: number;
  columnWidth: number;
  columns: RunColumns;
  scale: ScaleMode;
  onScaleChange: (scale: ScaleMode) => void;
  /** null = initial setup */
  onOpen: (id: string | null) => void;
  onOpenDetail: (id: string) => void;
  leftHandle: React.ReactNode;
}

/** Each run under its cell of the band, linked to the run it started from */
export const TreeView: React.FC<TreeViewProps> = ({
  nodes,
  openId,
  startId,
  nextRunNumber,
  leftWidth,
  columnWidth,
  columns,
  scale,
  onScaleChange,
  onOpen,
  onOpenDetail,
  leftHandle,
}) => {
  const lanes = useMemo(() => layoutLanes(nodes), [nodes]);
  const labels = laneLabels(lanes, columns.first);
  const shared = useMemo(
    () => phaseBound(nodes.filter((node) => runWfeNm(node.run) !== null).map((node) => node.run)),
    [nodes]
  );
  const height = lanes.laneCount * LANE_HEIGHT + CARD_TOP;

  const scrollRef = useRef<HTMLDivElement>(null);
  const showLane = (lane: number) => {
    const element = scrollRef.current;
    if (!element) return;
    const top = lane * LANE_HEIGHT;
    const bottom = top + LANE_HEIGHT + CARD_TOP;
    if (top < element.scrollTop) element.scrollTop = top;
    else if (bottom > element.scrollTop + element.clientHeight)
      element.scrollTop = Math.min(top, bottom - element.clientHeight);
  };

  const openLane = lanes.places.find((place) => place.node.run.id === openId)?.lane ?? 0;
  useLayoutEffect(() => showLane(openLane), [openLane]);

  // Other columns: never leave the user in front of lines alone
  const { first } = columns;
  useLayoutEffect(() => {
    const element = scrollRef.current;
    const shown = lanes.places.slice(first, first + VISIBLE_RUNS).map((place) => place.lane);
    if (!element || shown.length === 0) return;
    const isVisible = (lane: number) => {
      const card = lane * LANE_HEIGHT + CARD_TOP;
      return (
        card + CARD_SIZE > element.scrollTop && card < element.scrollTop + element.clientHeight
      );
    };
    if (!shown.some(isVisible)) showLane(Math.min(...shown));
  }, [first, lanes]);

  // The initial setup is written once, on its first line; its other lines come down from it
  const fromSetup = labels.filter((label) => label.source === null).map((label) => label.lane);
  const setupLane = fromSetup[0];
  const isSetupOpen = openId === null;

  const setupButton = (
    <button
      type="button"
      aria-pressed={isSetupOpen}
      onClick={() => onOpen(null)}
      className={cn(
        labelClass,
        focusRing,
        isSetupOpen ? "bg-primary text-primary-foreground" : "bg-background hover:bg-muted"
      )}
    >
      Initial setup
    </button>
  );
  const setupTag = startId === null && (
    <span className="bg-foreground text-background px-2 py-1 text-[13px] leading-[18px] font-semibold whitespace-nowrap">
      Run {nextRunNumber} starts here
    </span>
  );

  return (
    <div className="relative min-h-0 flex-1">
      <div
        ref={scrollRef}
        className="absolute inset-0 [scrollbar-width:none] overflow-x-hidden overflow-y-auto"
      >
        <div className="flex min-h-full">
          <div
            style={{ width: leftWidth }}
            className="border-rule relative flex shrink-0 flex-col justify-end border-r"
          >
            {setupLane === undefined && (
              <div className="absolute top-6 left-4 flex flex-col items-start gap-2">
                {setupButton}
                {setupTag}
              </div>
            )}
            {labels.map(({ lane, source }) => (
              <React.Fragment key={lane}>
                {(source || lane === setupLane) && (
                  <div
                    className="absolute right-0 left-4 flex h-7 items-center"
                    style={{ top: lineAt(lane) - 13 }}
                  >
                    {source ? (
                      <button
                        type="button"
                        aria-pressed={source.run.id === openId}
                        onClick={() => onOpen(source.run.id)}
                        className={cn(
                          labelClass,
                          focusRing,
                          source.run.id === openId
                            ? "bg-primary text-primary-foreground"
                            : "bg-background hover:bg-muted"
                        )}
                      >
                        Run {source.runNumber}
                      </button>
                    ) : (
                      setupButton
                    )}
                    <span aria-hidden className="bg-foreground h-0.5 flex-1" />
                  </div>
                )}
                {lane === setupLane && (
                  <span className="absolute left-4" style={{ top: lineAt(lane) + 22 }}>
                    {setupTag}
                  </span>
                )}
                {!source && lane !== setupLane && (
                  <>
                    <Line
                      left={leftWidth - 24}
                      top={lineAt(setupLane)}
                      height={lineAt(lane) - lineAt(setupLane)}
                    />
                    <Line left={leftWidth - 24} top={lineAt(lane)} width={24} />
                  </>
                )}
              </React.Fragment>
            ))}
            <div className="bg-background border-border sticky bottom-0 z-10 flex flex-col gap-2 border-t px-4 py-3 text-[13px]">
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
                <span className="text-muted-foreground text-[12px]">Colour scale</span>
                <Segmented
                  label="Colour scale"
                  options={SCALE_OPTIONS}
                  value={scale}
                  onChange={onScaleChange}
                  className="mt-1 h-7"
                />
              </div>
            </div>
          </div>

          <div
            ref={columns.boardRef}
            onScroll={columns.onBoardScroll}
            className="min-w-0 flex-1 [scrollbar-width:none] overflow-x-auto overflow-y-hidden"
          >
            <div
              className="relative min-h-full"
              style={{ width: columnWidth * nodes.length, height }}
            >
              {nodes.map((node, index) => (
                <span
                  key={node.run.id}
                  aria-hidden
                  className="bg-border absolute inset-y-0 w-px"
                  style={{ left: (index + 1) * columnWidth - 1 }}
                />
              ))}
              {lanes.places.map((place) => (
                <Link
                  key={place.node.run.id}
                  place={place}
                  parent={place.node.parent ? lanes.places[place.node.parent.runNumber - 1] : null}
                  columnWidth={columnWidth}
                />
              ))}
              {lanes.places.map((place) => (
                <RunItem
                  key={place.node.run.id}
                  place={place}
                  columnWidth={columnWidth}
                  bound={scale === "all" ? shared : phaseBound([place.node.run])}
                  showsScale={scale === "each"}
                  isOpen={place.node.run.id === openId}
                  startedRun={place.node.run.id === startId ? nextRunNumber : null}
                  onOpen={onOpen}
                  onOpenDetail={onOpenDetail}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
      <div style={{ width: leftWidth }} className="pointer-events-none absolute inset-y-0 left-0">
        <div className="pointer-events-auto">{leftHandle}</div>
      </div>
    </div>
  );
};
