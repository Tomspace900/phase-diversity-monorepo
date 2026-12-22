// Interface pour les stats GLOBALES de la collection
export interface DatasetStats {
  shape: [number, number, number]; // [N, H, W]
  min: number;
  max: number;
  mean: number;
  std: number;
  original_dtype: string; // Of each file, "uint16, float32" if they differ
}

// Interface pour les infos SPECIFIQUES à chaque image
export interface ImageInfo {
  source_file: string; // Nom du fichier d'origine
  source_hdu_index: number; // Index du HDU dans ce fichier
  file_id: string; // One per file added: two files can have the same name
  dtype: string; // Type of the values in the file
  header: Record<string, unknown>; // Le header FITS sérialisé
}

/** Where an image comes from, enough to tell whether two runs used the same images */
export type ImageSource = Pick<ImageInfo, "file_id" | "source_file" | "source_hdu_index">;

// L'objet de réponse final
export interface ParsedImages {
  images: number[][][]; // Le gros tableau 3D [N, H, W]
  stats: DatasetStats; // Stats globales
  image_info: ImageInfo[]; // Liste d'infos [N], indexée comme le tableau 'images'
}

export interface OpticalConfig {
  // Image positioning
  xc?: number | null;
  yc?: number | null;
  N?: number | null;

  // Defocus configuration
  defoc_z: number[]; // meters

  // Pupil configuration
  pupilType: number; // 0: disk, 1: polygon, 2: ELT
  flattening: number;
  obscuration: number;
  angle: number;
  nedges: number;
  spiderAngle: number;
  spiderArms: number[];
  spiderOffset: number[];

  // Illumination
  illum: number[];

  // Optical system parameters
  wvl: number; // wavelength in meters
  fratio: number; // f-number
  pixelSize: number; // meters
  edgeblur_percent: number;

  // Object parameters
  object_fwhm_pix: number;
  object_shape: string; // 'gaussian', 'airy', etc.

  // Phase basis
  basis: "eigen" | "eigenfull" | "zernike" | "zonal";
  Jmax: number;

  // Result of the run a new run starts from: only in the config sent for a run and stored with
  // it (lib/runStart.ts), never in Session.currentConfig
  initial_phase?: number[];
  // config_info.basis_fingerprint of the continued run: the backend refuses (409 basis_mismatch)
  // to inject initial_phase into a different modal basis
  initial_basis_fingerprint?: string;
  initial_illum?: number[];
  initial_defoc_z?: number[];
  initial_optax_x?: number[];
  initial_optax_y?: number[];
  initial_focscale?: number;
  initial_object_fwhm_pix?: number;
  initial_amplitude?: number[];
  initial_background?: number[];
}

export interface SearchFlags {
  defoc_z_flag: boolean;
  focscale_flag: boolean;
  optax_flag: boolean;
  amplitude_flag: boolean;
  background_flag: boolean;
  phase_flag: boolean;
  illum_flag: boolean;
  objsize_flag: boolean;
  estimate_snr: boolean;
  saturation_limit: number | null; // raw ADU; pixels above are excluded from the fit (null = no limit)
  nb_modes?: number | null; // number of fitted phase modes (null/absent = core default, 10)
  verbose: boolean;
  tolerance: number;
}

export interface ConfigInfo {
  pdiam: number;
  nphi: number;
  sampling_factor: number;
  computation_format: string;
  data_format: string;
  basis_type: string;
  phase_modes: number; // size of the modal basis (same as basis_size)
  basis_size: number;
  fitted_modes: number; // modes actually fitted (core default 10)
  basis_fingerprint: string; // identifies the modal basis ("Continue" needs the same)
  // Numbers of fitted modes n that separate two equivalent modes (n and n + 1)
  pair_splitting_modes: number[];
}

export interface PreviewConfigResponse {
  success: boolean;
  config_info: ConfigInfo;
  pupil_image: string; // base64 PNG
  illumination_image: string; // base64 PNG
  warnings: string[]; // algorithm warnings
}

export interface PhaseResults {
  phase: number[]; // modal coefficients (basis units, reused by "Continue from run")
  // Signed RMS (nm) of each fitted mode's phase over the pupil (sign = sign of the coefficient):
  // weighted = core's "Weighted" RMS (pupil-illumination weighted), raw = np.std; per_mode =
  // what the UI shows: modes 1-3 = core's Zernike-normalised tip/tilt/defocus
  // (tiptilt_defocus_stats), modes >= 4 = weighted (use modeNmRms()).
  // Null for the zonal basis.
  phase_nm_rms: { weighted: number[]; raw: number[]; per_mode: number[] } | null;
  // Criterion minimised by search_phase (lmfit): chi2 = Σ w·(observed − model)² over all pixels,
  // w = fit weights (1, or 1/variance with estimate_snr; 0 above the saturation limit);
  // reduced_chi2 = chi2 / nfree, nfree = count(w ≠ 0) − nfit (the value lmfit prints).
  fit_criterion: {
    chi2: number;
    nfree: number;
    nfit: number;
    reduced_chi2: number;
    zero_weight_pixels: number;
    uniform_weights: boolean;
  };
  phase_map: number[][]; // 2D phase map (full, with tip-tilt-defocus)
  phase_map_notilt: number[][]; // 2D phase map without tip-tilt
  phase_map_notiltdef: number[][]; // 2D phase map without tip-tilt-defocus
  pupilmap: number[][]; // 2D pupil function
  pupillum: number[][]; // 2D pupil illumination map
  defoc_z: number[];
  focscale: number;
  optax_x: number[];
  optax_y: number[];
  optax_pixels: { x: number[]; y: number[] }; // optical axis position in pixels
  amplitude: number[];
  background: number[];
  illum: number[];
  object_fwhm_pix: number;
  origin_images: number[][][]; // processed input images used by diversity
  model_images: number[][][]; // fitted/retrieved PSF images
  image_differences: number[][][]; // input - retrieved differences (clipped to saturation limit if set)
  saturation: {
    limit: number | null; // raw ADU, null = no limit
    saturated_pixels: number[]; // per image, pixels excluded from the fit
    pixels_per_image: number; // size of the (cropped) image used by the fit
  };
  rms_stats: {
    raw: number; // RMS of full phase (nm)
    weighted: number; // weighted RMS of full phase (nm)
    raw_notilt: number; // RMS without tip-tilt (nm)
    weighted_notilt: number; // weighted RMS without tip-tilt (nm)
    raw_notiltdef: number; // RMS without tip-tilt-defocus (nm)
    weighted_notiltdef: number; // weighted RMS without tip-tilt-defocus (nm)
  };
  tiptilt_defocus_stats: {
    tip: { nm_rms: number; lambda_D: number; pixels: number; mm: number };
    tilt: { nm_rms: number; lambda_D: number; pixels: number; mm: number };
    defocus: { nm_rms: number; pixels: number; mm: number };
  };
}

export interface SearchPhaseResponse {
  success: boolean;
  config_info: ConfigInfo;
  pupil_image: string; // base64 PNG
  illumination_image: string; // base64 PNG
  results: PhaseResults;
  duration_ms: number;
  warnings: string[]; // non-blocking algorithm warnings
}

export interface CachedPreview {
  preview: PreviewConfigResponse;
  config: OpticalConfig; // Config used to generate this preview
  log: string[]; // Lines printed by the core
}

export interface AnalysisRun {
  id: string; // UUID
  timestamp: string; // ISO timestamp
  parent_run_id?: string; // ID of parent run if this is a continuation
  images: ImageSource[]; // images used, in order: those of the session may have changed since
  config: OpticalConfig; // snapshot of config used
  flags: SearchFlags;
  response: SearchPhaseResponse; // full response from backend
  notes?: string; // User notes about this run
  log?: string[]; // lines printed by the core during the run (absent if none was received)
}

export interface Session {
  id: string; // UUID
  name: string; // user-editable
  created_at: string; // ISO timestamp
  updated_at: string; // ISO timestamp

  // Images data
  images: ParsedImages | null;

  // Current/default configuration
  currentConfig: OpticalConfig | null;

  // Last generated preview (cached for performance)
  lastPreview: CachedPreview | null;

  // History of all analysis runs
  runs: AnalysisRun[];
}

export type RunArrayKey =
  | "phase_map"
  | "phase_map_notilt"
  | "phase_map_notiltdef"
  | "pupilmap"
  | "pupillum"
  | "origin_images"
  | "model_images"
  | "image_differences";

/** A map ready to draw (row 0 at the bottom of the screen), NaN outside the pupil */
export interface Thumbnail {
  shape: number[]; // [rows, columns]
  data: Float32Array;
  range: [number, number]; // scale
}

/** A session of the list: only the opened session is entirely in memory */
export interface SessionSummary extends Pick<Session, "id" | "name" | "created_at" | "updated_at"> {
  imageCount: number;
  runCount: number;
  wfe: number | null; // of the last run, null = no run, or phase not fitted
  observed: Thumbnail | null; // first image
  phase: Thumbnail | null; // last run
}

export interface FavoriteConfig {
  id: string; // UUID
  name: string;
  config: OpticalConfig;
}

// Default optical configuration used as a base for generating configs
// Note: defoc_z will be dynamically generated based on number of images
const DEFAULT_OPTICAL_CONFIG: OpticalConfig = {
  xc: null,
  yc: null,
  N: null,
  defoc_z: [], // Will be populated by generateDefaultConfig()
  pupilType: 0,
  flattening: 1.0,
  obscuration: 0.28,
  angle: 0.0,
  nedges: 0,
  spiderAngle: 0.0,
  spiderArms: [],
  spiderOffset: [],
  illum: [1.0, 0, 0, 0],
  wvl: 800e-9,
  fratio: 30.0,
  pixelSize: 7.4e-6,
  edgeblur_percent: 3.0,
  object_fwhm_pix: 0.7,
  object_shape: "gaussian",
  basis: "eigen",
  Jmax: 55,
};

/**
 * Generate default optical configuration based on number of images
 * Returns a config with predefined defocus values for 2-10 images
 */
export const generateDefaultConfig = (numImages: number): OpticalConfig => {
  // Predefined defocus values for each image count
  const defocusPresets: Record<number, number[]> = {
    2: [-0.01, 0.01],
    3: [-0.01, 0.0, 0.01],
    4: [-0.015, -0.005, 0.005, 0.015],
    5: [-0.02, -0.01, 0.0, 0.01, 0.02],
    6: [-0.025, -0.015, -0.005, 0.005, 0.015, 0.025],
    7: [-0.03, -0.02, -0.01, 0.0, 0.01, 0.02, 0.03],
    8: [-0.035, -0.025, -0.015, -0.005, 0.005, 0.015, 0.025, 0.035],
    9: [-0.04, -0.03, -0.02, -0.01, 0.0, 0.01, 0.02, 0.03, 0.04],
    10: [-0.045, -0.035, -0.025, -0.015, -0.005, 0.005, 0.015, 0.025, 0.035, 0.045],
  };

  // Clamp to valid range and get preset
  const clampedNum = Math.max(2, Math.min(10, numImages));
  const defoc_z = defocusPresets[clampedNum];

  return {
    ...DEFAULT_OPTICAL_CONFIG,
    defoc_z,
  };
};

export const DEFAULT_SEARCH_FLAGS: SearchFlags = {
  defoc_z_flag: false,
  focscale_flag: false,
  optax_flag: true,
  amplitude_flag: true,
  background_flag: false,
  phase_flag: true,
  illum_flag: false,
  objsize_flag: false,
  estimate_snr: false,
  saturation_limit: null,
  nb_modes: null,
  verbose: false,
  tolerance: 1e-5,
};
