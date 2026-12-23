import { describe, expect, it } from "vitest";
import { DEFAULT_SEARCH_FLAGS, generateDefaultConfig, type ConfigInfo } from "../types/session";
import { makeRun } from "./__fixtures__/runs";
import { basisSizeOf, checkNewRun, DEFAULT_FORM, formOfRun, type NewRunForm } from "./newRun";

const config = generateDefaultConfig(2);
const pixels = { max: 5000, total: 1000, above: (limit: number) => (limit < 5000 ? 100 : 0) };
const context = { start: null, config, basisSize: 55, pixels };
const run = makeRun("a", { modes: 30 });
const start = { run, runNumber: 5 };

const withModes = (modes: string): NewRunForm => ({ ...DEFAULT_FORM, modes });

describe("fitted modes", () => {
  it("sends nothing when the field is empty, and shows what will be used", () => {
    const initial = checkNewRun(DEFAULT_FORM, context);
    expect(initial.flags.nb_modes).toBeNull();
    expect(initial.modesPlaceholder).toBe("10");
    const continued = checkNewRun(DEFAULT_FORM, { ...context, start });
    expect(continued.flags.nb_modes).toBeNull();
    expect(continued.modesPlaceholder).toBe("30");
    expect(checkNewRun(DEFAULT_FORM, { ...context, basisSize: 6 }).modesPlaceholder).toBe("6");
  });

  it("refuses fewer modes than the run it starts from", () => {
    const { errors } = checkNewRun(withModes("10"), { ...context, start });
    expect(errors.modes).toBe("min 30, as run 5");
    expect(checkNewRun(withModes("40"), { ...context, start }).flags.nb_modes).toBe(40);
  });

  it("checks the number", () => {
    const error = (text: string) => checkNewRun(withModes(text), context).errors.modes;
    expect(error("2")).toBe("min 3");
    expect(error("56")).toBe("max 55, size of the basis");
    expect(error("10.5")).toBe("not an integer");
    expect(error("abc")).toBe("not an integer");
    expect(error("55")).toBeUndefined();
  });

  it("has no number with the zonal basis or a fixed phase", () => {
    const zonal = checkNewRun(withModes("20"), {
      ...context,
      config: { ...config, basis: "zonal" as const },
    });
    expect([zonal.modesDisabled, zonal.flags.nb_modes, zonal.modeCount]).toEqual([
      true,
      null,
      null,
    ]);
    const fixed = checkNewRun({ ...withModes("20"), fitted: ["optax_flag"] }, context);
    expect([fixed.modesDisabled, fixed.flags.nb_modes]).toEqual([true, null]);
  });

  it("warns about a split pair of modes", () => {
    const previewInfo = { pair_splitting_modes: [10] } as ConfigInfo;
    expect(checkNewRun(DEFAULT_FORM, { ...context, previewInfo }).notes.modes).toContain("pair");
    expect(checkNewRun(withModes("11"), { ...context, previewInfo }).notes.modes).toBeUndefined();
  });
});

describe("tolerance, saturation, flags", () => {
  const check = (form: Partial<NewRunForm>) => checkNewRun({ ...DEFAULT_FORM, ...form }, context);

  it("parses the tolerance", () => {
    expect(check({ tolerance: "1e-7" }).flags.tolerance).toBe(1e-7);
    expect(check({ tolerance: "" }).errors.tolerance).toBe("not a number");
    expect(check({ tolerance: "0" }).errors.tolerance).toBe("must be above 0");
  });

  it("counts the pixels excluded by the saturation limit", () => {
    expect(check({}).flags.saturation_limit).toBeNull();
    expect(check({ saturation: "-1" }).errors.saturation).toBe("must be above 0");
    expect(check({ saturation: "4000" }).notes.saturation).toContain("100 pixels excluded");
    expect(check({ saturation: "4000" }).notes.saturation).toContain("raw ADU");
    expect(check({ saturation: "6000" }).notes.saturation).toContain("No pixel excluded");
  });

  it("warns when more than 6 flags are active", () => {
    const fitted: NewRunForm["fitted"] = [
      "phase_flag",
      "optax_flag",
      "amplitude_flag",
      "background_flag",
      "defoc_z_flag",
      "illum_flag",
    ];
    expect(check({ fitted }).notes.flags).toBeUndefined();
    expect(check({ fitted, estimateSnr: true }).notes.flags).toBeDefined();
  });
});

describe("formOfRun", () => {
  it("gives the default form back from the default flags", () => {
    expect(formOfRun({ flags: DEFAULT_SEARCH_FLAGS })).toEqual(DEFAULT_FORM);
  });

  it("gives the settings of the run, except its number of modes", () => {
    const flags = {
      ...DEFAULT_SEARCH_FLAGS,
      amplitude_flag: false,
      illum_flag: true,
      estimate_snr: true,
      saturation_limit: 60000,
      tolerance: 1e-7,
      nb_modes: 30,
    };
    const form = formOfRun({ flags });
    expect(form).toEqual({
      fitted: ["phase_flag", "optax_flag", "illum_flag"],
      estimateSnr: true,
      tolerance: "1e-7",
      saturation: "60000",
      modes: "",
    });
    const { flags: sent } = checkNewRun(form, context);
    expect(sent).toEqual({ ...flags, nb_modes: null, verbose: true });
  });
});

describe("basisSizeOf", () => {
  it("depends on the basis", () => {
    const info = { basis_type: "zonal", basis_size: 1236 } as ConfigInfo;
    expect(basisSizeOf(config)).toBe(55);
    expect(basisSizeOf({ ...config, basis: "zernike" })).toBe(54);
    expect(basisSizeOf({ ...config, basis: "zonal" }, info)).toBe(1236);
    expect(basisSizeOf({ ...config, basis: "eigenfull" }, info)).toBeUndefined();
  });
});
