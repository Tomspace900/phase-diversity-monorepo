/** Arrays and scales behind the maps of a run. Display only: the values are never changed. */
import type { AnalysisRun, PhaseResults } from "../types/session";
import { applyFFTShift, maskOutsidePupil, toDisplay } from "./plotUtils";
import type { DisplayMap } from "./raster";

export type PhaseKind = "notiltdef" | "notilt";

const phaseArray = (results: PhaseResults, kind: PhaseKind): number[][] =>
  kind === "notilt" ? results.phase_map_notilt : results.phase_map_notiltdef;

const phaseCache = new WeakMap<number[][], DisplayMap>();

/** Phase over the pupil (nm), transparent outside it */
export const phaseDisplay = (results: PhaseResults, kind: PhaseKind = "notiltdef"): DisplayMap => {
  const map = phaseArray(results, kind);
  if (!map?.length) return [];
  let z = phaseCache.get(map);
  if (!z) {
    z = maskOutsidePupil(
      toDisplay(map),
      results.pupilmap?.length ? toDisplay(results.pupilmap) : undefined
    );
    phaseCache.set(map, z);
  }
  return z;
};

/** Square around the pupil shown by the phase maps, as diversity.py (1.1 × the diameter) */
export const cropToPupil = (z: DisplayMap, pdiam: number): DisplayMap => {
  const n = z.length;
  const from = Math.max(0, Math.floor((n - pdiam * 1.1) / 2));
  const to = Math.min(n, Math.ceil((n + pdiam * 1.1) / 2) + 1);
  return from === 0 && to === n ? z : z.slice(from, to).map((row) => row.slice(from, to));
};

/** Background removed, then shifted and transposed as diversity.visualize_images() */
export const psfDisplay = (image: number[][], background = 0): number[][] =>
  applyFFTShift(background === 0 ? image : image.map((row) => row.map((v) => v - background)));

export interface MapStats {
  min: number;
  max: number;
  peak: number; // largest |value|
  rms: number;
}

const statsCache = new WeakMap<DisplayMap, MapStats>();

export const mapStats = (z: DisplayMap): MapStats => {
  const cached = statsCache.get(z);
  if (cached) return cached;
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  let count = 0;
  for (const row of z)
    for (const v of row) {
      if (v === null || !Number.isFinite(v)) continue;
      if (v < min) min = v;
      if (v > max) max = v;
      sum += v * v;
      count++;
    }
  if (count === 0) min = max = 0;
  const stats = {
    min,
    max,
    peak: Math.max(Math.abs(min), Math.abs(max)),
    rms: count > 0 ? Math.sqrt(sum / count) : 0,
  };
  statsCache.set(z, stats);
  return stats;
};

/** Bound of a symmetric scale: the peak rounded up to 2 digits, so that the bound written is exact */
export const scaleBound = (peaks: number[]): number => {
  const peak = Math.max(0, ...peaks.filter(Number.isFinite));
  if (peak === 0) return 1;
  const step = Math.pow(10, Math.floor(Math.log10(peak)) - 1);
  return Number((Math.ceil(peak / step - 1e-9) * step).toPrecision(2));
};

export const phaseBound = (runs: AnalysisRun[], kind: PhaseKind = "notiltdef"): number =>
  scaleBound(runs.map((run) => mapStats(phaseDisplay(run.response.results, kind)).peak));

export const differenceBound = (runs: AnalysisRun[]): number =>
  scaleBound(
    runs.flatMap((run) => run.response.results.image_differences.map((d) => mapStats(d).peak))
  );

/** Grey scale shared by the observed and the model image, background removed */
export const greyRange = (images: number[][][], background = 0): [number, number] => {
  const stats = images.map(mapStats);
  return [
    Math.min(...stats.map((s) => s.min)) - background,
    Math.max(...stats.map((s) => s.max)) - background,
  ];
};
