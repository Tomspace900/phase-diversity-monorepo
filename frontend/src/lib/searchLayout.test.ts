import { describe, expect, it } from "vitest";
import { DEFAULT_SIZES, fitSizes } from "./searchLayout";

const total = (width: number, sizes = DEFAULT_SIZES) => {
  const fitted = fitSizes(sizes, width);
  return { ...fitted, viewer: width - fitted.left - fitted.modes - fitted.images };
};

describe("fitSizes", () => {
  it("keeps the sizes of the mockup at 1440 px", () => {
    expect(total(1440)).toMatchObject({ left: 264, modes: 240, images: 528, viewer: 408 });
  });

  it("shrinks the images first in a narrower window", () => {
    expect(total(1200)).toMatchObject({ left: 264, modes: 240, images: 346, viewer: 350 });
  });

  it("always leaves room for the viewer", () => {
    for (const width of [1120, 1200, 1440, 2560])
      for (const size of [0, 300, 5000]) {
        const { viewer, images, left, modes } = total(width, {
          left: size,
          modes: size,
          images: size,
          log: 235,
        });
        expect(viewer).toBeGreaterThanOrEqual(350);
        expect(images).toBeGreaterThanOrEqual(300);
        expect(left).toBeGreaterThanOrEqual(240);
        expect(modes).toBeGreaterThanOrEqual(200);
      }
  });
});
