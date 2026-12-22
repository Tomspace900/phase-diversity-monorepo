import type { OpticalConfig } from "../types/session";

const MARGIN = 1.1;

/**
 * Side of the square shown around the pupil, in px of the computation, so that no part of it is
 * cut: flattening above 1, corners of a polygon and blurred edge go beyond the diameter.
 */
export const pupilCropSide = (config: OpticalConfig, pdiam: number, size: number): number => {
  const { pupilType, nedges, flattening, edgeblur_percent } = config;
  if (pupilType === 1 && nedges < 3) return size;
  const corners = pupilType === 1 ? 1 / Math.cos(Math.PI / nedges) : 1;
  const extent = corners * Math.max(1, flattening) * (1 + edgeblur_percent / 100);
  return Math.min(size, pdiam * extent * MARGIN);
};
