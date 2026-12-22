import { beforeEach, expect, it, vi } from "vitest";
import { ApiError, parseImages } from "../api";
import { readImageFiles } from "./readImageFiles";

vi.mock("../api", async (original) => ({
  ...(await original<object>()),
  parseImages: vi.fn(),
}));

const refuse = (detail: string) => new ApiError("", 400, undefined, [], detail);

/** Backend with files of known contents; a file without any is unreadable */
const contents: Record<string, number> = { "one.fits": 1, "three.fits": 3, "bad.fits": 0 };

beforeEach(() => {
  vi.mocked(parseImages).mockImplementation(async (formData) => {
    const names = formData.getAll("files").map((file) => (file as File).name);
    const sources = names.flatMap((name) => Array<string>(contents[name]).fill(name));
    if (sources.length < 2)
      throw refuse(`At least 2 images are required, only ${sources.length} found (…).`);
    return {
      images: sources.map(() => [[1]]),
      image_info: sources.map((source_file) => ({ source_file, source_hdu_index: 0, header: {} })),
      stats: { shape: [1, 1, 1], min: 1, max: 1, mean: 1, std: 0, original_dtype: "uint16" },
      warning: null,
    };
  });
});

const read = (...names: string[]) => readImageFiles(names.map((name) => new File([], name)));

it("reads a file with a single image, once", async () => {
  const { files, problems } = await read("one.fits", "three.fits");
  expect(files.map((f) => [f.name, f.images.length, f.info.length])).toEqual([
    ["one.fits", 1, 1],
    ["three.fits", 3, 3],
  ]);
  expect(files[0].info[0].dtype).toBe("uint16");
  expect(files[0].info[0].file_id).not.toBe(files[1].info[0].file_id);
  expect(problems).toEqual([]);
});

it("names the bad files and keeps the good ones", async () => {
  const { files, problems } = await read("bad.fits", "notes.txt", "one.fits");
  expect(files.map((f) => f.name)).toEqual(["one.fits"]);
  expect(problems).toEqual([
    "bad.fits: no image could be read in this file.",
    "notes.txt: not a FITS (.fits, .fit) or NumPy (.npy) file.",
  ]);
});

it("says once that no server answers", async () => {
  vi.mocked(parseImages).mockRejectedValue(new TypeError("Failed to fetch"));
  const { problems } = await read("one.fits", "three.fits");
  expect(problems).toHaveLength(1);
  expect(problems[0]).toContain("No answer from the server");
});
