/** Favorites of Configure: which one is in use, and what applying one does to the defocus */
import { generateDefaultConfig, type FavoriteConfig, type OpticalConfig } from "../types/session";
import { showField, type Units } from "./setupFields";

export const DEFAULT_SETUP = "default";
export const CUSTOM_SETUP = "custom";

/** Missing values repeat the last one; the others are dropped */
export const fitDefocus = (defocus: number[], count: number): number[] =>
  Array.from({ length: count }, (_, i) => defocus[i] ?? defocus[defocus.length - 1] ?? 0);

const setupOf = (
  id: string,
  favorites: FavoriteConfig[],
  imageCount: number
): OpticalConfig | null => {
  if (id === DEFAULT_SETUP) return generateDefaultConfig(imageCount);
  const favorite = favorites.find((f) => f.id === id);
  return favorite
    ? { ...favorite.config, defoc_z: fitDefocus(favorite.config.defoc_z, imageCount) }
    : null;
};

interface AppliedSetup {
  config: OpticalConfig;
  /** Defocus of the favorite, when it was made for another number of images */
  adaptedFrom: number[] | null;
}

export const applySetup = (
  id: string,
  favorites: FavoriteConfig[],
  imageCount: number
): AppliedSetup | null => {
  const config = setupOf(id, favorites, imageCount);
  if (!config) return null;
  const saved = favorites.find((f) => f.id === id)?.config.defoc_z ?? config.defoc_z;
  return { config, adaptedFrom: saved.length === imageCount ? null : saved };
};

/** What was adapted to the number of images */
export const adaptedText = (saved: number[], imageCount: number, units: Units): string => {
  const made = `Made for ${saved.length} images`;
  if (saved.length > imageCount)
    return `${made}: the last ${saved.length - imageCount} defocus not used`;
  const added =
    saved.length + 1 === imageCount
      ? `image ${imageCount} repeats`
      : `images ${saved.length + 1} to ${imageCount} repeat`;
  return `${made}: ${added} the last defocus, ${showField("defoc_z.0", saved[saved.length - 1] ?? 0, units)}`;
};

const canonical = (config: OpticalConfig): string =>
  JSON.stringify(
    Object.entries(config)
      .map(([key, value]) => [key, value ?? null])
      .sort(([a], [b]) => (String(a) < String(b) ? -1 : 1))
  );

/**
 * The favorite whose values are those of the setup, CUSTOM_SETUP if none. `chosen`, the last one
 * applied or saved, wins over another one with the same values.
 */
export const matchSetup = (
  config: OpticalConfig,
  favorites: FavoriteConfig[],
  imageCount: number,
  chosen: string | null
): string => {
  const current = canonical(config);
  const ids = [chosen, DEFAULT_SETUP, ...favorites.map((f) => f.id)];
  return (
    ids.find((id) => {
      const setup = id && setupOf(id, favorites, imageCount);
      return setup && canonical(setup) === current;
    }) ?? CUSTOM_SETUP
  );
};
