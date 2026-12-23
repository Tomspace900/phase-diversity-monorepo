import { describe, expect, it } from "vitest";
import { generateDefaultConfig } from "./session";

const defocus = (count: number) => generateDefaultConfig(count).defoc_z;

describe("default defocus", () => {
  it("keeps the values of 2 to 10 images", () => {
    expect([2, 3, 4, 5, 6, 7, 8, 9, 10].map(defocus)).toEqual([
      [-0.01, 0.01],
      [-0.01, 0, 0.01],
      [-0.015, -0.005, 0.005, 0.015],
      [-0.02, -0.01, 0, 0.01, 0.02],
      [-0.025, -0.015, -0.005, 0.005, 0.015, 0.025],
      [-0.03, -0.02, -0.01, 0, 0.01, 0.02, 0.03],
      [-0.035, -0.025, -0.015, -0.005, 0.005, 0.015, 0.025, 0.035],
      [-0.04, -0.03, -0.02, -0.01, 0, 0.01, 0.02, 0.03, 0.04],
      [-0.045, -0.035, -0.025, -0.015, -0.005, 0.005, 0.015, 0.025, 0.035, 0.045],
    ]);
  });

  it("goes on with the same step beyond 10 images", () => {
    const twelve = defocus(12);
    expect(twelve).toHaveLength(12);
    expect([twelve[0], twelve[5], twelve[6], twelve[11]]).toEqual([-0.055, -0.005, 0.005, 0.055]);
    expect(defocus(20)[19]).toBe(0.095);
  });
});
