/** Start of a run: from the initial setup, or from the result of a previous run */
import type { AnalysisRun, OpticalConfig } from "../types/session";

const SEED_KEYS = [
  "initial_phase",
  "initial_basis_fingerprint",
  "initial_illum",
  "initial_defoc_z",
  "initial_optax_x",
  "initial_optax_y",
  "initial_focscale",
  "initial_object_fwhm_pix",
  "initial_amplitude",
  "initial_background",
] as const;

/**
 * The setup alone. Sessions and favorites saved before the redesign may hold the values of a
 * continued run in their setup: they never start a run.
 */
export const withoutSeed = (config: OpticalConfig): OpticalConfig => {
  const clean: Record<string, unknown> = { ...config };
  for (const key of [...SEED_KEYS, "continued_from_run_id"]) delete clean[key];
  return clean as unknown as OpticalConfig;
};

/** The setup, started from the result of a run instead of its own initial values */
export const seedFromRun = (config: OpticalConfig, run: AnalysisRun): OpticalConfig => {
  const { results, config_info } = run.response;
  return {
    ...withoutSeed(config),
    initial_phase: results.phase,
    // Runs from before Lot 3 have no fingerprint: their (non-reproducible) basis cannot
    // be matched, so the backend refuses to continue them
    initial_basis_fingerprint: config_info.basis_fingerprint ?? "none",
    initial_illum: results.illum,
    initial_defoc_z: results.defoc_z,
    initial_optax_x: results.optax_x,
    initial_optax_y: results.optax_y,
    initial_focscale: results.focscale,
    initial_object_fwhm_pix: results.object_fwhm_pix,
    initial_amplitude: results.amplitude,
    initial_background: results.background,
  };
};

type SetupKey = Exclude<keyof OpticalConfig, (typeof SEED_KEYS)[number]>;

const SETUP_LABELS: Record<SetupKey, string> = {
  xc: "centre x",
  yc: "centre y",
  N: "computation size",
  defoc_z: "defocus",
  pupilType: "pupil shape",
  flattening: "flattening",
  obscuration: "obscuration",
  angle: "pupil rotation",
  nedges: "polygon edges",
  spiderAngle: "spider rotation",
  spiderArms: "spider arms",
  spiderOffset: "spider offsets",
  illum: "illumination",
  wvl: "wavelength",
  fratio: "f-ratio",
  pixelSize: "pixel size",
  edgeblur_percent: "edge blur",
  object_fwhm_pix: "object size",
  object_shape: "object shape",
  basis: "phase basis",
  Jmax: "Jmax",
};

/** Typed in Configure, but replaced by the values of the run a new run starts from */
const REPLACED_KEYS: SetupKey[] = ["defoc_z", "illum", "object_fwhm_pix"];

/** compute.BASIS_CONFIG_KEYS: a change makes the coefficients of the run unusable */
const BASIS_KEYS: SetupKey[] = [
  "basis",
  "Jmax",
  "N",
  "pupilType",
  "flattening",
  "obscuration",
  "angle",
  "nedges",
  "spiderAngle",
  "spiderArms",
  "spiderOffset",
  "edgeblur_percent",
  "wvl",
  "fratio",
  "pixelSize",
];

const sameValue = (a: unknown, b: unknown): boolean =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

const changedKeys = (a: OpticalConfig, b: OpticalConfig, keys: SetupKey[]): SetupKey[] =>
  keys.filter((key) => !sameValue(a[key], b[key]));

const labels = (keys: SetupKey[]): string[] => keys.map((key) => SETUP_LABELS[key]);

/** Setup values that differ between a run and its parent and were really used by the run */
export const setupChanges = (parent: AnalysisRun, run: AnalysisRun): string[] =>
  labels(
    changedKeys(
      parent.config,
      run.config,
      (Object.keys(SETUP_LABELS) as SetupKey[]).filter((key) => !REPLACED_KEYS.includes(key))
    )
  );

/** First known run of the chain: the others ignored the defocus, illumination and object size typed */
const firstOfChain = (runs: AnalysisRun[], run: AnalysisRun): AnalysisRun => {
  let first = run;
  for (;;) {
    const parentId = first.parent_run_id;
    const parent = parentId ? runs.find((r) => r.id === parentId) : undefined;
    if (!parent) return first;
    first = parent;
  }
};

/**
 * Values the chain really started from. If the first run had a parent, deleted since, they are the
 * ones it received from it, maybe fitted, and not those typed at that time.
 */
const startValues = ({ config }: AnalysisRun): OpticalConfig =>
  config.initial_phase === undefined
    ? config
    : {
        ...config,
        defoc_z: config.initial_defoc_z ?? config.defoc_z,
        illum: config.initial_illum ?? config.illum,
        object_fwhm_pix: config.initial_object_fwhm_pix ?? config.object_fwhm_pix,
      };

export interface StartCheck {
  /** Values typed in Configure that the run would replace by its own */
  replaced: string[];
  /** Changes that put the modes of the run in another basis: the backend refuses such a start */
  basis: string[];
  /** Run computed before reproducible bases: it cannot be continued */
  unknownBasis: boolean;
  /** Images of the run, when the session no longer has the same number */
  imageCount: number | null;
}

/** What starting from `run` means with the current setup */
export const checkStart = (
  runs: AnalysisRun[],
  run: AnalysisRun,
  config: OpticalConfig,
  imageCount: number
): StartCheck => {
  const { config_info, results } = run.response;
  // N empty = size of the data format
  const size = (c: OpticalConfig) => c.N ?? parseInt(config_info.data_format, 10);
  const basisKeys = changedKeys(run.config, config, BASIS_KEYS).filter(
    (key) => key !== "N" || size(run.config) !== size(config)
  );
  const replaced = changedKeys(startValues(firstOfChain(runs, run)), config, REPLACED_KEYS);

  return {
    replaced: replaced.map((key) =>
      key === "defoc_z" && results.focscale !== 1
        ? `defocus (and its scale, ${results.focscale.toFixed(3)})`
        : SETUP_LABELS[key]
    ),
    basis: labels(basisKeys),
    unknownBasis: !config_info.basis_fingerprint,
    imageCount: results.defoc_z.length !== imageCount ? results.defoc_z.length : null,
  };
};
