import { describe, expect, it } from "vitest";
import type { AnalysisRun } from "../types/session";
import { laneLabels, layoutLanes } from "./runLanes";
import { buildRunNodes, flattenRunTree, originText } from "./runUtils";

/** parents[i] = number of the parent of run i + 1, 0 = initial setup, −1 = deleted run */
const nodesOf = (parents: number[]) =>
  buildRunNodes(
    parents.map(
      (parent, i) =>
        ({
          id: `r${i + 1}`,
          parent_run_id: parent === 0 ? undefined : parent < 0 ? "gone" : `r${parent}`,
          flags: {},
          response: { results: {} },
        }) as unknown as AnalysisRun
    )
  );

const lanesOf = (parents: number[]) => layoutLanes(nodesOf(parents)).places.map((p) => p.lane);

/** Every line, from the parent's column to the child's, must be free of other cards and lines */
const expectNoOverlap = (parents: number[]) => {
  const { places } = layoutLanes(nodesOf(parents));
  const cells = new Map<string, number>();
  for (const { node, column, lane } of places) {
    const from = node.parent
      ? node.parent.runNumber - 1
      : node.origin === "initial"
        ? -1
        : column - 1;
    for (let c = from + 1; c <= column; c++) {
      const key = `${lane}:${c}`;
      expect(cells.get(key), `run ${node.runNumber}, ${key}`).toBeUndefined();
      cells.set(key, node.runNumber);
    }
    if (node.parent) expect(lane).toBeGreaterThanOrEqual(places[node.parent.runNumber - 1].lane);
  }
};

describe("layoutLanes", () => {
  it("places the runs of the mockup: 4 starts again from the initial setup", () => {
    expect(lanesOf([0, 1, 2, 0, 3, 5])).toEqual([0, 0, 0, 1, 0, 0]);
  });

  it("opens a lane for each run started from an older one", () => {
    expect(lanesOf([0, 1, 1, 1, 3])).toEqual([0, 0, 1, 2, 1]);
  });

  it("reuses a lane once its branch is finished", () => {
    expect(lanesOf([0, 1, 1, 2, 4, 4])).toEqual([0, 0, 1, 0, 0, 1]);
  });

  it("does not link a run whose parent was deleted", () => {
    const nodes = nodesOf([0, -1, 2]);
    expect(nodes.map(originText)).toEqual(["from initial setup", "parent deleted", "from run 2"]);
    expect(layoutLanes(nodes).places.map((p) => p.lane)).toEqual([0, 0, 0]);
    expect(laneLabels(layoutLanes(nodes), 1)).toEqual([]);
  });

  it("never draws a line over another run, whatever the branches", () => {
    let seed = 7;
    const random = (n: number) => {
      seed = (seed * 16807) % 2147483647;
      return seed % n;
    };
    for (let trial = 0; trial < 300; trial++)
      expectNoOverlap(Array.from({ length: 12 }, (_, i) => random(i + 2) - (i > 2 ? 1 : 0)));
  });

  it("has one lane without runs", () => {
    expect(layoutLanes([])).toEqual({ places: [], laneCount: 1 });
  });
});

describe("laneLabels", () => {
  const lanes = layoutLanes(nodesOf([0, 1, 2, 0, 3, 5]));
  const at = (first: number) =>
    laneLabels(lanes, first).map((l) => [l.lane, l.source?.runNumber ?? "initial"]);

  it("names what is hidden on the left of each lane", () => {
    expect(at(0)).toEqual([
      [0, "initial"],
      [1, "initial"],
    ]);
    expect(at(1)).toEqual([
      [0, 1],
      [1, "initial"],
    ]);
    expect(at(4)).toEqual([[0, 3]]);
  });
});

describe("flattenRunTree", () => {
  it("keeps every run under its parent", () => {
    expect(flattenRunTree(nodesOf([0, 1, 2, 0, 3, 5])).map((n) => n.runNumber)).toEqual([
      1, 2, 3, 5, 6, 4,
    ]);
  });
});
