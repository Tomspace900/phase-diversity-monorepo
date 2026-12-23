/**
 * Pixels of the small maps drawn on a canvas (images, Compare, Tree). The large viewer uses Plotly.
 *
 * The input is what a Plotly heatmap receives, prepared by the helpers of plotUtils (toDisplay,
 * applyFFTShift, maskOutsidePupil): z[row][col], row 0 at the BOTTOM of the screen, as
 * imshow(A.T, origin="lower"). Guarded by raster.test.ts with the same fixture as plotUtils.test.ts.
 */

export type DisplayMap = (number | null)[][];
export type ColorStops = [position: number, color: string][];

const LUT_SIZE = 256;

export const GREY_COLORSCALE: ColorStops = [
  [0, "#000000"],
  [1, "#ffffff"],
];

const hexToRgb = (hex: string): number[] =>
  [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));

/** RGB table of a colour scale given as "#rrggbb" stops */
export const colorTable = (stops: ColorStops): Uint8ClampedArray => {
  const table = new Uint8ClampedArray(LUT_SIZE * 3);
  const colors = stops.map(([, color]) => hexToRgb(color));
  let stop = 0;
  for (let i = 0; i < LUT_SIZE; i++) {
    const t = i / (LUT_SIZE - 1);
    while (stop < stops.length - 2 && t > stops[stop + 1][0]) stop++;
    const [from, to] = [stops[stop][0], stops[stop + 1][0]];
    const f = Math.min(1, Math.max(0, (t - from) / (to - from)));
    for (let c = 0; c < 3; c++)
      table[i * 3 + c] = colors[stop][c] + f * (colors[stop + 1][c] - colors[stop][c]);
  }
  return table;
};

export interface Raster {
  width: number;
  height: number;
  /** RGBA, first row at the top of the screen, as ImageData */
  data: Uint8ClampedArray<ArrayBuffer>;
}

/** Same contrast as applyFFTShift: sign(v)·|v|^alpha */
export const applyContrast = (v: number, alpha: number): number =>
  alpha === 1 ? v : Math.sign(v) * Math.pow(Math.abs(v), alpha);

/** Null and non-finite values are transparent. `range` is in the units of z, before the contrast. */
export const paintMap = (
  z: DisplayMap,
  range: [number, number],
  colors: Uint8ClampedArray,
  contrast = 1
): Raster => {
  const height = z.length;
  const width = z[0]?.length ?? 0;
  const data = new Uint8ClampedArray(width * height * 4);
  const low = applyContrast(range[0], contrast);
  const span = applyContrast(range[1], contrast) - low;
  const last = LUT_SIZE - 1;

  for (let row = 0; row < height; row++) {
    const values = z[row];
    let p = (height - 1 - row) * width * 4;
    for (let col = 0; col < width; col++, p += 4) {
      const v = values[col];
      if (v === null || !Number.isFinite(v)) continue;
      const t = span > 0 ? (applyContrast(v, contrast) - low) / span : 0.5;
      const c = Math.round(Math.min(1, Math.max(0, t)) * last) * 3;
      data[p] = colors[c];
      data[p + 1] = colors[c + 1];
      data[p + 2] = colors[c + 2];
      data[p + 3] = 255;
    }
  }
  return { width, height, data };
};

export interface PixelValue {
  x: number;
  y: number;
  value: number;
}

/**
 * Pixel under a point of a box in which the map is centred, as large as it fits (object-contain).
 * The point is measured from the top left corner of the box; y = 0 is at the bottom, as in Blink.
 */
export const pixelAt = (
  z: DisplayMap,
  point: { left: number; top: number },
  box: { width: number; height: number }
): PixelValue | null => {
  const rows = z.length;
  const columns = z[0]?.length ?? 0;
  if (rows === 0 || columns === 0) return null;
  const size = Math.min(box.width / columns, box.height / rows);
  const x = Math.floor((point.left - (box.width - columns * size) / 2) / size);
  const y = rows - 1 - Math.floor((point.top - (box.height - rows * size) / 2) / size);
  const value = z[y]?.[x];
  return value === undefined || value === null ? null : { x, y, value };
};
