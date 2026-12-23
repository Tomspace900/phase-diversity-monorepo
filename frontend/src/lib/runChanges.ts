/** What a run changed from the run it started from (Tree view) */
import type { AnalysisRun } from "../types/session";
import { compact } from "./format";
import { FIT_FLAGS, formatTolerance } from "./newRun";
import { setupChanges } from "./runStart";
import type { RunNode } from "./runUtils";

/** Modes really fitted: 0 when the phase is kept fixed, null for the zonal basis */
export const fittedModes = (run: AnalysisRun): number | null => {
  if (!run.flags.phase_flag) return 0;
  return run.response.config_info.basis_type === "zonal" ? null : run.response.results.phase.length;
};

export const modesText = (run: AnalysisRun): string => {
  const count = fittedModes(run);
  return count === null ? "every pupil point" : count === 0 ? "phase not fitted" : `${count} modes`;
};

const saturationText = (run: AnalysisRun): string =>
  run.flags.saturation_limit == null
    ? "no saturation limit"
    : `saturation ${compact(run.flags.saturation_limit, 6)} ADU`;

const DEFAULT_TOLERANCE = 1e-5;

const capitalised = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

const wholeRun = (run: AnalysisRun): string => {
  const parts = FIT_FLAGS.filter((f) => run.flags[f.key]).map((f) => f.short);
  if (run.flags.estimate_snr) parts.push("estimated SNR");
  if (run.flags.saturation_limit != null) parts.push(saturationText(run));
  if (run.flags.tolerance !== DEFAULT_TOLERANCE)
    parts.push(`tolerance ${formatTolerance(run.flags.tolerance)}`);
  return capitalised(parts.join(", ") || "nothing fitted");
};

export const describeRun = ({ run, parent }: Pick<RunNode, "run" | "parent">): string => {
  if (!parent) return wholeRun(run);
  const before = parent.run;
  const parts: string[] = [];

  for (const { key, label } of FIT_FLAGS)
    if (run.flags[key] !== before.flags[key]) parts.push(`${run.flags[key] ? "+" : "−"} ${label}`);
  if (run.flags.estimate_snr !== before.flags.estimate_snr)
    parts.push(`${run.flags.estimate_snr ? "+" : "−"} Estimate SNR`);

  const [modes, modesBefore] = [fittedModes(run), fittedModes(before)];
  if (modes !== modesBefore && !!modes && !!modesBefore)
    parts.push(`${modesBefore} → ${modes} modes`);
  if (run.flags.tolerance !== before.flags.tolerance)
    parts.push(
      `tolerance ${formatTolerance(before.flags.tolerance)} → ${formatTolerance(run.flags.tolerance)}`
    );
  if ((run.flags.saturation_limit ?? null) !== (before.flags.saturation_limit ?? null))
    parts.push(saturationText(run));
  const setup = setupChanges(before, run);
  if (setup.length > 0) parts.push(`setup: ${setup.join(", ")}`);

  return capitalised(parts.join(", ") || "same settings");
};
