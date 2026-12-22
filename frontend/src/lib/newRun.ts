/** Settings of the next run, as typed, and what they mean for the core */
import type { AnalysisRun, ConfigInfo, OpticalConfig, SearchFlags } from "../types/session";
import { compact, pythonNumber } from "./format";
import { pairSplitWarning } from "./runMetrics";

export type FitFlag =
  | "phase_flag"
  | "optax_flag"
  | "amplitude_flag"
  | "background_flag"
  | "defoc_z_flag"
  | "focscale_flag"
  | "illum_flag"
  | "objsize_flag";

export const FIT_FLAGS: { key: FitFlag; label: string; short: string }[] = [
  { key: "phase_flag", label: "Phase aberrations", short: "phase" },
  { key: "optax_flag", label: "Optical axis shifts", short: "optical axis" },
  { key: "amplitude_flag", label: "Amplitude scaling", short: "amplitude" },
  { key: "background_flag", label: "Background level", short: "background" },
  { key: "defoc_z_flag", label: "Defocus values", short: "defocus" },
  { key: "focscale_flag", label: "Focal scale", short: "focal scale" },
  { key: "illum_flag", label: "Illumination", short: "illumination" },
  { key: "objsize_flag", label: "Object size", short: "object size" },
];

const BASIC: FitFlag[] = ["phase_flag", "optax_flag", "amplitude_flag"];

export const PRESETS: { name: string; fitted: FitFlag[] }[] = [
  { name: "Basic", fitted: BASIC },
  { name: "Full", fitted: FIT_FLAGS.map((f) => f.key) },
  { name: "Phase only", fitted: ["phase_flag"] },
  { name: "Illumination", fitted: [...BASIC, "illum_flag"] },
];

export interface NewRunForm {
  fitted: FitFlag[];
  estimateSnr: boolean;
  tolerance: string;
  saturation: string;
  /** By start (run id or INITIAL_START): each start has its own minimum */
  modes: Record<string, string>;
}

export const INITIAL_START = "initial";

export const DEFAULT_FORM: NewRunForm = {
  fitted: BASIC,
  estimateSnr: false,
  tolerance: "1e-5",
  saturation: "",
  modes: {},
};

export const presetOf = (fitted: FitFlag[]): string | null =>
  PRESETS.find(
    (p) => p.fitted.length === fitted.length && p.fitted.every((f) => fitted.includes(f))
  )?.name ?? null;

/** Modes fitted when no number is given: the core's default (10), or the whole basis if smaller */
const defaultModes = (basisSize?: number): number => Math.min(10, basisSize ?? 10);

/** Size of the modal basis, undefined when only a preview can tell (zonal, eigenfull) */
export const basisSizeOf = (
  config: OpticalConfig,
  previewInfo?: ConfigInfo
): number | undefined => {
  if (config.basis === "zonal" || config.basis === "eigenfull")
    return previewInfo?.basis_type === config.basis
      ? (previewInfo.basis_size ?? previewInfo.phase_modes)
      : undefined;
  return config.basis === "zernike" ? config.Jmax - 1 : config.Jmax;
};

export interface PixelCounter {
  max: number;
  total: number;
  /** Pixels strictly above the limit, in the uploaded images */
  above: (limit: number) => number;
}

export interface NewRunContext {
  /** Run it starts from, null = initial setup */
  start: { run: AnalysisRun; runNumber: number } | null;
  config: OpticalConfig | null;
  basisSize?: number;
  /** Preview made with the current pupil and basis, if any */
  previewInfo?: ConfigInfo;
  pixels: PixelCounter | null;
}

export interface NewRunCheck {
  flags: SearchFlags;
  errors: { modes?: string; tolerance?: string; saturation?: string };
  /** Points to know before the run, never blocking */
  notes: { modes?: string; saturation?: string; flags?: string };
  modesPlaceholder: string;
  modesDisabled: boolean;
  /** Modes in the phase vector of the run, null for the zonal basis */
  modeCount: number | null;
}

/** "" = not given, NaN = not a number */
const parse = (text: string): number | null => (text.trim() === "" ? null : Number(text));

export const checkNewRun = (form: NewRunForm, context: NewRunContext): NewRunCheck => {
  const { start, config, basisSize, previewInfo, pixels } = context;
  const errors: NewRunCheck["errors"] = {};
  const notes: NewRunCheck["notes"] = {};
  const isFitted = (flag: FitFlag) => form.fitted.includes(flag);

  const startModes = start?.run.response.results.phase.length;
  const zonal = config?.basis === "zonal";
  const modesDisabled = zonal || !isFitted("phase_flag");
  const typedModes = modesDisabled ? null : parse(form.modes[start?.run.id ?? INITIAL_START] ?? "");
  if (typedModes !== null) {
    if (!Number.isInteger(typedModes)) errors.modes = "not an integer";
    else if (startModes !== undefined && typedModes < startModes)
      errors.modes = `min ${startModes}, as run ${start?.runNumber}`;
    else if (typedModes < 3) errors.modes = "min 3";
    else if (basisSize !== undefined && typedModes > basisSize)
      errors.modes = `max ${basisSize}, size of the basis`;
  }
  const modeCount = zonal ? null : (typedModes ?? startModes ?? defaultModes(basisSize));
  if (isFitted("phase_flag") && !errors.modes && modeCount !== null)
    notes.modes = pairSplitWarning(modeCount, previewInfo) ?? undefined;

  const tolerance = parse(form.tolerance);
  if (tolerance === null || !Number.isFinite(tolerance)) errors.tolerance = "not a number";
  else if (tolerance <= 0) errors.tolerance = "must be above 0";

  const saturation = parse(form.saturation);
  if (saturation !== null) {
    if (!Number.isFinite(saturation)) errors.saturation = "not a number";
    else if (saturation <= 0) errors.saturation = "must be above 0";
    else if (pixels) {
      const above = pixels.above(saturation);
      const percent = (above / pixels.total) * 100;
      notes.saturation =
        above === 0
          ? `No pixel excluded: the images stay below ${compact(pixels.max, 5)} ADU.`
          : `${above} pixels excluded, ${percent.toFixed(2)} %.` +
            (percent > 5 ? " More than 5 %: check that the limit is in raw ADU." : "");
    }
  }

  if (form.fitted.length + (form.estimateSnr ? 1 : 0) > 6)
    notes.flags = "Many parameters fitted: the convergence may be slow.";

  const flag = (key: FitFlag) => isFitted(key);
  return {
    flags: {
      defoc_z_flag: flag("defoc_z_flag"),
      focscale_flag: flag("focscale_flag"),
      optax_flag: flag("optax_flag"),
      amplitude_flag: flag("amplitude_flag"),
      background_flag: flag("background_flag"),
      phase_flag: flag("phase_flag"),
      illum_flag: flag("illum_flag"),
      objsize_flag: flag("objsize_flag"),
      estimate_snr: form.estimateSnr,
      saturation_limit: saturation,
      nb_modes: typedModes,
      verbose: true,
      tolerance: tolerance ?? NaN,
    },
    errors,
    notes,
    modesPlaceholder: zonal
      ? "all"
      : isFitted("phase_flag")
        ? String(startModes ?? defaultModes(basisSize))
        : "none",
    modesDisabled,
    modeCount,
  };
};

export const formatTolerance = pythonNumber;
