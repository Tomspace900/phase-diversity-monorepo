/** Reads image files one by one with the backend, so that a bad file does not hide the good ones */
import { ApiError, parseImages } from "../api";
import type { LoadedFile } from "./dataset";
import { newId } from "./newId";

const EXTENSIONS = [".fits", ".fit", ".npy"];
export const ACCEPTED_FILES = EXTENSIONS.join(",");

const problemOf = (file: File, error: unknown): string => {
  if (error instanceof ApiError) {
    if (/Cannot stack/.test(error.detail))
      return `${file.name}: its images do not all have the same size.`;
    if (error.status < 500 && error.detail) {
      const { detail } = error;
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
      const formData = new FormData();
      formData.append("files", file);
      const { images, image_info, stats, warning } = await parseImages(formData);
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
  // Without a server, every file has the same problem
  return { files, problems: [...new Set(problems)] };
};
