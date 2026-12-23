import { describe, expect, it } from "vitest";
import { makeRun } from "./__fixtures__/runs";
import { entriesAt, layoutTree } from "./runTree";
import { buildRunNodes } from "./runUtils";

/** parents[i] = number of the run that run i + 1 started from, 0 = initial setup */
const treeOf = (parents: number[]) =>
  layoutTree(
    buildRunNodes(
      parents.map((parent, i) =>
        makeRun(`r${i + 1}`, { number: i + 1, parent: parent ? `r${parent}` : undefined })
      )
    )
  );

const placesOf = (parents: number[]) => treeOf(parents).places.map((p) => [p.column, p.row]);

describe("layoutTree", () => {
  it("puts a run right of the one it started from, on the same row when it is the first", () => {
    expect(placesOf([0, 1, 2])).toEqual([
      [0, 0],
      [1, 0],
      [2, 0],
    ]);
  });

  it("opens a row for the other runs started from the same one, and from the initial setup", () => {
    expect(placesOf([0, 1, 1, 0])).toEqual([
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 2],
    ]);
  });

  it("shares a row between branches far enough from each other", () => {
    // 18 real runs, 4 rows
    const { places, rowCount, columnCount } = treeOf([
      0, 1, 2, 3, 1, 0, 4, 5, 4, 9, 2, 6, 10, 7, 13, 10, 14, 12,
    ]);
    expect([rowCount, columnCount]).toEqual([4, 8]);
    const rowOf = (n: number) => places[n - 1].row;
    expect([rowOf(9), rowOf(11)]).toEqual([1, 1]);
    expect([rowOf(5), rowOf(16)]).toEqual([2, 2]);
    expect(rowOf(6)).toBe(3);
  });

  it("never crosses a line or a run, whatever the branches", () => {
    let seed = 7;
    const random = (n: number) => {
      seed = (seed * 16807) % 2147483647;
      return seed % n;
    };
    for (let trial = 0; trial < 300; trial++) {
      const { places } = treeOf(Array.from({ length: 14 }, (_, i) => random(i + 1)));
      const label = places.map((p) => p.node.parent?.runNumber ?? 0).join(" ");
      // Horizontal parts, by row, and vertical ones, between two columns
      const lines = places.flatMap((to) => {
        const { parent } = to.node;
        return parent ? [{ from: places[parent.index], to }] : [];
      });
      for (const { from, to } of lines) {
        expect(to.row, label).toBeGreaterThanOrEqual(from.row);
        const start = from.row === to.row ? from.column : from.column + 0.5;
        for (const other of places)
          expect(
            other.row === to.row && start < other.column && other.column < to.column,
            `line to run ${to.node.runNumber} over run ${other.node.runNumber}: ${label}`
          ).toBe(false);
        if (from.row === to.row) continue;
        const at = from.column + 0.5;
        for (const other of lines) {
          const begin =
            other.from.row === other.to.row ? other.from.column : other.from.column + 0.5;
          const isCut =
            from.row < other.to.row && other.to.row < to.row && begin < at && at < other.to.column;
          expect(isCut, `drop to run ${to.node.runNumber}: ${label}`).toBe(false);
        }
      }
      const cells = places.map((p) => `${p.column}:${p.row}`);
      expect(new Set(cells).size, label).toBe(places.length);
    }
  });

  it("has no place without runs", () => {
    expect(treeOf([])).toEqual({ places: [], columnCount: 0, rowCount: 0 });
  });
});

describe("entriesAt", () => {
  const sources = (first: number) =>
    entriesAt(treeOf([0, 1, 1, 0, 3]), first).map((entry) => [
      entry.row,
      entry.source?.runNumber ?? "setup",
    ]);

  it("names what is hidden on the left of each row", () => {
    expect(sources(0)).toEqual([
      [0, "setup"],
      [2, "setup"],
    ]);
    expect(sources(1)).toEqual([
      [0, 1],
      [1, 1],
    ]);
    expect(sources(2)).toEqual([[1, 3]]);
  });
});
