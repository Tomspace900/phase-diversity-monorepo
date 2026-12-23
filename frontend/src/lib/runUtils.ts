import type { AnalysisRun, RunMark } from "../types/session";

export interface RunNode {
  run: AnalysisRun;
  /** Given once: a deleted run leaves a hole. Never a position, see `index`. */
  runNumber: number;
  /** Position among the runs of the session, chronological */
  index: number;
  /** Run it started from, null = initial setup */
  parent: RunNode | null;
  children: RunNode[]; // chronological
  mark: RunMark | null;
}

/** One node per run, in the order of session.runs */
export const buildRunNodes = (
  runs: AnalysisRun[],
  marks: Record<string, RunMark> = {}
): RunNode[] => {
  const nodes = runs.map(
    (run, index): RunNode => ({
      run,
      runNumber: run.number,
      index,
      parent: null,
      children: [],
      mark: marks[run.id] ?? null,
    })
  );
  const byId = new Map(nodes.map((node) => [node.run.id, node]));
  for (const node of nodes) {
    node.parent = byId.get(node.run.parent_run_id ?? "") ?? null;
    node.parent?.children.push(node);
  }
  return nodes;
};

/** Every run started from this one, directly or not, in the order of the runs */
export const descendantsOf = (node: RunNode): RunNode[] =>
  node.children
    .flatMap((child) => [child, ...descendantsOf(child)])
    .sort((a, b) => a.index - b.index);

/** From the initial setup to this run, then every run started from it */
export const lineageOf = (node: RunNode): RunNode[] => {
  const ancestors: RunNode[] = [];
  for (let at = node.parent; at; at = at.parent) ancestors.unshift(at);
  return [...ancestors, node, ...descendantsOf(node)];
};

/**
 * Run to open once `deleted` and the runs started from it are gone: the open one if it stays, else
 * the run the deleted one started from, else the latest. Null when no run is left.
 */
export const openAfterDelete = (
  nodes: RunNode[],
  deleted: RunNode,
  open: RunNode | null
): RunNode | null => {
  const gone = new Set([deleted, ...descendantsOf(deleted)]);
  if (!open || !gone.has(open)) return open;
  const left = nodes.filter((node) => !gone.has(node));
  return deleted.parent ?? left[left.length - 1] ?? null;
};

/** "from run 3", "from initial setup" */
export const originText = ({ parent }: RunNode): string =>
  parent ? `from run ${parent.runNumber}` : "from initial setup";
