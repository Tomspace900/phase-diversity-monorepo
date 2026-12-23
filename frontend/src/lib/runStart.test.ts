import { describe, expect, it } from "vitest";
import { generateDefaultConfig, type AnalysisRun, type OpticalConfig } from "../types/session";
import { makeRun } from "./__fixtures__/runs";
import { checkStart, seedFromRun, setupChanges, startNotice } from "./runStart";
import { buildRunNodes } from "./runUtils";

const config = generateDefaultConfig(2);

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

/** The node of the last run */
const nodeOf = (...runs: AnalysisRun[]) => buildRunNodes(runs)[runs.length - 1];

/** Said about a new run started from the last one */
const noticeOf = (config: OpticalConfig, ...runs: AnalysisRun[]) => {
  const node = nodeOf(...runs);
  return startNotice(checkStart(node, config), node.runNumber, runs.length + 1);
};

describe("start from a run with the current setup", () => {
  it("says nothing when only the fit changed the values", () => {
    const run = makeRun("a", { defocus: [-0.0112, 0.01], focscale: 0.97 });
    expect(checkStart(nodeOf(run), config)).toMatchObject({ replaced: [], basis: [] });
    expect(noticeOf(config, run)).toBeNull();
  });

  it("says nothing of the other settings: the new ones are used", () => {
    expect(noticeOf({ ...config, xc: 60, object_shape: "airy" }, makeRun("a"))).toBeNull();
  });

  it("names the typed values that the run replaces", () => {
    const typed = { ...config, defoc_z: [-0.02, 0.02], object_fwhm_pix: 1 };
    expect(noticeOf(typed, makeRun("a"))).toBe(
      "Defocus and object size changed in Configure since run 1. " +
        "Run 2 starts with the values of run 1, not the new ones."
    );
  });

  it("gives the fitted focal scale apart: it was not typed", () => {
    const scaled = makeRun("a", { focscale: 0.982 });
    expect(noticeOf({ ...config, defoc_z: [0, 0.01] }, scaled)).toBe(
      "Defocus changed in Configure since run 1. " +
        "Run 2 starts with the values of run 1 (focal scale 0.982 included), not the new ones."
    );
    expect(checkStart(nodeOf(scaled), { ...config, object_fwhm_pix: 1 }).focscale).toBeNull();
  });

  it("dates the change from the first run of the chain: the next ones ignored the typed value", () => {
    const typed = { ...config, defoc_z: [-0.02, 0.02] };
    const runs = [makeRun("a"), makeRun("b", { parent: "a", config: typed })];
    expect(noticeOf(typed, ...runs)).toBe(
      "Defocus changed in Configure since run 1. " +
        "Run 3 starts with the values of run 2, not the new ones."
    );
  });

  it("still says it once the first run is deleted", () => {
    const typed = { ...config, defoc_z: [-0.02, 0.02] };
    const second = makeRun("b", { parent: "gone", config: seedFromRun(typed, makeRun("a")) });
    expect(checkStart(nodeOf(second), typed).replaced).toEqual(["defocus"]);
    expect(checkStart(nodeOf(second), config).replaced).toEqual([]);
  });

  it("says only that the start is impossible when the modes changed", () => {
    const typed = { ...config, obscuration: 0.3, Jmax: 80, defoc_z: [0, 0.01] };
    expect(noticeOf(typed, makeRun("a"))).toBe(
      "Jmax and obscuration changed in Configure since run 1. " +
        "The modes are no longer the same: run 2 cannot start from run 1."
    );
  });

  it("does not confuse an empty computation size with a changed one", () => {
    const node = nodeOf(makeRun("a"));
    expect(checkStart(node, { ...config, N: 128 }).basis).toEqual([]);
    expect(checkStart(node, { ...config, N: 256 }).basis).toEqual(["computation size"]);
  });
});

describe("setupChanges", () => {
  it("lists what the run used, not the typed values it ignored", () => {
    const parent = makeRun("a");
    const run = makeRun("b", { parent: "a", config: { xc: 60, defoc_z: [0, 1], N: 64 } });
    expect(setupChanges(parent, run)).toEqual(["centre x", "computation size"]);
  });
});
