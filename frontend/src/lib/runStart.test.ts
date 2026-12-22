import { describe, expect, it } from "vitest";
import { generateDefaultConfig } from "../types/session";
import { makeRun, makeSources } from "./__fixtures__/runs";
import { checkStart, seedFromRun, setupChanges } from "./runStart";

const config = generateDefaultConfig(2);
const TWO = makeSources(2);

describe("seedFromRun", () => {
  it("injects every fitted value, and the fingerprint of the basis", () => {
    const run = makeRun("a", { focscale: 0.98, defocus: [-0.011, 0.01] });
    const { results } = run.response;
    expect(seedFromRun(config, run)).toEqual({
      ...config,
      initial_phase: results.phase,
      initial_basis_fingerprint: "abc",
      initial_illum: results.illum,
      initial_defoc_z: [-0.011, 0.01],
      initial_optax_x: results.optax_x,
      initial_optax_y: results.optax_y,
      initial_focscale: 0.98,
      initial_object_fwhm_pix: 0.7,
      initial_amplitude: results.amplitude,
      initial_background: results.background,
    });
  });
});

describe("checkStart", () => {
  const nothing = { replaced: [], basis: [], imageCount: null, otherImages: false };

  it("says nothing when only the fit changed the values", () => {
    const run = makeRun("a", { defocus: [-0.0112, 0.01], focscale: 0.97 });
    expect(checkStart([run], run, config, TWO)).toEqual(nothing);
  });

  it("names the typed values that the run replaces", () => {
    const run = makeRun("a");
    const typed = { ...config, defoc_z: [-0.02, 0.02], object_fwhm_pix: 1 };
    expect(checkStart([run], run, typed, TWO).replaced).toEqual(["defocus", "object size"]);
    const scaled = makeRun("a", { focscale: 0.982 });
    expect(checkStart([scaled], scaled, { ...config, defoc_z: [0, 0.01] }, TWO).replaced).toEqual([
      "defocus (and its scale, 0.982)",
    ]);
  });

  it("still says it after a run that ignored the typed value", () => {
    const typed = { ...config, defoc_z: [-0.02, 0.02] };
    const first = makeRun("a");
    const second = makeRun("b", { parent: "a", config: typed });
    expect(checkStart([first, second], second, typed, TWO).replaced).toEqual(["defocus"]);
  });

  it("still says it once the first run is deleted", () => {
    const typed = { ...config, defoc_z: [-0.02, 0.02] };
    const second = makeRun("b", { parent: "gone", config: seedFromRun(typed, makeRun("a")) });
    expect(checkStart([second], second, typed, TWO).replaced).toEqual(["defocus"]);
    expect(checkStart([second], second, config, TWO).replaced).toEqual([]);
  });

  it("names the changes of the modal basis", () => {
    const run = makeRun("a");
    expect(checkStart([run], run, { ...config, obscuration: 0.3, Jmax: 80 }, TWO).basis).toEqual([
      "Jmax",
      "obscuration",
    ]);
  });

  it("does not confuse an empty computation size with a changed one", () => {
    const run = makeRun("a");
    expect(checkStart([run], run, { ...config, N: 128 }, TWO).basis).toEqual([]);
    expect(checkStart([run], run, { ...config, N: 256 }, TWO).basis).toEqual(["computation size"]);
  });

  it("detects another number of images", () => {
    const run = makeRun("a");
    expect(checkStart([run], run, config, makeSources(3)).imageCount).toBe(2);
  });

  it("detects other images, even as many", () => {
    const run = makeRun("a");
    const check = checkStart([run], run, config, makeSources(2, "file-b"));
    expect(check).toMatchObject({ imageCount: null, otherImages: true });
  });
});

describe("setupChanges", () => {
  it("lists what the run used, not the typed values it ignored", () => {
    const parent = makeRun("a");
    const run = makeRun("b", { parent: "a", config: { xc: 60, defoc_z: [0, 1], N: 64 } });
    expect(setupChanges(parent, run)).toEqual(["centre x", "computation size"]);
  });
});
