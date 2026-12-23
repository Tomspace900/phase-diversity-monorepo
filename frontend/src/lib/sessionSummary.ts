/** What the list of sessions shows, kept in its light record: never a whole image, map or run */
import type { AnalysisRun, Session, SessionSummary, Thumbnail } from "../types/session";
import { toDisplay } from "./plotUtils";
import type { DisplayMap } from "./raster";
import { cropToPupil, greyRange, phaseBound, phaseDisplay } from "./runMaps";
import { isSnrWeighted, runChi2, showsPhase } from "./runMetrics";

const MAX_PIXELS = 128;

/** Mean of square blocks, at most MAX_PIXELS on a side. No value = NaN, also in a partial block. */
export const makeThumbnail = (z: DisplayMap, range: [number, number]): Thumbnail => {
  const block = Math.ceil(Math.max(z.length, z[0].length) / MAX_PIXELS);
  const rows = Math.floor(z.length / block);
  const columns = Math.floor(z[0].length / block);
  const data = new Float32Array(rows * columns);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < columns; c++) {
      let sum = 0;
      for (let i = r * block; i < (r + 1) * block; i++)
        for (let j = c * block; j < (c + 1) * block; j++) sum += z[i][j] ?? NaN;
      data[r * columns + c] = sum / block ** 2;
    }
  return { shape: [rows, columns], data, range };
};

const observedThumbnail = (image: number[][]): Thumbnail =>
  makeThumbnail(toDisplay(image), greyRange([image]));

const phaseThumbnail = (run: AnalysisRun): Thumbnail => {
  const { results, config_info } = run.response;
  const bound = phaseBound([run]);
  return makeThumbnail(cropToPupil(phaseDisplay(results), config_info.pdiam), [-bound, bound]);
};

/** A session is summarised at each change: the same image or run is only reduced once */
const once = <T extends object>(make: (source: T) => Thumbnail) => {
  const made = new WeakMap<T, Thumbnail>();
  return (source: T): Thumbnail => {
    const thumbnail = made.get(source) ?? make(source);
    made.set(source, thumbnail);
    return thumbnail;
  };
};
const observedOf = once(observedThumbnail);
const phaseOf = once(phaseThumbnail);

export const summarizeSession = (session: Session): SessionSummary => {
  const { id, name, created_at, updated_at, images, runs } = session;
  const lastRun = runs[runs.length - 1];
  return {
    id,
    name,
    created_at,
    updated_at,
    imageCount: images?.images.length ?? 0,
    runCount: runs.length,
    chi2: lastRun ? runChi2(lastRun) : null,
    isSnrWeighted: !!lastRun && isSnrWeighted(lastRun),
    observed: images ? observedOf(images.images[0]) : null,
    phase: lastRun && showsPhase(lastRun) ? phaseOf(lastRun) : null,
  };
};
