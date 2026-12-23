import { describe, expect, it } from "vitest";
import { generateDefaultConfig, type OpticalConfig } from "../types/session";
import {
  changeSetup,
  changeUnits,
  checkDefocus,
  checkSampling,
  checkSetup,
  defocusText,
  editField,
  fieldProps,
  fillDefocus,
  lengthText,
  parseField,
  withArmCount,
  withIllumCount,
  withPupilType,
  type FieldId,
  type SetupEdit,
} from "./setupFields";

const SIZE: [number, number] = [128, 192];
const config = generateDefaultConfig(3);
const parse = (id: FieldId, text: string, setup: OpticalConfig = config) =>
  parseField(id, text, setup, SIZE, "metres");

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
    const edited = editField(start, "wvl", "8e", SIZE, "metres");
    expect(edited.config).toBe(config);
    const check = checkSetup(edited.config, edited.texts, SIZE, "metres");
    expect(check.field("wvl")).toEqual({ text: "8e", refused: "not a number" });
    expect(check.refusedCount).toBe(1);
  });

  it("writes a valid value and leaves the text as typed", () => {
    const edited = editField(start, "defoc_z.1", "0.0010", SIZE, "metres");
    expect(edited.config.defoc_z).toEqual([-0.01, 0.001, 0.01]);
    expect(config.defoc_z[1]).toBe(0);
    expect(checkSetup(edited.config, edited.texts, SIZE, "metres").field("defoc_z.1").text).toBe(
      "0.0010"
    );
  });

  it("does not change the setup when only the text differs", () => {
    expect(editField(start, "wvl", "800e-9", SIZE, "metres").config).toBe(config);
    expect(editField(start, "N", "", SIZE, "metres").config).toBe(config);
  });
});

describe("checkSetup", () => {
  it("writes the lengths in metres on request", () => {
    const { field, refusedCount } = checkSetup(config, {}, SIZE, "metres");
    expect(refusedCount).toBe(0);
    expect(
      (["defoc_z.0", "wvl", "pixelSize", "fratio", "xc", "Jmax"] as const).map(
        (id) => field(id).text
      )
    ).toEqual(["-0.01", "8e-7", "7.4e-6", "30", "", "55"]);
  });

  it("finds a crop left outside smaller images", () => {
    expect(checkSetup({ ...config, xc: 200 }, {}, SIZE, "metres").refusedCount).toBe(1);
  });

  it("ignores the fields that are not shown", () => {
    const texts = { obscuration: "2", "spiderArms.0": "x", nedges: "x" };
    const setup = withArmCount(config, 1);
    expect(checkSetup(setup, texts, SIZE, "metres").refusedCount).toBe(2);
    expect(checkSetup({ ...setup, pupilType: 2 }, texts, SIZE, "metres").refusedCount).toBe(0);
  });
});

describe("changes without typing", () => {
  it("drops the texts of the removed or changed values only", () => {
    const texts = { "spiderArms.0": "1e-", "spiderArms.1": "x", wvl: "bad" };
    const next = changeSetup({ config: withArmCount(config, 2), texts }, (c) => withArmCount(c, 1));
    expect(next.texts).toEqual({ "spiderArms.0": "1e-", wvl: "bad" });
    expect(next.config.spiderArms).toEqual([0.035]);
  });

  it("fills every defocus and drops their texts, even refused with the same value", () => {
    const typed = { config, texts: { "defoc_z.1": "abc", wvl: "-1" } };
    const filled = fillDefocus(typed, [-0.02, config.defoc_z[1], 0.02]);
    expect(filled.config.defoc_z).toEqual([-0.02, config.defoc_z[1], 0.02]);
    expect(filled.texts).toEqual({ wvl: "-1" });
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
    expect(checkDefocus([0, 0.01, 0.01], "metres").error).toBeTruthy();
  });

  it("notes images all on one side, or none in focus", () => {
    expect(checkDefocus([0.01, 0.02], "metres").note).toContain("same side");
    expect(checkDefocus([-0.02, 0.01], "metres").note).toContain("0.01 m");
    expect(checkDefocus([-0.01, 0, 0.01], "metres")).toEqual({});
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

describe("units of the lengths", () => {
  const LENGTHS = ["wvl", "pixelSize", "defoc_z.0"] as const;
  const textsOf = ({ config: setup, texts }: SetupEdit, units: "adapted" | "metres") =>
    LENGTHS.map((id) => checkSetup(setup, texts, SIZE, units).field(id).text);

  it("writes each length in its own unit", () => {
    const start = { config, texts: {} };
    expect(textsOf(start, "adapted")).toEqual(["800", "7.4", "-10"]);
    expect(LENGTHS.map((id) => fieldProps(id, "adapted").unit)).toEqual(["nm", "µm", "mm"]);
    expect(LENGTHS.map((id) => fieldProps(id, "metres").unit)).toEqual(["m", "m", "m"]);
  });

  it("stores exactly the same value whatever the unit it is typed in", () => {
    const pairs: [FieldId, string, string][] = [
      ["wvl", "800", "800e-9"],
      ["wvl", "632.8", "632.8e-9"],
      ["wvl", "1.0830e3", "1.083e-6"],
      ["pixelSize", "7.4", "7.4e-6"],
      ["defoc_z.0", "-10", "-0.01"],
      ["defoc_z.0", "7.25", "0.00725"],
    ];
    for (const [id, adapted, metres] of pairs)
      expect(parseField(id, adapted, config, SIZE, "adapted").value).toBe(Number(metres));
  });

  it("shows a text that reads back as the same value, whatever its digits", () => {
    for (let k = 1; k < 400; k++) {
      const setup = {
        ...config,
        wvl: (k * Math.PI) / 3e9,
        pixelSize: (k * Math.E) / 1.1e6,
        defoc_z: [-k / 7e3, 0, 0],
      };
      for (const units of ["adapted", "metres"] as const)
        for (const id of LENGTHS) {
          const { text } = checkSetup(setup, {}, SIZE, units).field(id);
          const typed = editField({ config: setup, texts: {} }, id, text, SIZE, units);
          expect(typed.config, `${id} ${text}`).toBe(setup);
        }
    }
  });

  it("converts the text being typed and never touches the setup", () => {
    const typed = editField({ config, texts: {} }, "wvl", "632.80", SIZE, "adapted");
    const metres = changeUnits(typed, "adapted", "metres");
    expect(metres.config).toBe(typed.config);
    expect(textsOf(metres, "metres")[0]).toBe("6.328e-7");
    const back = changeUnits(metres, "metres", "adapted");
    expect(back.config).toBe(typed.config);
    expect(textsOf(back, "adapted")[0]).toBe("632.8");
  });

  it("keeps a refused value refused: 0.02 m never becomes 0.02 nm", () => {
    const typed = editField({ config, texts: {} }, "wvl", "0.02", SIZE, "metres");
    const adapted = changeUnits(typed, "metres", "adapted");
    const { text, refused } = checkSetup(adapted.config, adapted.texts, SIZE, "adapted").field(
      "wvl"
    );
    expect([text, refused]).toEqual(["20000000", "must be below 10000000 nm"]);
    expect(changeUnits(adapted, "adapted", "metres").texts.wvl).toBe("0.02");
  });

  it("leaves alone what is not a number, and the other fields", () => {
    const texts = {
      wvl: "8e-",
      pixelSize: "",
      "defoc_z.0": "-",
      "defoc_z.1": "-12e",
      fratio: "3",
      "spiderArms.0": "1",
    };
    expect(changeUnits({ config, texts }, "metres", "adapted").texts).toEqual(texts);
    expect(changeUnits({ config, texts }, "adapted", "metres").texts).toEqual(texts);
  });

  it("writes bounds and notes in the unit of the field", () => {
    expect(parseField("defoc_z.0", "200", config, SIZE, "adapted").error).toBe("above 100 mm");
    expect(parseField("pixelSize", "0.5", config, SIZE, "adapted").note).toContain("below 1 µm");
    expect(checkDefocus([-0.02, 0.01], "adapted").note).toContain("10 mm");
  });

  it("gives the spider arms as a fraction of the pupil diameter, in both cases", () => {
    for (const units of ["adapted", "metres"] as const)
      for (const id of ["spiderArms.0", "spiderOffset.0"] as const)
        expect(fieldProps(id, units).unit).toBe("/ D");
  });

  it("writes lengths to read in Search", () => {
    expect(lengthText("wvl", 8e-7, "adapted", 5)).toBe("800 nm");
    expect(lengthText("wvl", 8e-7, "metres", 5)).toBe("8e−7 m");
    expect(lengthText("pixelSize", 7.4e-6, "adapted", 4)).toBe("7.4 µm");
    const defocus = [-0.01, 0, 0.01, 0.00725, 0.0123456];
    expect(defocus.map((z) => defocusText(z, "adapted"))).toEqual([
      "−10",
      "0",
      "+10",
      "+7.25",
      "+12.35",
    ]);
    expect(defocus.map((z) => defocusText(z, "metres"))).toEqual([
      "−0.01",
      "0",
      "+0.01",
      "+0.00725",
      "+0.01235",
    ]);
  });
});
