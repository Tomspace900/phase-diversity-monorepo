import { expect, it } from "vitest";
import { generateDefaultConfig } from "../types/session";
import { pupilCropSide } from "./pupilCrop";

it("shows the whole pupil, whatever its shape", () => {
  const disk = { ...generateDefaultConfig(2), edgeblur_percent: 0 };
  const side = (change: Partial<typeof disk>) => pupilCropSide({ ...disk, ...change }, 40, 128);
  expect(side({})).toBeCloseTo(44);
  expect(side({ flattening: 0.5 })).toBeCloseTo(44);
  expect(side({ flattening: 2 })).toBeCloseTo(88);
  expect(side({ pupilType: 1, nedges: 3 })).toBeCloseTo(88);
  expect(side({ pupilType: 1, nedges: 2 })).toBe(128);
  expect(side({ flattening: 10 })).toBe(128);
});
