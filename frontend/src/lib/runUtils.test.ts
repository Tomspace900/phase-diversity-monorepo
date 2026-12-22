import { describe, expect, it } from "vitest";
import { makeRun, makeSources } from "./__fixtures__/runs";
import { buildRunNodes } from "./runUtils";

describe("buildRunNodes", () => {
  it("numbers the runs and compares each with its parent only", () => {
    const nodes = buildRunNodes([
      makeRun("a", { chi2: 4 }),
      makeRun("b", { chi2: 9 }),
      makeRun("c", { parent: "a", chi2: 2 }),
      makeRun("d", { parent: "c", chi2: 2.04 }),
      makeRun("e", { parent: "a", chi2: 5 }),
    ]);
    expect(nodes.map((n) => n.runNumber)).toEqual([1, 2, 3, 4, 5]);
    expect(nodes.map((n) => n.status)).toEqual([null, null, "improved", "neutral", "degraded"]);
    expect(nodes.map((n) => n.depth)).toEqual([0, 0, 1, 2, 1]);
    expect(nodes[3].parent?.runNumber).toBe(3);
    expect(nodes[2].chi2DeltaPct).toBeCloseTo(-50);
  });

  it("calls neutral a change below 5 %", () => {
    const [, a, b] = buildRunNodes([
      makeRun("r", { chi2: 100 }),
      makeRun("a", { parent: "r", chi2: 95 }),
      makeRun("b", { parent: "r", chi2: 94.9 }),
    ]);
    expect([a.status, b.status]).toEqual(["neutral", "improved"]);
  });

  it("never compares runs fitted with another weighting", () => {
    const nodes = buildRunNodes([
      makeRun("new", { chi2: 3 }),
      makeRun("snr", { parent: "new", chi2: 1, snr: true }),
      makeRun("snr2", { parent: "snr", chi2: 0.5, snr: true }),
    ]);
    expect(nodes.map((n) => n.status)).toEqual([null, null, "improved"]);
  });

  it("never compares runs fitted on other images", () => {
    const images = makeSources(2, "file-b");
    const nodes = buildRunNodes([
      makeRun("a", { chi2: 3 }),
      makeRun("b", { parent: "a", chi2: 1, images }),
      makeRun("c", { parent: "b", chi2: 0.5, images }),
    ]);
    expect(nodes.map((n) => n.status)).toEqual([null, null, "improved"]);
  });

  it("tells a deleted parent from the initial setup", () => {
    const nodes = buildRunNodes([makeRun("a"), makeRun("b", { parent: "gone" })]);
    expect(nodes.map((n) => n.origin)).toEqual(["initial", "deleted"]);
  });
});
