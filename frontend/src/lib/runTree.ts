/**
 * Places of the runs in the Tree view. Column = generation: how many runs led to it. The first run
 * started from a run continues its row; the others take the first row below where no line crosses
 * another one, and no line passes over the card of another run.
 */
import type { RunNode } from "./runUtils";

export interface RunPlace {
  node: RunNode;
  /** 0 = started from the initial setup */
  column: number;
  row: number;
}

export interface RunTree {
  places: RunPlace[]; // same order as the nodes
  columnCount: number;
  rowCount: number;
}

/** Runs of one row, and the line that enters it right after the column of their parent */
interface Branch {
  row: number;
  from: number;
  to: number;
}

/** Vertical line between two columns, from the row of the parent down to the row of the branch */
interface Drop {
  parent: RunNode;
  at: number;
  top: number;
  bottom: number;
}

const generation = (node: RunNode): number => (node.parent ? generation(node.parent) + 1 : 0);

const chainOf = (head: RunNode): RunNode[] => {
  const chain = [head];
  for (let next = head.children[0]; next; next = next.children[0]) chain.push(next);
  return chain;
};

export const layoutTree = (nodes: RunNode[]): RunTree => {
  const branches: Branch[] = [];
  const drops: Drop[] = [];
  const rowOf = new Map<RunNode, number>();

  const crosses = (branch: Branch, at: number) => branch.from < at && at < branch.to;

  const isFree = (branch: Branch, parent: RunNode | null, top: number): boolean => {
    // One empty column between two branches of a row, so that they do not look linked
    if (
      branches.some((b) => b.row === branch.row && b.from < branch.to + 1 && branch.from < b.to + 1)
    )
      return false;
    if (drops.some((d) => crosses(branch, d.at) && d.top < branch.row && branch.row <= d.bottom))
      return false;
    if (!parent) return true;
    return (
      !branches.some((b) => top < b.row && b.row < branch.row && crosses(b, branch.from)) &&
      !drops.some(
        (d) => d.at === branch.from && d.parent !== parent && d.top < branch.row && top < d.bottom
      )
    );
  };

  const place = (head: RunNode): void => {
    const { parent } = head;
    const chain = chainOf(head);
    const top = parent ? (rowOf.get(parent) ?? 0) : -1;
    const branch = {
      row: top + 1,
      from: (parent ? generation(parent) : -1) + 0.5,
      to: generation(chain[chain.length - 1]),
    };
    // The runs started from the initial setup stay in order, each under everything before it
    if (!parent) branch.row = Math.max(-1, ...branches.map((b) => b.row)) + 1;
    while (!isFree(branch, parent, top)) branch.row++;

    branches.push(branch);
    if (parent) drops.push({ parent, at: branch.from, top, bottom: branch.row });
    chain.forEach((node) => rowOf.set(node, branch.row));
    // From the last run of the row: its branches are the closest to it
    for (const node of [...chain].reverse()) node.children.slice(1).forEach(place);
  };
  nodes.filter((node) => !node.parent).forEach(place);

  const places = nodes.map((node) => ({
    node,
    column: generation(node),
    row: rowOf.get(node) ?? 0,
  }));
  return {
    places,
    columnCount: Math.max(0, ...places.map((p) => p.column + 1)),
    rowCount: Math.max(0, ...places.map((p) => p.row + 1)),
  };
};

/** Where the lines cut by the left side come from, `first` being the leftmost visible column */
export interface TreeEntry {
  row: number;
  /** null = initial setup */
  source: RunNode | null;
}

export const entriesAt = ({ places }: RunTree, first: number): TreeEntry[] =>
  places
    .filter(({ column }) => column === first)
    .map(({ node, row }) => ({ row, source: node.parent }))
    .sort((a, b) => a.row - b.row);
