/** Reads image files one by one with the backend, so that a bad file does not hide the good ones */
import { ApiError, parseImages, type ParseImagesResponse } from "../api";
import type { LoadedFile } from "./dataset";
import { newId } from "./newId";

const EXTENSIONS = [".fits", ".fit", ".npy"];
export const ACCEPTED_FILES = EXTENSIONS.join(",");

const request = (files: File[]): Promise<ParseImagesResponse> => {
  const formData = new FormData();
  files.forEach((file) => formData.append("files", file));
  return parseImages(formData);
};

/** Number of images found, in the 400 of the backend for less than 2 images */
const foundImages = (error: unknown): number | null => {
  const found = error instanceof ApiError && /only (\d+) found/.exec(error.detail);
  return found ? Number(found[1]) : null;
};

/** The backend asks for 2 images at least: a file with a single one is sent twice */
const parseFile = async (file: File): Promise<ParseImagesResponse> => {
  try {
    return await request([file]);
  } catch (error) {
    if (foundImages(error) !== 1) throw error;
    const { images, image_info, ...rest } = await request([file, file]);
    return { ...rest, images: images.slice(0, 1), image_info: image_info.slice(0, 1) };
  }
};

/** A single image is sent twice: a problem in it is listed twice */
const withoutRepeat = (detail: string): string => detail.replace(/\(([^;]+); \1\)/, "($1)");

const problemOf = (file: File, error: unknown): string => {
  if (foundImages(error) === 0) return `${file.name}: no image could be read in this file.`;
  if (error instanceof ApiError) {
    if (/Cannot stack/.test(error.detail))
      return `${file.name}: its images do not all have the same size.`;
    if (error.status < 500 && error.detail) {
      const detail = withoutRepeat(error.detail);
      return detail.includes(file.name) ? detail : `${file.name}: ${detail}`;
    }
    if (error.status === 500 && error.detail)
      return `${file.name} could not be read: ${error.detail}`;
  }
  return "No answer from the server. Check that phase-diversity-app is still running.";
};

interface ReadFiles {
  files: LoadedFile[];
  problems: string[];
}

export const readImageFiles = async (chosen: File[]): Promise<ReadFiles> => {
  const files: LoadedFile[] = [];
  const problems: string[] = [];
  for (const file of chosen) {
    if (!EXTENSIONS.some((extension) => file.name.toLowerCase().endsWith(extension))) {
      problems.push(`${file.name}: not a FITS (.fits, .fit) or NumPy (.npy) file.`);
      continue;
    }
    try {
      const { images, image_info, stats, warning } = await parseFile(file);
      const file_id = newId();
      files.push({
        name: file.name,
        images,
        info: image_info.map((info) => ({ ...info, file_id, dtype: stats.original_dtype })),
      });
      if (warning) problems.push(`${file.name}: ${warning}`);
    } catch (error) {
      problems.push(problemOf(file, error));
    }
  }
  return { files, problems: [...new Set(problems)] };
};
