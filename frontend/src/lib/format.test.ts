import { describe, expect, it } from "vitest";
import { scaleBound } from "./runMaps";
import { adu, chi2Text, compact, defocusMm, fixed, pythonNumber, signed } from "./format";

describe("numbers", () => {
  it("never writes −0", () => {
    expect([signed(-0.01), signed(0.04), signed(63.62), signed(-31.4)]).toEqual([
      "0.0",
      "0.0",
      "+63.6",
      "−31.4",
    ]);
    expect(fixed(-0.0001, 3)).toBe("0.000");
  });

  it("writes defocus in mm, tolerances as in Python, χ² in groups of 3", () => {
    expect([-0.01, 0, 0.01, 0.00725].map(defocusMm)).toEqual(["−10", "0", "+10", "+7.25"]);
    expect([1e-5, 2.5e-7, 0.1].map(pythonNumber)).toEqual(["1e-5", "2.5e-7", "0.1"]);
    expect([105578.3, 8911, 774.975, 1.0342].map(chi2Text)).toEqual([
      "105\u00a0578",
      "8\u00a0911",
      "775",
      "1.034",
    ]);
    expect([1234.5, -0.5, 2e7].map((v) => compact(v))).toEqual(["1230", "−0.5", "2.00e7"]);
  });
});

describe("scaleBound", () => {
  it("rounds the largest peak up, so that the written bound is exact", () => {
    expect(scaleBound([12, 183.2])).toBe(190);
    expect(scaleBound([200])).toBe(200);
    expect(scaleBound([0.0123])).toBe(0.013);
    expect(scaleBound([])).toBe(1);
  });
});

it("adu writes pixel values with thousands apart", () => {
  expect([13.24, 1055.6, 79871.3, 65535, 0, -1234.5, 0.012345, 162].map(adu)).toEqual([
    "13.2",
    "1\u00a0055.6",
    "79\u00a0871",
    "65\u00a0535",
    "0",
    "−1\u00a0234.5",
    "0.01235",
    "162",
  ]);
});
