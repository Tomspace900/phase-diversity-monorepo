import React, { useMemo } from "react";
import { useSetup } from "@/contexts/SetupContext";
import { defocusText, fieldUnit } from "@/lib/setupFields";
import { Colorbar, Segmented, TextButton } from "@/components/kit";
import { compact, plural } from "@/lib/format";
import { FIT_FLAGS, formatTolerance } from "@/lib/newRun";
import { DIVERGING_COLORSCALE } from "@/lib/plotUtils";
import { fittedModes } from "@/lib/runChanges";
import { differenceBound, phaseBound, scaleBound } from "@/lib/runMaps";
import { chi2Weighting, modeValues, runWfeNm } from "@/lib/runMetrics";
import type { RunNode } from "@/lib/runUtils";
import { cn } from "@/lib/utils";
import { LazyMap } from "@/components/maps/LazyMap";
import { ModeBars } from "./ModeBars";
import { DifferenceThumbnail, PhaseThumbnail } from "./RunMaps";
import { SCALE_OPTIONS, type ScaleMode } from "./scale";
import type { RunColumns } from "./useRunColumns";

interface RowProps {
  label: React.ReactNode;
  nodes: RunNode[];
  /** Line above: main between sections, secondary inside them */
  top?: "none" | "main" | "secondary";
  height: number;
  cell: (node: RunNode) => React.ReactNode;
  cellClass?: string;
}

const LINES = { none: "", main: "border-t border-t-rule", secondary: "border-t border-t-border" };

const Row: React.FC<RowProps> = ({
  label,
  nodes,
  top = "secondary",
  height,
  cell,
  cellClass = "px-4",
}) => (
  <tr>
    <th
      scope="row"
      style={{ height }}
      className={cn(
        "border-r-rule bg-background sticky left-0 z-10 border-r px-4 text-left font-normal",
        LINES[top]
      )}
    >
      {label}
    </th>
    {nodes.map((node) => (
      <td
        key={node.run.id}
        style={{ height }}
        className={cn("border-r-border border-r", LINES[top], cellClass)}
      >
        {cell(node)}
      </td>
    ))}
  </tr>
);

const Square: React.FC<{ filled: boolean; yes: string; no: string }> = ({ filled, yes, no }) => (
  <span
    role="img"
    aria-label={filled ? yes : no}
    title={filled ? yes : no}
    className={cn("block size-3 border", filled ? "border-rule bg-foreground" : "border-disabled")}
  />
);

const Muted: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="text-muted-foreground">{children}</span>
);

const Mono: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="font-mono">{children}</span>
);

/** Two rows from 6 images on, then as many as needed for 6 images per row at most */
const imageColumns = (count: number): number =>
  count <= 5 ? count : Math.ceil(count / Math.max(2, Math.ceil(count / 6)));

const symmetricTicks = (bound: number, unit: string): string[] => [
  `−${compact(bound)}`,
  "0",
  `+${compact(bound)} ${unit}`,
];

/** Bound of a cell when each run has its own scale */
const OwnScale: React.FC<{ bound: number; unit: string }> = ({ bound, unit }) => (
  <span className="text-muted-foreground font-mono text-[12px] whitespace-nowrap">
    ±{compact(bound)} {unit}
  </span>
);

interface CompareViewProps {
  nodes: RunNode[];
  leftWidth: number;
  columnWidth: number;
  columns: RunColumns;
  scale: ScaleMode;
  onScaleChange: (scale: ScaleMode) => void;
  onOpenDetail: (id: string) => void;
  leftHandle: React.ReactNode;
}

/** The runs side by side, each under its cell of the band */
export const CompareView: React.FC<CompareViewProps> = ({
  nodes,
  leftWidth,
  columnWidth,
  columns,
  scale,
  onScaleChange,
  onOpenDetail,
  leftHandle,
}) => {
  const isShared = scale === "all";

  const withPhase = useMemo(() => nodes.filter((node) => runWfeNm(node.run) !== null), [nodes]);
  const modes = useMemo(
    () =>
      new Map(
        withPhase
          .filter((node) => node.run.response.config_info.basis_type !== "zonal")
          .map((node) => [node, modeValues(node.run.response.results)])
      ),
    [withPhase]
  );
  const bounds = useMemo(() => {
    const inNm = [...modes.values()].filter((m) => m.unit === "nm rms");
    return {
      phase: phaseBound(withPhase.map((node) => node.run)),
      modes: scaleBound(inNm.flatMap((m) => m.values.map(Math.abs))),
      difference: differenceBound(nodes.map((node) => node.run)),
    };
  }, [nodes, withPhase, modes]);
  const slots = Math.max(30, ...[...modes.values()].map((m) => m.values.length));

  const { units } = useSetup();
  const defocus = nodes.map((node) =>
    node.run.response.results.defoc_z.map((z) => defocusText(z, units)).join(", ")
  );
  const sameDefocus = defocus.every((text) => text === defocus[0]);
  const weightings = new Set(nodes.map((node) => chi2Weighting(node.run)));

  const flagRow = (label: string, isOn: (node: RunNode) => boolean, yes: string, no: string) => (
    <Row
      key={label}
      label={label}
      nodes={nodes}
      height={24}
      cell={(node) => <Square filled={isOn(node)} yes={yes} no={no} />}
    />
  );

  return (
    <div className="relative min-h-0 flex-1">
      <div
        ref={columns.boardRef}
        onScroll={columns.onBoardScroll}
        className="absolute inset-0 [scrollbar-width:none] overflow-auto"
      >
        <table
          style={{ width: leftWidth + columnWidth * nodes.length }}
          className="border-b-rule table-fixed border-separate border-spacing-0 border-b text-[13px] leading-[1.4]"
        >
          <colgroup>
            <col style={{ width: leftWidth }} />
            {nodes.map((node) => (
              <col key={node.run.id} style={{ width: columnWidth }} />
            ))}
          </colgroup>
          <tbody>
            <Row
              label={
                <div className="flex flex-col gap-2.5">
                  <p>
                    <strong className="font-semibold">Phase</strong>
                    <br />
                    <Muted>without tip, tilt, defocus</Muted>
                  </p>
                  {isShared && (
                    <Colorbar
                      label="Phase"
                      colorscale={DIVERGING_COLORSCALE}
                      ticks={symmetricTicks(bounds.phase, "nm")}
                    />
                  )}
                  <div>
                    <Muted>Colour scales</Muted>
                    <Segmented
                      label="Colour scales"
                      options={SCALE_OPTIONS}
                      value={scale}
                      onChange={onScaleChange}
                      className="mt-1 h-7"
                    />
                  </div>
                </div>
              }
              nodes={nodes}
              top="none"
              height={208}
              cellClass="bg-muted p-0"
              cell={(node) => {
                const bound = isShared ? bounds.phase : phaseBound([node.run]);
                return (
                  <div className="flex h-[208px] items-center gap-3 px-4">
                    <PhaseThumbnail
                      node={node}
                      bound={bound}
                      className="max-w-[184px] min-w-0 flex-1"
                    />
                    {!isShared && runWfeNm(node.run) !== null && (
                      <span className="self-end pb-3">
                        <OwnScale bound={bound} unit="nm" />
                      </span>
                    )}
                  </div>
                );
              }}
            />
            <Row
              label={
                <>
                  <strong className="font-semibold">Modes</strong>
                  <br />
                  <Muted>nm rms per mode{isShared && `, scale ±${compact(bounds.modes)} nm`}</Muted>
                </>
              }
              nodes={nodes}
              height={80}
              cellClass="px-4 py-2"
              cell={(node) => {
                const shown = modes.get(node);
                if (!shown)
                  return (
                    <Muted>
                      {runWfeNm(node.run) === null ? "phase not fitted" : "zonal basis, no modes"}
                    </Muted>
                  );
                // Raw coefficients have no unit: never on the scale of the others
                const own = !isShared || shown.unit !== "nm rms";
                const bound = own ? scaleBound(shown.values.map(Math.abs)) : bounds.modes;
                return (
                  <div className="relative">
                    <ModeBars
                      values={shown.values}
                      bound={bound}
                      slots={slots}
                      label={`Signed ${shown.unit} per mode, run ${node.runNumber}, ${shown.values.length} modes`}
                    />
                    {own && (
                      <span className="bg-background absolute right-0 bottom-0 pl-1">
                        <OwnScale
                          bound={bound}
                          unit={shown.unit === "nm rms" ? "nm" : shown.unit}
                        />
                      </span>
                    )}
                  </div>
                );
              }}
            />
            <Row
              label={
                <div className="flex flex-col gap-2.5 py-2">
                  <p>
                    <strong className="font-semibold">Observed − model</strong>
                    <br />
                    <Muted>
                      {sameDefocus
                        ? `${defocus[0]} ${fieldUnit("defoc_z.0", units)}`
                        : "images in order"}
                    </Muted>
                  </p>
                  {isShared && (
                    <Colorbar
                      label="Observed − model"
                      colorscale={DIVERGING_COLORSCALE}
                      ticks={symmetricTicks(bounds.difference, "ADU")}
                    />
                  )}
                </div>
              }
              nodes={nodes}
              height={98}
              cellClass="p-0 align-top"
              cell={(node) => {
                const bound = isShared ? bounds.difference : differenceBound([node.run]);
                const count = node.run.response.results.image_differences.length;
                return (
                  <>
                    <div
                      style={{
                        gridTemplateColumns: `repeat(${imageColumns(count)}, 1fr)`,
                      }}
                      className="grid gap-px"
                    >
                      {Array.from({ length: count }, (_, index) => (
                        <LazyMap key={index}>
                          {() => <DifferenceThumbnail node={node} index={index} bound={bound} />}
                        </LazyMap>
                      ))}
                    </div>
                    {!isShared && (
                      <p className="px-4 py-1">
                        <OwnScale bound={bound} unit="ADU" />
                      </p>
                    )}
                  </>
                );
              }}
            />

            <Row
              label={<strong className="font-semibold">Settings</strong>}
              nodes={nodes}
              top="main"
              height={32}
              cell={() => null}
            />
            <Row
              label="Fitted modes"
              nodes={nodes}
              height={25}
              cell={({ run }) => <Mono>{fittedModes(run) ?? "every pupil point"}</Mono>}
            />
            <Row
              label="Tolerance"
              nodes={nodes}
              height={25}
              cell={({ run }) => <Mono>{formatTolerance(run.flags.tolerance)}</Mono>}
            />
            <Row
              label={
                <>
                  Saturation limit <Muted>ADU</Muted>
                </>
              }
              nodes={nodes}
              height={25}
              cell={({ run }) => (
                <Mono>
                  {run.flags.saturation_limit == null
                    ? "none"
                    : compact(run.flags.saturation_limit, 6)}
                </Mono>
              )}
            />
            <Row
              label={
                <>
                  Duration <Muted>s</Muted>
                </>
              }
              nodes={nodes}
              height={25}
              cell={({ run }) => <Mono>{(run.response.duration_ms / 1000).toFixed(1)}</Mono>}
            />
            <Row
              label="Core warnings"
              nodes={nodes}
              height={25}
              cell={({ run }) => (
                <span title={run.response.warnings.join("\n\n")} className="font-mono">
                  {run.response.warnings.length}
                </span>
              )}
            />

            <Row
              label={<strong className="font-semibold">Fitted parameters</strong>}
              nodes={nodes}
              top="main"
              height={32}
              cell={() => null}
            />
            {FIT_FLAGS.map(({ key, label }) =>
              flagRow(label, (node) => node.run.flags[key], "fitted", "fixed")
            )}
            {flagRow("Estimate SNR", (node) => node.run.flags.estimate_snr, "yes", "no")}

            <Row
              label={
                <>
                  {plural(nodes.length, "run")}
                  {nodes.length > 1 &&
                    (weightings.size === 1
                      ? ", same weighting"
                      : ", weightings differ: not every χ² can be compared")}
                </>
              }
              nodes={nodes}
              top="main"
              height={44}
              cell={(node) => (
                <TextButton
                  className="font-medium"
                  aria-label={`Open detail of run ${node.runNumber}`}
                  onClick={() => onOpenDetail(node.run.id)}
                >
                  Open detail
                </TextButton>
              )}
            />
          </tbody>
        </table>
      </div>
      <div style={{ width: leftWidth }} className="pointer-events-none absolute inset-y-0 left-0">
        <div className="pointer-events-auto">{leftHandle}</div>
      </div>
    </div>
  );
};
