import React from "react";
import { StatusTag } from "@/components/kit";
import { signed } from "@/lib/format";
import type { RunNode } from "@/lib/runUtils";

const TONES = { improved: "success", degraded: "error", neutral: "plain" } as const;

/** Change of the reduced χ² from the parent run. Nothing without a parent. */
export const Chi2Tag: React.FC<{ node: RunNode; onPrimary?: boolean }> = ({ node, onPrimary }) => {
  if (!node.parent) return null;
  const { status, chi2DeltaPct } = node;
  const tone = status ? TONES[status] : "plain";
  return (
    <StatusTag
      tone={tone}
      className={`font-mono ${onPrimary && tone === "plain" ? "text-primary-foreground" : ""}`}
    >
      {chi2DeltaPct === null ? (
        <span title="No χ², or not the same weighting as the parent run">χ² n/a</span>
      ) : (
        `χ² ${signed(chi2DeltaPct)} %`
      )}
    </StatusTag>
  );
};
