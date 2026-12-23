/** Start of a run: from the initial setup, or from the result of a previous run */
import type { AnalysisRun, OpticalConfig } from "../types/session";
import type { RunNode } from "./runUtils";

/** The setup, started from the result of a run instead of its own initial values */
export const seedFromRun = (config: OpticalConfig, run: AnalysisRun): OpticalConfig => {
  const { results, config_info } = run.response;
  return {
    ...config,
    initial_phase: results.phase,
    initial_basis_fingerprint: config_info.basis_fingerprint,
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

type SetupKey = Exclude<keyof OpticalConfig, `initial_${string}`>;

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
const firstOfChain = (node: RunNode): RunNode => (node.parent ? firstOfChain(node.parent) : node);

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
  /** Number of the run made with the previous typed values: the first of the chain */
  replacedSince: number;
  /** Fitted focal scale of the run, when it applies to the defocus that is kept */
  focscale: number | null;
  /** Changes that put the modes of the run in another basis: the backend refuses such a start */
  basis: string[];
}

/** What starting from this run means with the current setup */
export const checkStart = (node: RunNode, config: OpticalConfig): StartCheck => {
  const { run } = node;
  const { config_info, results } = run.response;
  // N empty = size of the data format
  const size = (c: OpticalConfig) => c.N ?? parseInt(config_info.data_format, 10);
  const basisKeys = changedKeys(run.config, config, BASIS_KEYS).filter(
    (key) => key !== "N" || size(run.config) !== size(config)
  );
  const first = firstOfChain(node);
  const replaced = changedKeys(startValues(first.run), config, REPLACED_KEYS);

  return {
    replaced: labels(replaced),
    replacedSince: first.runNumber,
    focscale: replaced.includes("defoc_z") && results.focscale !== 1 ? results.focscale : null,
    basis: labels(basisKeys),
  };
};

/** "Defocus, illumination and object size" */
const sentenceList = (names: string[]): string => {
  const text =
    names.length < 2
      ? names.join("")
      : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** Said before the run. The other settings changed in Configure are used: nothing to say. */
export const startNotice = (
  { replaced, replacedSince, focscale, basis }: StartCheck,
  runNumber: number,
  nextNumber: number
): string | null => {
  if (basis.length > 0)
    return (
      `${sentenceList(basis)} changed in Configure since run ${runNumber}. ` +
      `The modes are no longer the same: run ${nextNumber} cannot start from run ${runNumber}.`
    );
  if (replaced.length > 0)
    return (
      `${sentenceList(replaced)} changed in Configure since run ${replacedSince}. ` +
      `Run ${nextNumber} starts with the values of run ${runNumber}` +
      (focscale === null ? "" : ` (focal scale ${focscale.toFixed(3)} included)`) +
      ", not the new ones."
    );
  return null;
};
