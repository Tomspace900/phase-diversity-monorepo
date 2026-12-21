/**
 * Orientation guard (Lot 3): every 2D view must look like diversity.py's figures,
 * i.e. imshow(A.T, origin="lower") for core arrays A[i][j] (see plotUtils header).
 *
 * The expected screen rasters come from orientation.json, written and checked by
 * backend/tests/test_orientation.py, which renders the same asymmetric pattern with
 * matplotlib (Agg) and verifies that the core's own figure code uses that convention.
 */
import { describe, expect, it } from "vitest";
import fixture from "./__fixtures__/orientation.json";
import {
  applyFFTShift,
  createBasicSquareLayout,
  createPhaseMapLayout,
  toDisplay,
} from "./plotUtils";

type Axis = { autorange?: boolean | "reversed"; range?: [number, number]; [key: string]: unknown };

const isReversed = (axis: Axis | undefined): boolean =>
  axis?.autorange === "reversed" || (axis?.range !== undefined && axis.range[0] > axis.range[1]);

/**
 * What Plotly puts on screen for a heatmap: z[row][col] is drawn at x = col, y = row.
 * Returns the raster with the first row at the top of the screen.
 */
const plotlyScreen = (z: number[][], layout: { xaxis?: Axis; yaxis?: Axis }): number[][] => {
  const rows = isReversed(layout.yaxis) ? z : [...z].reverse();
  return rows.map((row) => (isReversed(layout.xaxis) ? [...row].reverse() : [...row]));
};

const pattern = fixture.pattern as number[][];

describe("display orientation matches diversity.py (imshow(A.T, origin='lower'))", () => {
  it("fixture pattern is asymmetric: core x (axis 0) left->right, core y (axis 1) bottom->top", () => {
    const screen = fixture.map_screen;
    const ni = pattern.length;
    const nj = pattern[0].length;
    expect(screen.length).toBe(nj);
    expect(screen[0].length).toBe(ni);
    expect(screen[nj - 1][0]).toBe(pattern[0][0]); // A[0][0] bottom-left
    expect(screen[nj - 1][ni - 1]).toBe(pattern[ni - 1][0]); // A[last][0] bottom-right
    expect(screen[0][0]).toBe(pattern[0][nj - 1]); // A[0][last] top-left
  });

  it("uploaded images (raw A, createBasicSquareLayout)", () => {
    expect(plotlyScreen(toDisplay(pattern), createBasicSquareLayout())).toEqual(fixture.map_screen);
  });

  it("phase, illumination and pupil maps (createPhaseMapLayout)", () => {
    const layout = createPhaseMapLayout(pattern.length, 4, "");
    expect(plotlyScreen(toDisplay(pattern), layout)).toEqual(fixture.map_screen);
  });

  it("observed / model / residual PSFs (applyFFTShift = xsoft, createBasicSquareLayout)", () => {
    expect(plotlyScreen(applyFFTShift(pattern, 1.0), createBasicSquareLayout())).toEqual(
      fixture.psf_screen
    );
  });

  it("a +x tilt (A[i][j] = i) increases to the right, a +y tilt upwards", () => {
    const tiltX = Array.from({ length: 6 }, (_, i) => Array.from({ length: 6 }, () => i));
    const tiltY = Array.from({ length: 6 }, () => Array.from({ length: 6 }, (_, j) => j));
    const layout = createPhaseMapLayout(6, 4, "");
    const sx = plotlyScreen(toDisplay(tiltX), layout);
    const sy = plotlyScreen(toDisplay(tiltY), layout);
    expect(sx[0][5]).toBeGreaterThan(sx[0][0]); // right > left
    expect(sy[0][0]).toBeGreaterThan(sy[5][0]); // top > bottom
  });
});
