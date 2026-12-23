import React from "react";
import { Segmented } from "@/components/kit";
import { plural } from "@/lib/format";
import type { RunNode } from "@/lib/runUtils";
import { cn } from "@/lib/utils";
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
  blinkIndex: number;
  onBlinkIndexChange: (index: number) => void;
  onDelete: (node: RunNode) => void;
}

export const Viewer: React.FC<ViewerProps> = React.memo(
  ({
    node,
    runCount,
    nextRunNumber,
    isRunning,
    tab,
    onTabChange,
    contrast,
    blinkIndex,
    onBlinkIndexChange,
    onDelete,
  }) => {
    const warnings = node?.run.response.warnings.length ?? 0;
    const options = TABS.map((option) =>
      option.value === "parameters" && warnings > 0
        ? {
            ...option,
            label: (
              <>
                {option.label}
                <span
                  title={plural(warnings, "core warning")}
                  className={cn(
                    "ml-1.5 inline-block px-1.5 font-mono text-[12px] leading-[17px]",
                    tab === "parameters"
                      ? "bg-background text-foreground"
                      : "bg-foreground text-background"
                  )}
                >
                  {warnings}
                  <span className="sr-only"> core warnings</span>
                </span>
              </>
            ),
          }
        : option
    );

    return (
      <section aria-label="Result" className="flex min-w-0 flex-1 flex-col">
        <div className="border-border h-9 shrink-0 border-b">
          <Segmented
            label="Result shown"
            bordered={false}
            options={options}
            value={tab}
            onChange={onTabChange}
            className="h-[35px]"
          />
        </div>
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
          <BlinkTab
            run={node.run}
            contrast={contrast}
            index={blinkIndex}
            onIndexChange={onBlinkIndexChange}
          />
        ) : (
          <ParametersTab key={node.run.id} node={node} isRunning={isRunning} onDelete={onDelete} />
        )}
      </section>
    );
  }
);
Viewer.displayName = "Viewer";
