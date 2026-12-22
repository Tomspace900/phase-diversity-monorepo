import { describe, expect, it } from "vitest";
import { asStored, makeFullRun, makeMap } from "./__fixtures__/sessions";
import { packArray, packRun, unpackArray, unpackRun } from "./storedArrays";

describe("packArray", () => {
  it("keeps the order of the axes", () => {
    const cube = [
      [
        [1, 2, 3],
        [4, 5, 6],
      ],
      [
        [7, 8, 9],
        [10, 11, 12],
      ],
    ];
    const packed = packArray(cube, "display");
    expect(packed.shape).toEqual([2, 2, 3]);
    expect(Array.from(packed.data)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(unpackArray(packed)).toEqual(cube);
  });

  it("never rounds exact images: Float32 only when no value changes", () => {
    const integers = [
      [0, 65535],
      [12, 1000.5],
    ];
    expect(packArray(integers, "exact").data).toBeInstanceOf(Float32Array);
    const doubles = makeMap(1);
    expect(packArray(doubles, "exact").data).toBeInstanceOf(Float64Array);
    expect(unpackArray(packArray(doubles, "exact"))).toEqual(doubles);
  });

  it("rounds displayed maps to 7 digits", () => {
    const map = makeMap(5);
    const stored = unpackArray<number[][]>(packArray(map, "display")).flat();
    map.flat().forEach((v, i) => expect(Math.abs(stored[i] - v)).toBeLessThan(1e-6));
    expect(packArray(map, "display").data).toBeInstanceOf(Float32Array);
  });

  it("gives plain lists back, so that null and JSON still work", () => {
    const row = unpackArray(packArray([[1, 2]], "display"))[0];
    expect(Array.isArray(row)).toBe(true);
    expect(JSON.stringify(row)).toBe("[1,2]");
  });
});

describe("packRun", () => {
  it("only rounds the maps and images: coefficients and fitted values stay exact", () => {
    const run = makeFullRun("a", 7);
    const packed = packRun(run);
    expect(packed.response.results.phase).toBe(run.response.results.phase);
    expect(unpackRun(packed)).toEqual(asStored(run));
  });
});
