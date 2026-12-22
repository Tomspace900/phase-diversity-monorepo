/**
 * Large nested arrays <-> typed arrays, for the browser storage only: the rest of the app keeps
 * plain nested lists (a typed row silently turns null into 0 and is not written as a list in JSON).
 */
import type { AnalysisRun, RunArrayKey } from "../types/session";

export interface PackedArray {
  shape: number[]; // [H, W] or [N, H, W]
  data: Float32Array | Float64Array;
}

/**
 * Maps and images of a result: displayed and exported, never sent back to the core. Float32 keeps
 * 7 digits (relative error 6e-8), far below what is shown. Every other value of a run (coefficients,
 * fitted values, statistics) is stored as is, in double precision.
 */
export const RUN_ARRAY_KEYS: RunArrayKey[] = [
  "phase_map",
  "phase_map_notilt",
  "phase_map_notiltdef",
  "pupilmap",
  "pupillum",
  "origin_images",
  "model_images",
  "image_differences",
];

type NestedArray = number[][] | number[][][];

const shapeOf = (value: unknown): number[] => {
  const shape: number[] = [];
  for (let v = value; Array.isArray(v); v = v[0]) shape.push(v.length);
  return shape;
};

/** `exact`: Float32 only if it changes no value (integer or Float32 images), otherwise Float64 */
export const packArray = (value: NestedArray, precision: "exact" | "display"): PackedArray => {
  const shape = shapeOf(value);
  const values = value.flat(2);
  const single = new Float32Array(values);
  const isEnough = precision === "display" || values.every((v, i) => v === single[i]);
  return { shape, data: isEnough ? single : new Float64Array(values) };
};

const unpack = ({ shape, data }: PackedArray, from = 0): unknown[] => {
  const [length, ...inner] = shape;
  if (inner.length === 0) return Array.from(data.subarray(from, from + length));
  const size = inner.reduce((a, b) => a * b, 1);
  return Array.from({ length }, (_, i) => unpack({ shape: inner, data }, from + i * size));
};

export const unpackArray = <T extends NestedArray>(packed: PackedArray): T => unpack(packed) as T;

const mapRunArrays = <A, B>(run: AnalysisRun, change: (value: A) => B): AnalysisRun => {
  const results = { ...run.response.results } as Record<string, unknown>;
  for (const key of RUN_ARRAY_KEYS) results[key] = change(results[key] as A);
  return { ...run, response: { ...run.response, results } } as unknown as AnalysisRun;
};

export const packRun = (run: AnalysisRun): AnalysisRun =>
  mapRunArrays(run, (value: NestedArray) => packArray(value, "display"));

export const unpackRun = (run: AnalysisRun): AnalysisRun =>
  mapRunArrays(run, (value: PackedArray) => unpackArray(value));
