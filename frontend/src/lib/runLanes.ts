/**
 * Lanes of the Tree view. Column = order of the runs (the band above), lane = branch: the first
 * run started from a run continues its lane, the others open a lane below. A lane is reused once
 * its last run is passed, so that no line ever crosses the card of an unrelated run.
 */
import type { RunNode } from "./runUtils";

export interface RunPlace {
  node: RunNode;
  column: number;
  lane: number;
}

export interface RunLanes {
  places: RunPlace[]; // same order as the nodes
  laneCount: number;
}

interface Branch {
  nodes: RunNode[];
  /** Column its line starts from: −1 = initial setup, on the left */
  from: number;
  to: number;
}

const column = (node: RunNode): number => node.runNumber - 1;

const branchOf = (head: RunNode): Branch => {
  const nodes = [head];
  while (nodes[nodes.length - 1].children.length > 0)
    nodes.push(nodes[nodes.length - 1].children[0]);
  return {
    nodes,
    from: head.parent ? column(head.parent) : head.origin === "initial" ? -1 : column(head) - 0.5,
    to: column(nodes[nodes.length - 1]),
  };
};

export const layoutLanes = (nodes: RunNode[]): RunLanes => {
  const lanes: Branch[][] = [];
  const laneOf = new Map<RunNode, number>();

  // Chronological: a branch is always placed after the branch it leaves
  for (const head of nodes) {
    if (head.parent && head.parent.children[0] === head) continue;
    const branch = branchOf(head);
    let lane = head.parent ? (laneOf.get(head.parent) ?? 0) + 1 : 0;
    while (lanes[lane]?.some((other) => branch.from < other.to && other.from < branch.to)) lane++;
    while (lanes.length <= lane) lanes.push([]);
    lanes[lane].push(branch);
    branch.nodes.forEach((node) => laneOf.set(node, lane));
  }

  return {
    places: nodes.map((node) => ({
      node,
      column: column(node),
      lane: laneOf.get(node) ?? 0,
    })),
    laneCount: Math.max(1, lanes.length),
  };
};

export interface LaneLabel {
  lane: number;
  /** Last run of the line hidden on the left, null = initial setup */
  source: RunNode | null;
}

/** Where the lines that enter the visible columns come from, `first` being the leftmost one */
export const laneLabels = ({ places }: RunLanes, first: number): LaneLabel[] => {
  const labels = new Map<number, LaneLabel>();
  for (const { node, lane, column: at } of places) {
    if (at < first || labels.has(lane) || node.origin === "deleted") continue;
    const from = node.parent ? column(node.parent) : -1;
    if (from < first) labels.set(lane, { lane, source: node.parent });
  }
  return [...labels.values()].sort((a, b) => a.lane - b.lane);
};
