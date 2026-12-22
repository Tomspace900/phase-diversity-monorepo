/** The calls executed by the backend (compute.py), as an astronomer would type them */
import type { OpticalConfig, SearchFlags } from "../types/session";
import { pythonNumber } from "./format";
import { FIT_FLAGS } from "./newRun";

export interface SearchCall {
  /** Line before the call: a comment, or a statement really executed */
  before: { text: string; isComment: boolean };
  args: [name: string, value: string][];
}

export interface CallStart {
  /** null = initial setup */
  runNumber: number | null;
  /** Modes of that run */
  runModes?: number;
  /** Modes of the new run, null for the zonal basis */
  modeCount: number | null;
}

/** Flags that search_phase sets by default: written even when they are off */
const ON_BY_DEFAULT = ["phase_flag", "amplitude_flag"];

const beforeLine = (flags: SearchFlags, start: CallStart): SearchCall["before"] => {
  const comment = (text: string) => ({ text: `# ${text}`, isComment: true });
  const { runNumber, runModes = 0, modeCount } = start;

  if (runNumber !== null) {
    const from = `starts from the result of run ${runNumber}`;
    if (!flags.phase_flag) return comment(`${from}, its phase is kept`);
    if (modeCount === null) return comment(from);
    const added = modeCount - runModes;
    return comment(
      `${from}, ${modeCount} fitted modes${added > 0 ? `, ${added} added at zero` : ""}`
    );
  }
  if (!flags.phase_flag) return comment("starts from zero phase, not fitted");
  if (modeCount === null) return comment("starts from zero phase, every pupil point is fitted");
  // Without a number, nothing is set: the core starts from its own zeros
  return flags.nb_modes
    ? { text: `opt.phase = np.zeros(${flags.nb_modes})`, isComment: false }
    : comment(`starts from zero phase, ${modeCount} fitted modes (default)`);
};

export const searchCall = (flags: SearchFlags, start: CallStart): SearchCall => {
  const args: SearchCall["args"] = [];
  for (const { key } of FIT_FLAGS) {
    if (flags[key]) args.push([key, "True"]);
    else if (ON_BY_DEFAULT.includes(key)) args.push([key, "False"]);
  }
  if (flags.estimate_snr) args.push(["estimate_snr", "True"]);
  if (flags.saturation_limit !== null)
    args.push(["saturation_limit", String(flags.saturation_limit)]);
  // Always sent by the backend, whatever the flags
  args.push(["tolerance", pythonNumber(flags.tolerance)], ["verbose", "True"]);
  return { before: beforeLine(flags, start), args };
};

type SetupArgument = Exclude<keyof OpticalConfig, `initial_${string}`>;

/** Order of compute.build_opticsetup. Values in SI units, as they are sent. */
const SETUP_ARGUMENTS: SetupArgument[] = [
  "xc",
  "yc",
  "N",
  "defoc_z",
  "pupilType",
  "flattening",
  "obscuration",
  "angle",
  "nedges",
  "spiderAngle",
  "spiderArms",
  "spiderOffset",
  "illum",
  "wvl",
  "fratio",
  "pixelSize",
  "edgeblur_percent",
  "object_fwhm_pix",
  "object_shape",
  "basis",
  "Jmax",
];

const pythonValue = (value: OpticalConfig[SetupArgument]): string =>
  value === null || value === undefined
    ? "None"
    : Array.isArray(value)
      ? `[${value.map(pythonNumber).join(", ")}]`
      : typeof value === "string"
        ? `"${value}"`
        : pythonNumber(value);

export const setupCall = (config: OpticalConfig): SearchCall["args"] => [
  ["img_collection", "img"],
  ...SETUP_ARGUMENTS.map((name): [string, string] => [name, pythonValue(config[name])]),
];
