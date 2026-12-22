/** One scale for all the runs, or the own scale of each: a bad run can flatten the others */
export type ScaleMode = "all" | "each";

export const SCALE_OPTIONS: { value: ScaleMode; label: string }[] = [
  { value: "all", label: "All runs" },
  { value: "each", label: "Each run" },
];
