import { describe, expect, it } from "vitest";
import type { AnalysisRun } from "../types/session";
import {
  buildRunTree,
  calculateSessionStats,
  EMPTY_RUN_FILTERS,
  filterRuns,
  flattenRunTree,
} from "./runUtils";

const makeRun = (
  id: string,
  minute: number,
  opts: {
    parent?: string;
    wfe?: number;
    chi2?: number | null;
    phase?: boolean;
    snr?: boolean;
  } = {}
): AnalysisRun =>
  ({
    id,
    timestamp: new Date(2026, 11, 21, 10, minute).toISOString(),
    parent_run_id: opts.parent,
    flags: { phase_flag: opts.phase ?? true },
    response: {
      duration_ms: 1000,
      results: {
        rms_stats: { weighted_notiltdef: opts.wfe ?? 100 },
        fit_criterion:
          opts.chi2 === null
            ? undefined
            : {
                reduced_chi2: opts.chi2 ?? 1,
                uniform_weights: !opts.snr,
                zero_weight_pixels: 0,
              },
      },
    },
  }) as unknown as AnalysisRun;

describe("runUtils", () => {
  // #1 root, #2 root, #3 continued from #1, #4 continued from #3, #5 continued from #1
  const runs = [
    makeRun("a", 0, { wfe: 120, chi2: 4 }),
    makeRun("b", 1, { wfe: 0, phase: false, chi2: 9 }),
    makeRun("c", 2, { parent: "a", wfe: 80, chi2: 2 }),
    makeRun("d", 3, { parent: "c", wfe: 81, chi2: 2.04 }),
    makeRun("e", 4, { parent: "a", wfe: 130, chi2: 5 }),
  ];

  it("keeps continued runs under their parent whatever the sort", () => {
    const tree = buildRunTree(runs);
    const order = flattenRunTree(tree, "time", "desc").map((n) => n.runNumber);
    expect(order).toEqual([2, 1, 5, 3, 4]);
    const byWfe = flattenRunTree(tree, "rms", "asc").map((n) => n.runNumber);
    // Run #2 has no WFE (phase not fitted): last among roots
    expect(byWfe).toEqual([1, 3, 4, 5, 2]);
  });

  it("numbers parents by their real run number and compares with the parent", () => {
    const nodes = flattenRunTree(buildRunTree(runs));
    const byId = (id: string) => {
      const node = nodes.find((n) => n.run.id === id);
      if (!node) throw new Error(`run ${id} missing`);
      return node;
    };
    const d = byId("d");
    expect(d.depth).toBe(2);
    expect(d.parent?.runNumber).toBe(3);
    expect(d.status).toBe("neutral");
    expect(d.wfeDeltaNm).toBeCloseTo(1);
    expect(byId("c").status).toBe("improved");
    expect(byId("e").status).toBe("degraded");
  });

  it("filters and computes session stats without counting unfitted phases as best WFE", () => {
    const nodes = flattenRunTree(buildRunTree(runs));
    const improved = filterRuns(nodes, { ...EMPTY_RUN_FILTERS, status: "improved" });
    expect(improved.map((n) => n.runNumber)).toEqual([3]);
    const below100 = filterRuns(nodes, { ...EMPTY_RUN_FILTERS, maxRMS: 100 });
    expect(below100.map((n) => n.runNumber).sort()).toEqual([3, 4]);
    expect(filterRuns(nodes, { ...EMPTY_RUN_FILTERS, searchTerm: "#5" })).toHaveLength(1);

    const stats = calculateSessionStats(runs);
    expect(stats.bestWfe).toEqual({ value: 80, runId: "c" });
    expect(stats.bestChi2?.runId).toBe("c");
    expect(stats.bestChi2?.value).toBeCloseTo(2);
    expect(stats.continuedRuns).toBe(3);
    expect(stats.improvementRate).toBeCloseTo(100 / 3);
  });

  it("never compares runs without χ² or fitted with another weighting", () => {
    const mixed = [
      makeRun("old", 0, { chi2: null }),
      makeRun("new", 1, { parent: "old", chi2: 3 }),
      makeRun("snr", 2, { parent: "new", chi2: 1, snr: true }),
      makeRun("snr2", 3, { parent: "snr", chi2: 0.5, snr: true }),
    ];
    const nodes = flattenRunTree(buildRunTree(mixed), "chi2", "asc");
    const byId = (id: string) => nodes.find((n) => n.run.id === id);
    expect(byId("new")?.status).toBeNull();
    expect(byId("snr")?.chi2DeltaPct).toBeNull();
    expect(byId("snr2")?.status).toBe("improved");
    const stats = calculateSessionStats(mixed);
    expect(stats.bestChi2?.runId).toBe("snr2");
    expect(stats.continuedRuns).toBe(1);
  });
});
