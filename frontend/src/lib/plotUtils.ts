/**
 * Utility functions for scientific plotting matching diversity.py conventions
 *
 * Display convention (identical to every figure of diversity.py, validated by Eric Gendron):
 *
 *   imshow(A.T, origin="lower")
 *
 * For a 2D array A[i][j] as returned by the backend (core/numpy indexing, i = numpy axis 0):
 * - axis 0 (i, the core's "x", same axis as xc / tip / optax_x) runs horizontally, left -> right;
 * - axis 1 (j, the core's "y", same axis as yc / tilt / optax_y) runs vertically, bottom -> top.
 *
 * In Plotly a heatmap draws z[row][col] with col along x and row along y, so we pass
 * z = transpose(A) (see toDisplay) and keep the y axis increasing upwards (never
 * autorange "reversed"). PSF images additionally get the core's fftshift (applyFFTShift,
 * = xsoft() of visualize_images). Pupil/illumination PNG thumbnails are built the same
 * way by the backend (compute.generate_thumbnail: flipud(A.T)).
 *
 * Guarded by src/lib/plotUtils.test.ts (npm test) and backend/tests/test_orientation.py,
 * which renders the core's own figures and writes the shared fixture
 * src/lib/__fixtures__/orientation.json.
 */

/**
 * Create basic square heatmap layout (responsive, no axes, no decorations)
 * Used for simple image displays in grids
 */
export const createBasicSquareLayout = () => ({
  xaxis: { visible: false, scaleanchor: "y" as const, constrain: "domain" as const },
  // origin="lower": row 0 of z at the bottom (see the display convention above)
  yaxis: {
    visible: false,
    scaleratio: 1,
    constrain: "domain" as const,
  },
  margin: { l: 0, r: 0, t: 0, b: 0 },
  autosize: true,
  paper_bgcolor: "rgba(0,0,0,0)",
  plot_bgcolor: "rgba(0,0,0,0)",
});

/**
 * Common plot config for scientific plots with interactive features
 * Enables mode bar for zooming/panning but removes selection tools
 */
export const scientificPlotConfig = {
  responsive: true,
  displayModeBar: true,
  displaylogo: false,
  modeBarButtonsToRemove: ["lasso2d", "select2d"] as ("lasso2d" | "select2d")[],
};

/**
 * Transpose a 2D matrix (equivalent to .T in Python/NumPy)
 */
export const transpose = (matrix: number[][]): number[][] => {
  if (!matrix || matrix.length === 0 || matrix[0].length === 0) {
    return matrix;
  }
  return matrix[0].map((_, colIndex) => matrix.map((row) => row[colIndex]));
};

/**
 * Core array A[i][j] (i = numpy axis 0) -> Plotly z, displayed as imshow(A.T, origin="lower")
 * with a layout from this file (y axis increasing upwards).
 */
export const toDisplay = transpose;

/**
 * Apply FFT-shift and transpose for image display
 * Matches diversity.py xsoft() function (line 1303)
 *
 * @param image - 2D image array
 * @param alpha - Contrast enhancement exponent (default 1.0)
 * @returns Shifted and transposed image ready for Plotly
 */
export const applyFFTShift = (image: number[][], alpha: number = 1.0): number[][] => {
  const N = image.length;
  const M = image[0].length;
  const shifted: number[][] = Array(M)
    .fill(0)
    .map(() => Array(N).fill(0));

  for (let i = 0; i < N; i++) {
    for (let j = 0; j < M; j++) {
      // FFT shift + transpose (.T in Python)
      const shiftI = (i + Math.floor(N / 2)) % N;
      const shiftJ = (j + Math.floor(M / 2)) % M;
      const val = image[shiftI][shiftJ];
      // Apply alpha (contrast enhancement)
      shifted[j][i] = Math.sign(val) * Math.pow(Math.abs(val), alpha);
    }
  }
  return shifted;
};

/**
 * Calculate zoom bounds for pupil display
 * Matches diversity.py zone calculation (line 1209)
 */
const getPupilZoomBounds = (N: number, pdiam: number): [number, number] => {
  const zoomMin = (N - pdiam * 1.1) / 2;
  const zoomMax = (N + pdiam * 1.1) / 2;
  return [zoomMin, zoomMax];
};

/**
 * Create pupil circle shape for Plotly overlay
 * Matches pupilArtist from diversity.py
 */
const createPupilCircleShape = (N: number, pdiam: number) => ({
  type: "circle" as const,
  xref: "x" as const,
  yref: "y" as const,
  x0: N / 2 - pdiam / 2,
  y0: N / 2 - pdiam / 2,
  x1: N / 2 + pdiam / 2,
  y1: N / 2 + pdiam / 2,
  line: {
    color: "rgba(128, 128, 128, 0.6)",
    width: 1,
  },
});

/**
 * Common Plotly layout for scientific phase maps
 * Ensures correct display conventions (origin='lower', transpose, zoom)
 */
export const createPhaseMapLayout = (N: number, pdiam: number, title: string) => {
  const [zoomMin, zoomMax] = getPupilZoomBounds(N, pdiam);

  return {
    title: {
      text: title,
      font: { size: 13 },
    },
    xaxis: {
      title: { text: "" },
      scaleanchor: "y" as const,
      range: [zoomMin, zoomMax] as [number, number],
      showticklabels: false,
      showgrid: false,
      zeroline: false,
      constrain: "domain" as const,
    },
    yaxis: {
      title: { text: "" },
      scaleratio: 1,
      // origin="lower", as in diversity.py (imshow(phase.T, origin="lower"))
      range: [zoomMin, zoomMax] as [number, number],
      showticklabels: false,
      showgrid: false,
      zeroline: false,
      constrain: "domain" as const,
    },
    shapes: [createPupilCircleShape(N, pdiam)],
    autosize: true,
    margin: { l: 10, r: 10, t: 30, b: 10 },
    paper_bgcolor: "rgba(0,0,0,0)",
    plot_bgcolor: "rgba(0,0,0,0)",
  };
};

/**
 * Diverging colorscale (matplotlib "RdBu_r" stops): blue = negative, white = 0,
 * red = positive. Neutral white centre, symmetric lightness on both sides.
 * Always use it with a symmetric range (see symmetricRange) so 0 stays white.
 */
export const DIVERGING_COLORSCALE: [number, string][] = [
  [0.0, "#053061"],
  [0.1, "#2166ac"],
  [0.2, "#4393c3"],
  [0.3, "#92c5de"],
  [0.4, "#d1e5f0"],
  [0.5, "#f7f7f7"],
  [0.6, "#fddbc7"],
  [0.7, "#f4a582"],
  [0.8, "#d6604d"],
  [0.9, "#b2182b"],
  [1.0, "#67001f"],
];

/** Symmetric [-m, m] range around zero, m = max |finite value| */
export const symmetricRange = (z: (number | null)[][]): [number, number] => {
  let m = 0;
  for (const row of z) {
    for (const v of row) {
      if (v !== null && Number.isFinite(v)) m = Math.max(m, Math.abs(v));
    }
  }
  if (m === 0) m = 1;
  return [-m, m];
};

/**
 * Replace values outside the pupil by null (rendered transparent by Plotly),
 * so that the pupil shape and central obscuration are visible.
 */
export const maskOutsidePupil = (z: number[][], mask?: number[][]): (number | null)[][] => {
  if (!mask || mask.length !== z.length || mask[0]?.length !== z[0]?.length) return z;
  return z.map((row, i) => row.map((v, j) => (mask[i][j] > 0 ? v : null)));
};
