/** Widths of the Search panels, in px. The preferences are kept, and fitted to the window. */
export interface SearchSizes {
  left: number;
  modes: number;
  images: number;
  log: number;
}

export const DEFAULT_SIZES: SearchSizes = { left: 264, modes: 240, images: 528, log: 235 };

export const MIN_PAGE_WIDTH = 1120;

const MIN = { left: 240, modes: 200, images: 300, viewer: 350 };
const MAX = { left: 420, modes: 460 };

const clamp = (v: number, min: number, max: number): number =>
  Math.round(Math.max(min, Math.min(max, v)));

export interface FittedSizes extends SearchSizes {
  max: { left: number; modes: number; images: number };
}

/** The images give way first, then the modes: the viewer keeps its minimum */
export const fitSizes = (sizes: SearchSizes, width: number): FittedSizes => {
  const maxLeft = Math.min(MAX.left, width - MIN.modes - MIN.images - MIN.viewer);
  const left = clamp(sizes.left, MIN.left, maxLeft);
  const maxModes = Math.min(MAX.modes, width - left - MIN.images - MIN.viewer);
  const modes = clamp(sizes.modes, MIN.modes, maxModes);
  const maxImages = width - left - modes - MIN.viewer;
  const images = clamp(sizes.images, MIN.images, maxImages);
  return {
    left,
    modes,
    images,
    log: sizes.log,
    max: { left: maxLeft, modes: maxModes, images: maxImages },
  };
};

export const MIN_SIZES = MIN;

const STORAGE_KEY = "search_sizes";

export const loadSizes = (): SearchSizes => {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
    const sizes = { ...DEFAULT_SIZES };
    for (const key of Object.keys(sizes) as (keyof SearchSizes)[])
      if (Number.isFinite(stored?.[key])) sizes[key] = stored[key];
    return sizes;
  } catch {
    return DEFAULT_SIZES;
  }
};

export const saveSizes = (sizes: SearchSizes): void => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sizes));
  } catch {
    // Not remembered, that is all
  }
};
