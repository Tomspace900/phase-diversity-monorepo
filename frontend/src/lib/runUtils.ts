import type { AnalysisRun } from "../types/session";
import { chi2Weighting, runChi2 } from "./runMetrics";

export type RunStatus = "improved" | "degraded" | "neutral";

/** Where a run started: the initial setup, its parent, or a run deleted since */
export type RunOrigin = "initial" | "run" | "deleted";

export interface RunNode {
  run: AnalysisRun;
  children: RunNode[]; // chronological
  parent: RunNode | null;
  origin: RunOrigin;
  depth: number;
  runNumber: number; // 1-based, chronological (order of session.runs)
  chi2DeltaPct: number | null; // % change of the reduced χ² vs the parent run (same weighting only)
  status: RunStatus | null; // from chi2DeltaPct, null for root runs and non-comparable runs
}

/** Relative χ² change (%) beyond which a run counts as improved/degraded */
const STATUS_THRESHOLD_PCT = 5;

const statusOf = (deltaPct: number): RunStatus =>
  deltaPct < -STATUS_THRESHOLD_PCT
    ? "improved"
    : deltaPct > STATUS_THRESHOLD_PCT
      ? "degraded"
      : "neutral";

/** One node per run, in the order of session.runs. Runs whose parent was deleted are roots. */
export function buildRunNodes(runs: AnalysisRun[]): RunNode[] {
  const nodes = runs.map(
    (run, index): RunNode => ({
      run,
      children: [],
      parent: null,
      origin: run.parent_run_id ? "deleted" : "initial",
      depth: 0,
      runNumber: index + 1,
      chi2DeltaPct: null,
      status: null,
    })
  );
  const byId = new Map(nodes.map((node) => [node.run.id, node]));

  for (const node of nodes) {
    const parent = node.run.parent_run_id ? byId.get(node.run.parent_run_id) : undefined;
    if (!parent) continue;
    node.parent = parent;
    node.origin = "run";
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
  }

  // Depths once all links exist (independent of the order of session.runs)
  const setDepth = (node: RunNode, depth: number) => {
    node.depth = depth;
    node.children.forEach((child) => setDepth(child, depth + 1));
  };
  nodes.filter((node) => !node.parent).forEach((root) => setDepth(root, 0));
  return nodes;
}

/** Depth first: a run is always right under its parent */
export function flattenRunTree(nodes: RunNode[]): RunNode[] {
  const visit = (node: RunNode): RunNode[] => [node, ...node.children.flatMap(visit)];
  return nodes.filter((node) => !node.parent).flatMap(visit);
}

/** "from run 3", "from initial setup", "parent deleted" */
export const originText = (node: RunNode): string =>
  node.parent
    ? `from run ${node.parent.runNumber}`
    : node.origin === "deleted"
      ? "parent deleted"
      : "from initial setup";
