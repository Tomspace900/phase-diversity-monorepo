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
  vi.mocked(parseImages).mockClear();
  vi.mocked(parseImages).mockImplementation(async (formData) => {
    const { name } = formData.get("files") as File;
    const sources = Array<string>(contents[name]).fill(name);
    if (sources.length === 0) throw refuse(`${name}: no image found (…).`);
    return {
      images: sources.map(() => [[1]]),
      image_info: sources.map((source_file) => ({
        source_file,
        source_hdu_index: 0,
        in_cube: false,
        header: {},
      })),
      stats: { shape: [1, 1, 1], min: 1, max: 1, mean: 1, std: 0, original_dtype: "uint16" },
    };
  });
});

const read = (...names: string[]) => readImageFiles(names.map((name) => new File([], name)));

it("reads each file once, even with a single image", async () => {
  const { files, problems } = await read("one.fits", "three.fits");
  expect(files.map((f) => [f.name, f.images.length, f.info.length])).toEqual([
    ["one.fits", 1, 1],
    ["three.fits", 3, 3],
  ]);
  expect(files[0].info[0].dtype).toBe("uint16");
  expect(files[0].info[0].file_id).not.toBe(files[1].info[0].file_id);
  expect(problems).toEqual([]);
  expect(parseImages).toHaveBeenCalledTimes(2);
});

it("names the bad files and keeps the good ones", async () => {
  const { files, problems } = await read("bad.fits", "notes.txt", "one.fits");
  expect(files.map((f) => f.name)).toEqual(["one.fits"]);
  expect(problems).toEqual([
    "bad.fits: no image found (…).",
    "notes.txt: not a FITS (.fits, .fit) or NumPy (.npy) file.",
  ]);
});

it("says once that the app does not answer", async () => {
  vi.mocked(parseImages).mockRejectedValue(new TypeError("Failed to fetch"));
  const { problems } = await read("one.fits", "three.fits");
  expect(problems).toHaveLength(1);
  expect(problems[0]).toContain("phase-diversity-app does not answer");
});
