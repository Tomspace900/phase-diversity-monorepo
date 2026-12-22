import { describe, expect, it } from "vitest";
import { makeRun } from "./__fixtures__/runs";
import { describeRun } from "./runChanges";
import { buildRunNodes } from "./runUtils";

type Options = Parameters<typeof makeRun>[1];

/** Text of a run started from `parent`, or from the initial setup */
const describeFrom = (parent: Options | null, options: Options) => {
  const runs = parent
    ? [makeRun("a", parent), makeRun("b", { ...options, parent: "a" })]
    : [makeRun("b", options)];
  const nodes = buildRunNodes(runs);
  return describeRun(nodes[nodes.length - 1]);
};

describe("describeRun", () => {
  it("lists the parameters of a run from the initial setup", () => {
    expect(describeFrom(null, { modes: 30, flags: { background_flag: true } })).toEqual({
      title: "Phase, optical axis, amplitude, background",
      detail: "30 modes",
    });
    expect(
      describeFrom(null, { flags: { phase_flag: false, tolerance: 1e-7, saturation_limit: 6e4 } })
    ).toEqual({
      title: "Optical axis, amplitude, saturation 60000 ADU, tolerance 1e-7",
      detail: "phase not fitted",
    });
  });

  it("says what was added or removed", () => {
    expect(describeFrom({ flags: { phase_flag: false } }, {})).toEqual({
      title: "+ Phase aberrations",
      detail: "10 modes",
    });
    expect(
      describeFrom({}, { snr: true, flags: { amplitude_flag: false, estimate_snr: true } }).title
    ).toBe("− Amplitude scaling, + Estimate SNR");
  });

  it("says when only the modes changed", () => {
    expect(describeFrom({}, { modes: 30 })).toEqual({
      title: "10 → 30 modes",
      detail: "same fitted parameters",
    });
  });

  it("says that the setup, the tolerance or the saturation changed", () => {
    expect(describeFrom({}, { config: { xc: 60 }, flags: { tolerance: 1e-7 } }).title).toBe(
      "Tolerance 1e-5 → 1e-7, setup: centre x"
    );
    expect(describeFrom({ flags: { saturation_limit: 100 } }, {}).title).toBe(
      "No saturation limit"
    );
  });

  it("says when nothing changed", () => {
    expect(describeFrom({}, {})).toEqual({ title: "Same settings", detail: "10 modes" });
  });
});
