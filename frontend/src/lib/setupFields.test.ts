import { describe, expect, it } from "vitest";
import { generateDefaultConfig, type OpticalConfig } from "../types/session";
import {
  changeSetup,
  checkDefocus,
  checkSampling,
  checkSetup,
  editField,
  parseField,
  withArmCount,
  withIllumCount,
  withPupilType,
  type FieldId,
} from "./setupFields";

const SIZE: [number, number] = [128, 192];
const config = generateDefaultConfig(3);
const parse = (id: FieldId, text: string, setup: OpticalConfig = config) =>
  parseField(id, text, setup, SIZE);

describe("parseField", () => {
  it("reads plain and scientific notations", () => {
    expect(parse("wvl", "800e-9").value).toBe(8e-7);
    expect(parse("pixelSize", " 0.0000074 ").value).toBe(7.4e-6);
  });

  it("refuses what the server refuses", () => {
    const refused: [FieldId, string][] = [
      ["wvl", "1e-"],
      ["wvl", ""],
      ["wvl", "0"],
      ["wvl", "0.01"],
      ["pixelSize", "1e-3"],
      ["fratio", "-1"],
      ["obscuration", "1"],
      ["obscuration", "-0.1"],
      ["flattening", "0"],
      ["edgeblur_percent", "-1"],
      ["object_fwhm_pix", "-1"],
      ["N", "6"],
      ["N", "64.5"],
      ["xc", "128"],
      ["xc", "3"],
      ["yc", "190"],
      ["Jmax", "3"],
      ["nedges", "0"],
      ["illum.1", "Infinity"],
    ];
    for (const [id, text] of refused) {
      const parsed = parse(id, text);
      expect(parsed.refused, `${id} ${text}`).toBeTruthy();
      expect(parsed.value).toBeUndefined();
    }
  });

  it("only warns about what the core accepts", () => {
    const accepted: [FieldId, string][] = [
      ["defoc_z.0", "0.2"],
      ["N", "101"],
      ["nedges", "2"],
    ];
    for (const [id, text] of accepted)
      expect(parse(id, text), id).toMatchObject({ value: Number(text), error: expect.any(String) });
    for (const [id, text] of [
      ["wvl", "5e-8"],
      ["pixelSize", "5e-7"],
      ["fratio", "0.8"],
      ["N", "100"],
      ["flattening", "2.5"],
      ["edgeblur_percent", "0.5"],
      ["edgeblur_percent", "25"],
      ["Jmax", "300"],
      ["object_fwhm_pix", "11"],
      ["nedges", "13"],
    ] as [FieldId, string][])
      expect(parse(id, text), id).toMatchObject({ value: Number(text), note: expect.any(String) });
  });

  it("leaves the crop to the core when it is empty", () => {
    for (const id of ["xc", "yc", "N"] as const) expect(parse(id, "").value).toBeNull();
  });

  it("follows the axes: x is the first one of the array", () => {
    expect(parse("xc", "150").refused).toBe("4 to 124");
    expect(parse("yc", "150").value).toBe(150);
  });

  it("says when Jmax is not used", () => {
    expect(parse("Jmax", "55", { ...config, basis: "zonal" }).note).toContain("zonal");
  });
});

describe("editField", () => {
  const start = { config, texts: {} };

  it("keeps an invalid text out of the setup, and shows it", () => {
    const edited = editField(start, "wvl", "8e", SIZE);
    expect(edited.config).toBe(config);
    const check = checkSetup(edited.config, edited.texts, SIZE);
    expect(check.field("wvl")).toEqual({ text: "8e", refused: "not a number" });
    expect(check.refusedCount).toBe(1);
  });

  it("writes a valid value and leaves the text as typed", () => {
    const edited = editField(start, "defoc_z.1", "0.0010", SIZE);
    expect(edited.config.defoc_z).toEqual([-0.01, 0.001, 0.01]);
    expect(config.defoc_z[1]).toBe(0);
    expect(checkSetup(edited.config, edited.texts, SIZE).field("defoc_z.1").text).toBe("0.0010");
  });

  it("does not change the setup when only the text differs", () => {
    expect(editField(start, "wvl", "800e-9", SIZE).config).toBe(config);
    expect(editField(start, "N", "", SIZE).config).toBe(config);
  });
});

describe("checkSetup", () => {
  it("writes the values in the units of the setup", () => {
    const { field, refusedCount } = checkSetup(config, {}, SIZE);
    expect(refusedCount).toBe(0);
    expect(
      (["defoc_z.0", "wvl", "pixelSize", "fratio", "xc", "Jmax"] as const).map(
        (id) => field(id).text
      )
    ).toEqual(["-0.01", "8e-7", "7.4e-6", "30", "", "55"]);
  });

  it("finds a crop left outside smaller images", () => {
    expect(checkSetup({ ...config, xc: 200 }, {}, SIZE).refusedCount).toBe(1);
  });

  it("ignores the fields that are not shown", () => {
    const texts = { obscuration: "2", "spiderArms.0": "x", nedges: "x" };
    const setup = withArmCount(config, 1);
    expect(checkSetup(setup, texts, SIZE).refusedCount).toBe(2);
    expect(checkSetup({ ...setup, pupilType: 2 }, texts, SIZE).refusedCount).toBe(0);
  });
});

describe("changes without typing", () => {
  it("drops the texts of the removed or changed values only", () => {
    const texts = { "spiderArms.0": "1e-", "spiderArms.1": "x", wvl: "bad" };
    const next = changeSetup({ config: withArmCount(config, 2), texts }, (c) => withArmCount(c, 1));
    expect(next.texts).toEqual({ "spiderArms.0": "1e-", wvl: "bad" });
    expect(next.config.spiderArms).toEqual([0.035]);
  });

  it("gives 6 edges to a new polygon, none to the other shapes", () => {
    const polygon = withPupilType(config, 1);
    expect(polygon.nedges).toBe(6);
    expect(withPupilType(polygon, 0)).toEqual(config);
  });

  it("keeps widths and offsets, and illumination terms, side by side", () => {
    const arms = withArmCount(config, 3);
    expect([arms.spiderArms, arms.spiderOffset]).toEqual([
      [0.035, 0.035, 0.035],
      [0, 0, 0],
    ]);
    expect(withIllumCount(config, 5).illum).toEqual([1, 0, 0, 0, 0]);
    expect(withIllumCount(config, 1).illum).toEqual([1]);
  });
});

describe("checkDefocus and checkSampling", () => {
  it("shows a duplicate as an error", () => {
    expect(checkDefocus([0, 0.01, 0.01]).error).toBeTruthy();
  });

  it("notes images all on one side, or none in focus", () => {
    expect(checkDefocus([0.01, 0.02]).note).toContain("same side");
    expect(checkDefocus([-0.02, 0.01]).note).toContain("0.01 m");
    expect(checkDefocus([-0.01, 0, 0.01])).toEqual({});
  });

  it("follows the Shannon criterion", () => {
    expect([1.99, 2, 2.49, 2.5].map((f) => checkSampling(f).tone)).toEqual([
      "error",
      "neutral",
      "neutral",
      "success",
    ]);
  });
});
