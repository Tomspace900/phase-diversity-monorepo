import type { OpticalConfig } from "../types/session";

/**
 * Parameters that affect the pupil geometry and illumination.
 * Changes to these parameters require regenerating the pupil preview.
 *
 * Based on diversity.py:686-746 (pupilModel) and compute_pupil_diam.
 */
const pupilAffectingParams = [
  // Pupil geometry
  "pupilType",
  "flattening",
  "obscuration",
  "angle",
  "nedges",

  // Spider configuration
  "spiderAngle",
  "spiderArms",
  "spiderOffset",

  // Rendering
  "edgeblur_percent",

  // Sampling: the crop gives the computation size when N is empty
  "xc",
  "yc",
  "N",
  "wvl",
  "fratio",
  "pixelSize",

  // Illumination
  "illum",
] as const;

const valuesOf = (config: OpticalConfig, keys: readonly (keyof OpticalConfig)[]): string =>
  JSON.stringify(keys.map((key) => config[key] ?? null));

/** Everything the preview depends on: its images on the pupil, its warnings on the modal basis */
export const previewKey = (config: OpticalConfig): string =>
  valuesOf(config, [...pupilAffectingParams, "basis", "Jmax"]);

export const hasPupilChanged = (a: OpticalConfig, b: OpticalConfig): boolean =>
  valuesOf(a, pupilAffectingParams) !== valuesOf(b, pupilAffectingParams);
