import type { AnalysisRun, Session } from "../../types/session";
import { makeRun } from "./runs";

type Results = AnalysisRun["response"]["results"];

/** Values that Float32 cannot hold exactly, different for each seed */
export const makeMap = (seed: number, size = 4): number[][] =>
  Array.from({ length: size }, (_, i) =>
    Array.from({ length: size }, (_, j) => (seed + i * size + j) / 3 - 1)
  );

export const makeFullRun = (id: string, seed = 1): AnalysisRun => {
  const run = makeRun(id);
  const maps: Partial<Results> = {
    phase: [seed / 3, 1e-9 / 7, -0.1],
    phase_map: makeMap(seed),
    phase_map_notilt: makeMap(seed + 1),
    phase_map_notiltdef: makeMap(seed + 2),
    pupilmap: makeMap(seed + 3),
    pupillum: makeMap(seed + 4),
    origin_images: [makeMap(seed + 5), makeMap(seed + 6)],
    model_images: [makeMap(seed + 7), makeMap(seed + 8)],
    image_differences: [makeMap(seed + 9), makeMap(seed + 10)],
  };
  Object.assign(run.response.results, maps);
  run.response.config_info.pdiam = 3;
  return { ...run, timestamp: new Date(Date.UTC(2026, 11, 22, 10, seed)).toISOString() };
};

export const makeSession = (id: string, runIds: string[] = []): Session => ({
  id,
  name: `Session ${id}`,
  is_named: false,
  created_at: "2026-12-20T10:00:00.000Z",
  updated_at: "2026-12-21T10:00:00.000Z",
  images: {
    images: [makeMap(100), makeMap(200)],
    stats: {
      shape: [2, 4, 4],
      min: 0,
      max: 1,
      mean: 0.5,
      std: 0.1,
      original_dtype: "float64",
    },
    image_info: [0, 1].map((source_hdu_index) => ({
      source_file: "a.fits",
      source_hdu_index,
      in_cube: false,
      file_id: "file-a",
      dtype: "float64",
      header: { EXPTIME: 1.5 },
    })),
  },
  currentConfig: makeRun("config").config,
  lastPreview: null,
  runs: runIds.map((runId, i) => ({ ...makeFullRun(runId, i + 1), number: i + 1 })),
  next_run_number: runIds.length + 1,
  marks: {},
});

const toFloat32 = (value: unknown): unknown =>
  Array.isArray(value) ? value.map(toFloat32) : Math.fround(value as number);

/** What a run must be after a stay in the browser storage: maps in Float32, everything else equal */
export const asStored = (run: AnalysisRun): AnalysisRun => {
  const results: Record<string, unknown> = { ...run.response.results };
  for (const key of [
    "phase_map",
    "phase_map_notilt",
    "phase_map_notiltdef",
    "pupilmap",
    "pupillum",
    "origin_images",
    "model_images",
    "image_differences",
  ])
    results[key] = toFloat32(results[key]);
  return { ...run, response: { ...run.response, results } } as unknown as AnalysisRun;
};
