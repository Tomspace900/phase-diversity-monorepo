import { describe, expect, it } from "vitest";
import { makeRun } from "./__fixtures__/runs";
import { buildRunNodes, descendantsOf, lineageOf, openAfterDelete, originText } from "./runUtils";

/** Runs 1, 2, 4, 5, 7, 8: 3 and 6 were deleted */
const nodes = buildRunNodes(
  [
    makeRun("a", { number: 1 }),
    makeRun("b", { number: 2, parent: "a" }),
    makeRun("c", { number: 4, parent: "b" }),
    makeRun("d", { number: 5 }),
    makeRun("e", { number: 7, parent: "b" }),
    makeRun("f", { number: 8, parent: "c" }),
  ],
  { b: "good", d: "bad" }
);
const [a, b, c, d, e, f] = nodes;
const numbers = (list: typeof nodes) => list.map((node) => node.runNumber);

describe("buildRunNodes", () => {
  it("keeps the number given to each run, holes included", () => {
    expect(numbers(nodes)).toEqual([1, 2, 4, 5, 7, 8]);
    expect(nodes.map((node) => node.index)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("links each run to the one it started from", () => {
    expect(nodes.map(originText)).toEqual([
      "from initial setup",
      "from run 1",
      "from run 2",
      "from initial setup",
      "from run 2",
      "from run 4",
    ]);
    expect(numbers(b.children)).toEqual([4, 7]);
  });

  it("gives its mark to each run, none by default", () => {
    expect(nodes.map((node) => node.mark)).toEqual([null, "good", null, "bad", null, null]);
  });
});

describe("runs started from a run", () => {
  it("finds them all, directly or not, in order", () => {
    expect(numbers(descendantsOf(b))).toEqual([4, 7, 8]);
    expect(descendantsOf(d)).toEqual([]);
  });

  it("gives the lineage: what led to the run, and what came from it", () => {
    expect(numbers(lineageOf(c))).toEqual([1, 2, 4, 8]);
    expect(numbers(lineageOf(d))).toEqual([5]);
  });
});

describe("openAfterDelete", () => {
  it("keeps the open run when it stays, or the initial setup", () => {
    expect(openAfterDelete(nodes, c, e)).toBe(e);
    expect(openAfterDelete(nodes, c, null)).toBeNull();
  });

  it("opens the run it started from", () => {
    expect(openAfterDelete(nodes, c, c)).toBe(b);
    expect(openAfterDelete(nodes, c, f)).toBe(b);
  });

  it("opens the latest run left when it started from the initial setup", () => {
    expect(openAfterDelete(nodes, a, b)).toBe(d);
    const alone = buildRunNodes([makeRun("a")]);
    expect(openAfterDelete(alone, alone[0], alone[0])).toBeNull();
  });
});
