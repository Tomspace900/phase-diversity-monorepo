/** Orientation guard of the canvas maps, with the fixture rendered by matplotlib (plotUtils.test.ts) */
import { describe, expect, it } from "vitest";
import fixture from "./__fixtures__/orientation.json";
import { applyFFTShift, DIVERGING_COLORSCALE, toDisplay } from "./plotUtils";
import { colorTable, GREY_COLORSCALE, paintMap, pixelAt, type DisplayMap } from "./raster";

const pattern = fixture.pattern as number[][];
const values = [...new Set(pattern.flat())].sort((a, b) => a - b);

/** Grey levels of the raster, first row at the top of the screen, back to the values of the pattern */
const screen = (z: DisplayMap): number[][] => {
  const [low, high] = [values[0], values[values.length - 1]];
  const { width, height, data } = paintMap(z, [low, high], colorTable(GREY_COLORSCALE));
  return Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) => {
      const v = low + (data[(y * width + x) * 4] / 255) * (high - low);
      return values.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
    })
  );
};

describe("canvas maps have the orientation of diversity.py", () => {
  it("phase, illumination and raw images (toDisplay)", () => {
    expect(screen(toDisplay(pattern))).toEqual(fixture.map_screen);
  });

  it("observed, model and difference images (applyFFTShift)", () => {
    expect(screen(applyFFTShift(pattern, 1))).toEqual(fixture.psf_screen);
  });
});

describe("paintMap", () => {
  const rgba = (z: DisplayMap, range: [number, number], contrast?: number) =>
    Array.from(paintMap(z, range, colorTable(DIVERGING_COLORSCALE), contrast).data);

  it("draws blue below 0, white at 0, red above, and nothing outside the pupil", () => {
    const [blue, white, red, outside] = [0, 4, 8, 12].map((p) =>
      rgba([[-1, 0, 1, null]], [-1, 1]).slice(p, p + 4)
    );
    expect(blue).toEqual([5, 48, 97, 255]);
    white.forEach((c) => expect(c).toBeGreaterThan(240));
    expect(red).toEqual([103, 0, 31, 255]);
    expect(outside[3]).toBe(0);
  });

  it("clips the values beyond the range", () => {
    expect(rgba([[-5, 5]], [-1, 1])).toEqual(rgba([[-1, 1]], [-1, 1]));
  });

  it("applies the same contrast as applyFFTShift", () => {
    const image = [
      [0, 1],
      [4, 9],
    ];
    const grey = colorTable(GREY_COLORSCALE);
    const direct = paintMap(applyFFTShift(image, 0.5), [0, 3], grey);
    expect(paintMap(applyFFTShift(image, 1), [0, 9], grey, 0.5).data).toEqual(direct.data);
  });
});

describe("pixelAt", () => {
  // 3 columns, 2 rows: 10 px per pixel in a square of 30, with 5 px free above and below
  const z = [
    [1, 2, 3],
    [4, 5, 6],
  ];
  const at = (left: number, top: number) => pixelAt(z, { left, top }, { width: 30, height: 30 });

  it("counts y from the bottom", () => {
    expect(at(1, 24)).toEqual({ x: 0, y: 0, value: 1 });
    expect(at(29, 6)).toEqual({ x: 2, y: 1, value: 6 });
    expect(at(15, 16)).toEqual({ x: 1, y: 0, value: 2 });
  });

  it("gives nothing beside the image", () => {
    expect(at(15, 4)).toBeNull();
    expect(at(15, 26)).toBeNull();
  });

  it("reads the pixel drawn there by paintMap", () => {
    const [low, high] = [values[0], values[values.length - 1]];
    const map = toDisplay(pattern);
    const { width, height, data } = paintMap(map, [low, high], colorTable(GREY_COLORSCALE));
    for (let row = 0; row < height; row++)
      for (let column = 0; column < width; column++) {
        const pixel = pixelAt(map, { left: column + 0.5, top: row + 0.5 }, { width, height });
        const grey = Math.round((((pixel?.value ?? NaN) - low) / (high - low)) * 255);
        expect(data[(row * width + column) * 4]).toBe(grey);
      }
  });
});
