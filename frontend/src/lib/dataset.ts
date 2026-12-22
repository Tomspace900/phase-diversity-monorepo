/** Images of a session: adding and removing files, statistics, defocus of the kept images */
import {
  generateDefaultConfig,
  type DatasetStats,
  type ImageInfo,
  type ImageSource,
  type OpticalConfig,
  type ParsedImages,
} from "../types/session";
import { fitDefocus } from "./favorites";
import { plural } from "./format";

export const MIN_IMAGES = 2;
const MAX_IMAGES = 10;

/** What a file contains */
export interface LoadedFile {
  name: string;
  images: number[][][];
  info: ImageInfo[];
}

/** Definitions of the backend (parse_images): whole cube, population standard deviation */
export const datasetStats = (images: number[][][], info: ImageInfo[]): DatasetStats => {
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  let count = 0;
  for (const image of images)
    for (const row of image)
      for (const v of row) {
        if (v < min) min = v;
        if (v > max) max = v;
        sum += v;
        count++;
      }
  const mean = sum / count;
  let squares = 0;
  for (const image of images)
    for (const row of image) for (const v of row) squares += (v - mean) ** 2;

  return {
    shape: [images.length, images[0].length, images[0][0].length],
    min,
    max,
    mean,
    std: Math.sqrt(squares / count),
    original_dtype: [...new Set(info.map((i) => i.dtype))].join(", "),
  };
};

const toDataset = (images: number[][][], info: ImageInfo[]): ParsedImages | null =>
  images.length === 0 ? null : { images, image_info: info, stats: datasetStats(images, info) };

export interface DatasetChange {
  images: ParsedImages | null;
  /** Position, in the previous set, of each image kept */
  kept: number[];
  /** Files or images left out, in plain words */
  problems: string[];
}

const sizeText = (image: number[][]): string => `${image.length} × ${image[0].length} px`;

export const addFiles = (current: ParsedImages | null, files: LoadedFile[]): DatasetChange => {
  const images = [...(current?.images ?? [])];
  const info = [...(current?.image_info ?? [])];
  const kept = images.map((_, i) => i);
  const problems: string[] = [];

  for (const file of files) {
    if (images.length > 0 && sizeText(file.images[0]) !== sizeText(images[0])) {
      problems.push(
        `${file.name}: ${sizeText(file.images[0])}, the other images are ${sizeText(images[0])}. Not added.`
      );
      continue;
    }
    const room = MAX_IMAGES - images.length;
    if (file.images.length > room)
      problems.push(
        `${file.name}: ${plural(file.images.length - room, "image")} not added, ${MAX_IMAGES} is the maximum.`
      );
    images.push(...file.images.slice(0, room));
    info.push(...file.info.slice(0, room));
  }
  return { images: toDataset(images, info), kept, problems };
};

export const removeFile = (current: ParsedImages, fileId: string): DatasetChange => {
  const kept = current.image_info.flatMap((info, i) => (info.file_id === fileId ? [] : [i]));
  return {
    images: toDataset(
      kept.map((i) => current.images[i]),
      kept.map((i) => current.image_info[i])
    ),
    kept,
    problems: [],
  };
};

/** The kept images keep their defocus, the added ones repeat the last one */
export const configForImages = (
  config: OpticalConfig | null,
  { images, kept }: DatasetChange
): OpticalConfig | null => {
  if (!config) return null;
  const count = images?.images.length ?? 0;
  const defoc_z =
    kept.length === 0 && count > 0
      ? generateDefaultConfig(count).defoc_z
      : fitDefocus(
          kept.map((i) => config.defoc_z[i]),
          count
        );
  return { ...config, defoc_z };
};

interface FileSummary {
  id: string;
  name: string;
  imageCount: number;
}

export const filesOf = ({ image_info }: ParsedImages): FileSummary[] => {
  const files = new Map<string, FileSummary>();
  for (const { file_id, source_file } of image_info) {
    const file = files.get(file_id);
    if (file) file.imageCount++;
    else files.set(file_id, { id: file_id, name: source_file, imageCount: 1 });
  }
  return [...files.values()];
};

export const imageSources = ({ image_info }: ParsedImages): ImageSource[] =>
  image_info.map(({ file_id, source_file, source_hdu_index }) => ({
    file_id,
    source_file,
    source_hdu_index,
  }));

/** Images read from one HDU: a single image, or a cube */
interface Source {
  file: string;
  hdu: number;
  imageCount: number;
}

const sourcesOf = ({ image_info }: ParsedImages): Source[] => {
  const sources = new Map<string, Source>();
  for (const { file_id, source_file, source_hdu_index: hdu } of image_info) {
    const key = `${file_id} ${hdu}`;
    const source = sources.get(key);
    if (source) source.imageCount++;
    else sources.set(key, { file: source_file, hdu, imageCount: 1 });
  }
  return [...sources.values()];
};

/** The same images in Python, one expression per HDU */
export const loadingCode = (dataset: ParsedImages): string[] =>
  sourcesOf(dataset).map(({ file, hdu, imageCount }) => {
    const name = JSON.stringify(file);
    const array = file.toLowerCase().endsWith(".npy")
      ? `np.load(${name})`
      : `fits.getdata(${name}, ${hdu})`;
    return imageCount > 1 ? `*${array}[:${imageCount}]` : array;
  });

export const loadingLog = (dataset: ParsedImages): string[] => {
  const [, rows, columns] = dataset.stats.shape; // as numpy writes them
  return sourcesOf(dataset).map(
    ({ file, hdu, imageCount }) =>
      `${file} [HDU ${hdu}]: ${plural(imageCount, "image")} (${rows}, ${columns})`
  );
};
