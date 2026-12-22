import React from "react";
import { Segmented, StatusTag, TextButton } from "@/components/kit";
import { plural } from "@/lib/format";
import type { RunNode } from "@/lib/runUtils";
import { BlinkTab } from "./BlinkTab";
import { ParametersTab } from "./ParametersTab";
import { PhaseTab } from "./PhaseTab";
import { PupilTab } from "./PupilTab";
import { ViewerMessage } from "./ViewerMessage";

export type ViewerTab = "phase" | "pupil" | "blink" | "parameters";

const TABS: { value: ViewerTab; label: string }[] = [
  { value: "phase", label: "Phase" },
  { value: "pupil", label: "Pupil" },
  { value: "blink", label: "Blink" },
  { value: "parameters", label: "Parameters" },
];

interface ViewerProps {
  node: RunNode | null;
  runCount: number;
  nextRunNumber: number;
  isRunning: boolean;
  tab: ViewerTab;
  onTabChange: (tab: ViewerTab) => void;
  contrast: number;
}

export const Viewer: React.FC<ViewerProps> = React.memo(
  ({ node, runCount, nextRunNumber, isRunning, tab, onTabChange, contrast }) => {
    const warnings = node?.run.response.warnings?.length ?? 0;

    return (
      <section aria-label="Result" className="flex min-w-0 flex-1 flex-col">
        <div className="border-border h-9 shrink-0 border-b">
          <Segmented
            label="Result shown"
            bordered={false}
            options={TABS}
            value={tab}
            onChange={onTabChange}
            className="h-[35px]"
          />
        </div>
        {node && warnings > 0 && tab !== "parameters" && (
          <p className="border-border flex shrink-0 items-center gap-3 border-b px-4 py-1.5 text-[13px]">
            <StatusTag tone="neutral">{plural(warnings, "core warning")}</StatusTag>
            <TextButton onClick={() => onTabChange("parameters")}>Read</TextButton>
          </p>
        )}
        {!node ? (
          <ViewerMessage>
            {runCount === 0 ? "No run yet." : "No run selected."} Run {nextRunNumber}{" "}
            {isRunning ? "is running." : "starts from zero phase."}
          </ViewerMessage>
        ) : tab === "phase" ? (
          <PhaseTab run={node.run} />
        ) : tab === "pupil" ? (
          <PupilTab run={node.run} />
        ) : tab === "blink" ? (
          <BlinkTab run={node.run} contrast={contrast} />
        ) : (
          <ParametersTab key={node.run.id} node={node} runCount={runCount} isRunning={isRunning} />
        )}
      </section>
    );
  }
);
Viewer.displayName = "Viewer";
