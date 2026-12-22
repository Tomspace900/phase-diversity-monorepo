import {
  DEFAULT_SEARCH_FLAGS,
  generateDefaultConfig,
  type AnalysisRun,
  type ImageSource,
  type OpticalConfig,
  type SearchFlags,
} from "../../types/session";

interface RunOptions {
  parent?: string;
  modes?: number;
  chi2?: number;
  snr?: boolean;
  wfe?: number;
  flags?: Partial<SearchFlags>;
  config?: Partial<OpticalConfig>;
  focscale?: number;
  defocus?: number[];
  basis?: string;
  fingerprint?: string;
  images?: ImageSource[];
}

export const makeSources = (count: number, file = "file-a"): ImageSource[] =>
  Array.from({ length: count }, (_, source_hdu_index) => ({
    file_id: file,
    source_file: "a.fits",
    source_hdu_index,
  }));

/** A stored run with the few fields read by the code under test */
export const makeRun = (id: string, options: RunOptions = {}): AnalysisRun => {
  const { chi2 = 1, snr = false, modes = 10, fingerprint = "abc" } = options;
  const config = { ...generateDefaultConfig(2), ...options.config };
  return {
    id,
    timestamp: "2026-12-22T10:00:00.000Z",
    parent_run_id: options.parent,
    images: options.images ?? makeSources(2),
    config,
    flags: { ...DEFAULT_SEARCH_FLAGS, estimate_snr: snr, ...options.flags },
    response: {
      duration_ms: 1000,
      config_info: {
        basis_type: options.basis ?? "eigen",
        basis_fingerprint: fingerprint,
        data_format: "128x128",
      },
      results: {
        phase: Array.from({ length: modes }, (_, i) => i / 10),
        illum: [1, 0, 0, 0],
        defoc_z: options.defocus ?? config.defoc_z,
        optax_x: [0.1, 0.2],
        optax_y: [0.3, 0.4],
        focscale: options.focscale ?? 1,
        object_fwhm_pix: 0.7,
        amplitude: [5, 6],
        background: [1, 2],
        rms_stats: { weighted_notiltdef: options.wfe ?? 80 },
        fit_criterion: { reduced_chi2: chi2, uniform_weights: !snr, zero_weight_pixels: 0 },
      },
    },
  } as unknown as AnalysisRun;
};
