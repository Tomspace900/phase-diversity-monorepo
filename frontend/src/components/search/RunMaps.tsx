import React, { useMemo } from "react";
import { useSetup } from "@/contexts/SetupContext";
import { defocusText, fieldUnit } from "@/lib/setupFields";
import { compact } from "@/lib/format";
import { cropToPupil, phaseDisplay, psfDisplay } from "@/lib/runMaps";
import { runWfeNm } from "@/lib/runMetrics";
import type { RunNode } from "@/lib/runUtils";
import { LazyMap } from "@/components/maps/LazyMap";
import { MapCanvas } from "@/components/maps/MapCanvas";

const PhaseCanvas: React.FC<{ node: RunNode; bound: number }> = ({ node, bound }) => {
  const { results, config_info } = node.run.response;
  const z = useMemo(
    () => cropToPupil(phaseDisplay(results), config_info.pdiam),
    [results, config_info.pdiam]
  );
  return (
    <MapCanvas
      z={z}
      range={[-bound, bound]}
      colors="diverging"
      label={`Phase map, run ${node.runNumber}, scale ±${compact(bound)} nm`}
    />
  );
};

/** Phase without tip, tilt, defocus */
export const PhaseThumbnail: React.FC<{ node: RunNode; bound: number; className?: string }> = ({
  node,
  bound,
  className,
}) =>
  runWfeNm(node.run) === null ? (
    <span className="text-muted-foreground text-[13px]">phase not fitted</span>
  ) : (
    <LazyMap className={className}>{() => <PhaseCanvas node={node} bound={bound} />}</LazyMap>
  );

export const DifferenceThumbnail: React.FC<{ node: RunNode; index: number; bound: number }> = ({
  node,
  index,
  bound,
}) => {
  const { units } = useSetup();
  const { image_differences, defoc_z } = node.run.response.results;
  const difference = image_differences[index];
  const z = useMemo(() => psfDisplay(difference), [difference]);
  return (
    <MapCanvas
      z={z}
      range={[-bound, bound]}
      colors="diverging"
      label={`Observed minus model, run ${node.runNumber}, ${defocusText(defoc_z[index], units)} ${fieldUnit("defoc_z.0", units)}, scale ±${compact(bound)} ADU`}
    />
  );
};
