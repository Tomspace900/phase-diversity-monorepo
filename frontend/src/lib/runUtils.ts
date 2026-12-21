import type { AnalysisRun } from "../types/session";
import { chi2Weighting, runChi2, runWfeNm } from "./runMetrics";

export type RunStatus = "improved" | "degraded" | "neutral";

export interface RunNode {
  run: AnalysisRun;
  children: RunNode[];
  parent: RunNode | null;
  depth: number;
  runNumber: number; // 1-based, chronological (order of session.runs)
  chi2DeltaPct: number | null; // % change of the reduced χ² vs the parent run (same weighting only)
  wfeDeltaNm: number | null; // WFE change vs the parent run (nm)
  status: RunStatus | null; // from chi2DeltaPct, null for root runs and non-comparable runs
}

export interface RunFilters {
  searchTerm: string;
  status: "all" | RunStatus;
  minRMS: number | null;
  maxRMS: number | null;
}

export const EMPTY_RUN_FILTERS: RunFilters = {
  searchTerm: "",
  status: "all",
  minRMS: null,
  maxRMS: null,
};

export type RunSortKey = "time" | "chi2" | "rms" | "duration";
export type RunSortOrder = "asc" | "desc";

export interface SessionStats {
  totalRuns: number;
  bestChi2: { value: number; runId: string } | null;
  bestWfe: { value: number; runId: string } | null;
  continuedRuns: number;
  improvementRate: number | null; // % of comparable continued runs "improved" (χ² > 5% lower), null if none
  avgDuration: number; // seconds
}

/** Relative χ² change (%) beyond which a continued run counts as improved/degraded */
const STATUS_THRESHOLD_PCT = 5;

const statusOf = (deltaPct: number): RunStatus =>
  deltaPct < -STATUS_THRESHOLD_PCT
    ? "improved"
    : deltaPct > STATUS_THRESHOLD_PCT
      ? "degraded"
      : "neutral";

/** Build the "continued from" forest. Runs whose parent was deleted become roots. */
export function buildRunTree(runs: AnalysisRun[]): RunNode[] {
  const nodes = new Map<string, RunNode>();
  runs.forEach((run, idx) =>
    nodes.set(run.id, {
      run,
      children: [],
      parent: null,
      depth: 0,
      runNumber: idx + 1,
      chi2DeltaPct: null,
      wfeDeltaNm: null,
      status: null,
    })
  );

  const roots: RunNode[] = [];
  for (const node of nodes.values()) {
    const parent = node.run.parent_run_id ? nodes.get(node.run.parent_run_id) : undefined;
    if (!parent) {
      roots.push(node);
      continue;
    }
    node.parent = parent;
    parent.children.push(node);

    // χ² of the fit, only between runs fitted with the same weighting (old runs: none)
    const parentChi2 = runChi2(parent.run);
    const chi2 = runChi2(node.run);
    if (
      parentChi2 !== null &&
      chi2 !== null &&
      parentChi2 > 0 &&
      chi2Weighting(parent.run) === chi2Weighting(node.run)
    ) {
      node.chi2DeltaPct = ((chi2 - parentChi2) / parentChi2) * 100;
      node.status = statusOf(node.chi2DeltaPct);
    }
    const parentWfe = runWfeNm(parent.run);
    const wfe = runWfeNm(node.run);
    if (parentWfe !== null && wfe !== null) node.wfeDeltaNm = wfe - parentWfe;
  }

  // Depths once all links exist (independent of the order of session.runs)
  const setDepth = (node: RunNode, depth: number) => {
    node.depth = depth;
    node.children.forEach((child) => setDepth(child, depth + 1));
  };
  roots.forEach((root) => setDepth(root, 0));
  return roots;
}

const sortValue = (node: RunNode, key: RunSortKey): number | null => {
  switch (key) {
    case "time":
      return new Date(node.run.timestamp).getTime();
    case "chi2":
      return runChi2(node.run);
    case "rms":
      return runWfeNm(node.run);
    case "duration":
      return node.run.response.duration_ms;
  }
};

const compareNodes =
  (key: RunSortKey, order: RunSortOrder) =>
  (a: RunNode, b: RunNode): number => {
    const va = sortValue(a, key);
    const vb = sortValue(b, key);
    // Runs without a value (e.g. phase not fitted) always go last
    if (va === null || vb === null) return va === null ? (vb === null ? 0 : 1) : -1;
    return order === "asc" ? va - vb : vb - va;
  };

/**
 * Depth-first list for rendering. Siblings are sorted (roots among roots, children
 * among the children of the same parent), so a continued run always stays right
 * under its parent whatever the sort.
 */
export function flattenRunTree(
  roots: RunNode[],
  key: RunSortKey = "time",
  order: RunSortOrder = "desc"
): RunNode[] {
  const compare = compareNodes(key, order);
  const result: RunNode[] = [];
  const visit = (siblings: RunNode[]) => {
    [...siblings].sort(compare).forEach((node) => {
      result.push(node);
      visit(node.children);
    });
  };
  visit(roots);
  return result;
}

export function filterRuns(nodes: RunNode[], filters: RunFilters): RunNode[] {
  const term = filters.searchTerm.trim().toLowerCase();
  return nodes.filter((node) => {
    const { run } = node;

    if (term) {
      const haystack = [
        `#${node.runNumber}`,
        new Date(run.timestamp).toLocaleString(),
        run.notes ?? "",
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(term)) return false;
    }

    if (filters.status !== "all" && node.status !== filters.status) return false;

    if (filters.minRMS !== null || filters.maxRMS !== null) {
      const wfe = runWfeNm(run);
      if (wfe === null) return false;
      if (filters.minRMS !== null && wfe < filters.minRMS) return false;
      if (filters.maxRMS !== null && wfe > filters.maxRMS) return false;
    }

    return true;
  });
}

export function calculateSessionStats(runs: AnalysisRun[]): SessionStats {
  let bestChi2: SessionStats["bestChi2"] = null;
  let bestWfe: SessionStats["bestWfe"] = null;
  let totalDuration = 0;

  for (const run of runs) {
    const chi2 = runChi2(run);
    if (chi2 !== null && (bestChi2 === null || chi2 < bestChi2.value))
      bestChi2 = { value: chi2, runId: run.id };
    const wfe = runWfeNm(run);
    if (wfe !== null && (bestWfe === null || wfe < bestWfe.value))
      bestWfe = { value: wfe, runId: run.id };
    totalDuration += run.response.duration_ms;
  }

  const continued = flattenRunTree(buildRunTree(runs)).filter((n) => n.chi2DeltaPct !== null);
  const improved = continued.filter((n) => n.status === "improved").length;

  return {
    totalRuns: runs.length,
    bestChi2,
    bestWfe,
    continuedRuns: continued.length,
    improvementRate: continued.length > 0 ? (improved / continued.length) * 100 : null,
    avgDuration: runs.length > 0 ? totalDuration / runs.length / 1000 : 0,
  };
}
