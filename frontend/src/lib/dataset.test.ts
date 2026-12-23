import { describe, expect, it } from "vitest";
import { generateDefaultConfig, type ParsedImages } from "../types/session";
import {
  addFiles,
  configForImages,
  datasetStats,
  filesOf,
  loadingCode,
  loadingLog,
  removeFile,
  sourceText,
  type LoadedFile,
} from "./dataset";

const image = (value: number, rows = 2, columns = 3): number[][] =>
  Array.from({ length: rows }, () => Array<number>(columns).fill(value));

const makeFile = (
  name: string,
  images: number[][][],
  hdus: (number | null)[] = images.map((_, i) => i),
  dtype = "float64",
  inCube = new Set(hdus).size < hdus.length
): LoadedFile => ({
  name,
  images,
  info: hdus.map((hdu) => ({
    source_file: name,
    source_hdu_index: hdu,
    in_cube: inCube,
    file_id: `id-${name}`,
    dtype,
    header: {},
  })),
});

const load = (...files: LoadedFile[]): ParsedImages => {
  const { images } = addFiles(null, files);
  if (!images) throw new Error("no images");
  return images;
};

describe("datasetStats", () => {
  it("has the values of numpy for the whole cube", () => {
    // a = np.array([[[1.5, 2], [3, 4.25]], [[-1, 0], [7, 1e3]]]); a.mean(), a.std()
    const images = [
      [
        [1.5, 2],
        [3, 4.25],
      ],
      [
        [-1, 0],
        [7, 1000],
      ],
    ];
    const stats = datasetStats(images, makeFile("a", images).info);
    expect(stats).toMatchObject({
      shape: [2, 2, 2],
      min: -1,
      max: 1000,
      original_dtype: "float64",
    });
    expect(stats.mean).toBeCloseTo(127.09375, 10);
    expect(stats.std).toBeCloseTo(329.9357403699052, 9);
  });

  it("gives every type of value", () => {
    const { stats } = load(
      makeFile("a", [image(1)], [0], "uint16"),
      makeFile("b", [image(2)], [0], "float32"),
      makeFile("c", [image(2)], [0], "uint16")
    );
    expect(stats.original_dtype).toBe("uint16, float32");
  });
});

describe("addFiles", () => {
  it("adds after the current images", () => {
    const { images, kept, problems } = addFiles(load(makeFile("a", [image(1)])), [
      makeFile("b", [image(2), image(3)]),
    ]);
    expect(images?.images.map((i) => i[0][0])).toEqual([1, 2, 3]);
    expect(images?.stats.shape).toEqual([3, 2, 3]);
    expect([kept, problems]).toEqual([[0], []]);
  });

  it("leaves out another size, and says why", () => {
    const { images, problems } = addFiles(load(makeFile("a", [image(1)])), [
      makeFile("b.fits", [image(2, 4, 4)]),
      makeFile("c.fits", [image(3)]),
    ]);
    expect(images?.images).toHaveLength(2);
    expect(problems).toEqual(["b.fits: 4 × 4 px, the other images are 2 × 3 px. Not added."]);
  });

  it("has no maximum number of images", () => {
    const nine = load(
      makeFile(
        "a",
        Array.from({ length: 9 }, () => image(1))
      )
    );
    const { images, problems } = addFiles(nine, [makeFile("b", [image(2), image(3), image(4)])]);
    expect(images?.images).toHaveLength(12);
    expect(problems).toEqual([]);
  });
});

describe("removeFile and the defocus", () => {
  const config = { ...generateDefaultConfig(3), defoc_z: [1, 2, 3] };
  const three = load(...["a", "b", "c"].map((name, i) => makeFile(name, [image(i)])));

  it("removes a file in the middle with its own defocus", () => {
    const change = removeFile(three, "id-b");
    expect(change.images?.images.map((i) => i[0][0])).toEqual([0, 2]);
    expect(change.images?.stats.max).toBe(2);
    expect(configForImages(config, change)?.defoc_z).toEqual([1, 3]);
  });

  it("gives the last defocus to the added images", () => {
    const change = addFiles(three, [makeFile("d", [image(4), image(5)])]);
    expect(configForImages(config, change)?.defoc_z).toEqual([1, 2, 3, 3, 3]);
  });

  it("starts again from the default defocus after an empty set", () => {
    const empty = removeFile(load(makeFile("a", [image(1), image(2)])), "id-a");
    expect(empty.images).toBeNull();
    const emptied = configForImages(config, empty);
    expect(emptied?.defoc_z).toEqual([]);
    const change = addFiles(null, [makeFile("d", [image(4), image(5)])]);
    expect(configForImages(emptied, change)?.defoc_z).toEqual([-0.01, 0.01]);
  });

  it("creates no setup", () => {
    expect(configForImages(null, removeFile(three, "id-b"))).toBeNull();
  });
});

describe("files of the set", () => {
  const dataset = load(
    makeFile("multi.fits", [image(1), image(2)], [0, 1]),
    makeFile("cube.fits", [image(3), image(4)], [1, 1]),
    makeFile("one.npy", [image(5)], [null])
  );

  it("counts the images of each file, two files of the same name apart", () => {
    const twin = makeFile("multi.fits", [image(6)]);
    twin.info[0].file_id = "twin";
    const { images } = addFiles(dataset, [twin]);
    expect(images && filesOf(images).map((f) => [f.name, f.imageCount])).toEqual([
      ["multi.fits", 2],
      ["cube.fits", 2],
      ["one.npy", 1],
      ["multi.fits", 1],
    ]);
  });

  it("writes the same loading in Python", () => {
    expect(loadingCode(dataset)).toEqual([
      'fits.getdata("multi.fits", 0)',
      'fits.getdata("multi.fits", 1)',
      '*fits.getdata("cube.fits", 1)',
      'np.load("one.npy")',
    ]);
    expect(loadingLog(dataset).slice(2)).toEqual([
      "cube.fits [HDU 1]: 2 images (2, 3)",
      "one.npy: 1 image (2, 3)",
    ]);
  });

  it("unpacks a cube of a single image", () => {
    const cube = load(makeFile("cube.fits", [image(1)], [0], "float64", true));
    expect(loadingCode(cube)).toEqual(['*fits.getdata("cube.fits", 0)']);
  });

  it("names the source of an image, without HDU for .npy", () => {
    expect([1, 4].map((i) => sourceText(dataset.image_info[i]))).toEqual([
      "multi.fits, HDU 1",
      "one.npy",
    ]);
  });
});
