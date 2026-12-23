import { describe, expect, it } from "vitest";
import { defocusBetween, defocusByStep, entryOf, stepOf } from "./defocusSeries";

describe("defocusByStep", () => {
  it("puts 0 on the middle image, one more image at the end of an even series", () => {
    expect(defocusByStep(0.01, 5)).toEqual([-0.02, -0.01, 0, 0.01, 0.02]);
    expect(defocusByStep(0.01, 8)).toEqual([-0.03, -0.02, -0.01, 0, 0.01, 0.02, 0.03, 0.04]);
  });

  it("reverses the series with a negative step, without any -0", () => {
    const values = defocusByStep(-0.01, 3);
    expect(values).toEqual([0.01, 0, -0.01]);
    expect(Object.is(values[1], 0)).toBe(true);
  });

  it("leaves no noise of computation", () => {
    expect(defocusByStep(0.0001, 7)).toEqual([
      -0.0003, -0.0002, -0.0001, 0, 0.0001, 0.0002, 0.0003,
    ]);
  });
});

describe("defocusBetween", () => {
  it("keeps both ends and spreads the others evenly", () => {
    expect(defocusBetween(-0.02, 0.02, 5)).toEqual([-0.02, -0.01, 0, 0.01, 0.02]);
    expect(defocusBetween(0.04, -0.04, 8)).toEqual([
      0.04, 0.0285714, 0.0171429, 0.00571429, -0.00571429, -0.0171429, -0.0285714, -0.04,
    ]);
    expect(defocusBetween(-0.012345678, 0.01, 2)).toEqual([-0.012345678, 0.01]);
  });
});

describe("stepOf and entryOf", () => {
  it("recognise what filled the images", () => {
    for (const count of [2, 3, 8, 10]) {
      expect(stepOf(defocusByStep(0.01, count))).toBe(0.01);
      expect(entryOf(defocusByStep(0.01, count))).toBe("step");
    }
    expect(stepOf(defocusBetween(-0.04, 0.04, 8))).toBe(0.0114286);
    expect(entryOf(defocusBetween(-0.04, 0.04, 8))).toBe("ends");
    expect(entryOf([-0.01, 0.01])).toBe("ends");
  });

  it("find no step in uneven or equal values", () => {
    expect(stepOf([-0.01, 0, 0.012])).toBeNull();
    expect(stepOf([0.01, 0.01, 0.01])).toBeNull();
    expect(entryOf([-0.01, 0, 0.012])).toBe("each");
  });
});
