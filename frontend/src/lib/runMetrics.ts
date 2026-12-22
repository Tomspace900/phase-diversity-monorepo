import type { AnalysisRun, ConfigInfo, PhaseResults } from "../types/session";
import { signed } from "./format";

const MODE_NAMES: Record<number, string> = { 1: "tip", 2: "tilt", 3: "defocus" };

/** Name of the first modes of the phase basis (1-based), empty for higher modes */
export const modeLabel = (mode: number): string => MODE_NAMES[mode] ?? "";

/** Headline wavefront error used to compare runs: weighted RMS without tip/tilt/defocus (nm) */
export const runWfeNm = (run: AnalysisRun): number | null => {
  const v = run.response.results.rms_stats?.weighted_notiltdef;
  if (typeof v !== "number" || !Number.isFinite(v)) return null;
  // Phase not fitted (and no inherited phase): 0 nm would be misleading
  if (v === 0 && !run.flags.phase_flag) return null;
  return v;
};

/**
 * Reduced χ² of the fit: the criterion minimised by search_phase (Σ w·(observed − model)² /
 * nfree, as lmfit prints it). Null for runs computed before it was returned.
 */
export const runChi2 = (run: AnalysisRun): number | null => {
  const v = run.response.results.fit_criterion?.reduced_chi2;
  return typeof v === "number" && Number.isFinite(v) ? v : null;
};

/** Fit weighting of a run (uniform or SNR weights, pixels excluded): χ² only compare within one */
export const chi2Weighting = (run: AnalysisRun): string | null => {
  const fc = run.response.results.fit_criterion;
  return fc ? `${fc.uniform_weights ? "uniform" : "snr"}:${fc.zero_weight_pixels}` : null;
};

export const CHI2_TOOLTIP =
  "Reduced χ² of the fit: Σ w·(observed − model)² / (valid pixels − fitted parameters), the " +
  "quantity minimised by search_phase (lmfit). w = 1, or 1/variance when the SNR is estimated; " +
  "pixels above the saturation limit are excluded. Only comparable between runs on the same " +
  "images with the same weighting.";

export const formatChi2 = (v: number): string =>
  Math.abs(v) >= 1e4 || (v !== 0 && Math.abs(v) < 1e-2) ? v.toExponential(3) : v.toFixed(3);

/** Radial and azimuthal orders (n, m) of Noll mode i, as zernike.zer() of the core */
export const zernikeOrders = (noll: number): { n: number; m: number } => {
  if (noll <= 1) return { n: 0, m: 0 };
  const n = Math.floor((-1 + Math.sqrt(8 * (noll - 1) + 1)) / 2);
  const p = noll - (n * (n + 1)) / 2;
  const k = n % 2;
  const m = Math.floor((p + k) / 2) * 2 - k;
  return { n, m };
};

const RADIAL_NAMES: Record<number, string[]> = {
  // index = rank of n among the orders having this m (n = m, m + 2, m + 4, ...)
  0: ["Piston", "Defocus", "Spherical", "2nd spherical", "3rd spherical"],
  1: ["Tilt", "Coma", "2nd coma", "3rd coma"],
  2: ["Astigmatism", "2nd astigmatism", "3rd astigmatism"],
  3: ["Trefoil", "2nd trefoil", "3rd trefoil"],
  4: ["Tetrafoil", "2nd tetrafoil"],
  5: ["Pentafoil", "2nd pentafoil"],
  6: ["Hexafoil"],
};

/**
 * Name of Noll mode i with its angular factor. The core multiplies by cos(mθ) for even i
 * and sin(mθ) for odd i, θ = atan2(y, x) with x = array axis 0 (left to right on screen)
 * and y = axis 1 (bottom to top), so "cos θ" modes vary along x and "sin θ" along y.
 */
export const zernikeName = (noll: number): string => {
  const { n, m } = zernikeOrders(noll);
  if (n === 1) return noll === 2 ? "Tip (cos θ, x)" : "Tilt (sin θ, y)";
  const base = RADIAL_NAMES[m]?.[(n - m) / 2] ?? `n=${n}, m=${m}`;
  if (m === 0) return base;
  const fn = noll % 2 === 0 ? "cos" : "sin";
  const angle = m === 1 ? "θ" : `${m}θ`;
  const axis = m === 1 ? (fn === "cos" ? ", x" : ", y") : "";
  return `${base} (${fn} ${angle}${axis})`;
};

/**
 * Noll index of fitted mode k (1-based) in the core's "zernike" basis, which starts at
 * Z2 (diversity.make_zernike_basis); null for the other bases.
 */
export const nollIndexOfMode = (mode: number, basis: string): number | null =>
  basis === "zernike" ? mode + 1 : null;

/** Name of fitted mode k: "Z5 · Astigmatism (sin 2θ)" in the zernike basis, else tip/tilt/defocus */
export const modeName = (mode: number, basis: string): string => {
  const noll = nollIndexOfMode(mode, basis);
  return noll !== null ? `Z${noll} · ${zernikeName(noll)}` : modeLabel(mode);
};

/** Warning when fitting n modes keeps only one mode of an equivalent pair, else null */
export const pairSplitWarning = (n: number, info: ConfigInfo | undefined): string | null =>
  info?.pair_splitting_modes?.includes(n)
    ? `Modes ${n} and ${n + 1} are an equivalent pair: fitting only mode ${n} makes the result ` +
      `depend on an arbitrary choice. Prefer ${n - 1} or ${n + 1} modes.`
    : null;

/** Modes 1-3 (tip, tilt, defocus) are shown with the core's own Zernike normalisation */
export const CORE_NORMALISED_MODES = 3;

/**
 * Per-mode nm rms shown in the UI and exports (decision of the core's author): modes 1-3 =
 * the core's tip/tilt/defocus values (Zernike-normalised, tiptilt_defocus_stats), modes ≥ 4 =
 * weighted RMS of the mode over the pupil. Backend `phase_nm_rms.per_mode`; rebuilt from the
 * same fields for runs stored before it existed. Null without nm values (zonal, before Lot 3).
 */
export const modeNmRms = (results: PhaseResults): number[] | null => {
  const nm = results.phase_nm_rms;
  if (!nm || !Array.isArray(nm.weighted)) return null;
  if (Array.isArray(nm.per_mode)) return nm.per_mode;
  const ttd = results.tiptilt_defocus_stats;
  const core = [ttd?.tip?.nm_rms, ttd?.tilt?.nm_rms, ttd?.defocus?.nm_rms];
  return nm.weighted.map((v, i) =>
    i < CORE_NORMALISED_MODES && typeof core[i] === "number" ? (core[i] as number) : v
  );
};

export interface ModeValues {
  values: number[];
  unit: "nm rms" | "basis units";
}

/** nm rms per mode, or the raw coefficients of the runs that have none (zonal, old runs) */
export const modeValues = (results: PhaseResults): ModeValues => {
  const nm = modeNmRms(results);
  return nm && nm.length === results.phase.length
    ? { values: nm, unit: "nm rms" }
    : { values: results.phase, unit: "basis units" };
};

/** "+63.6" in nm rms, "+1.23e-2" in basis units */
export const formatMode = (v: number, unit: ModeValues["unit"]): string =>
  unit === "nm rms"
    ? signed(v)
    : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toExponential(1)}`;
