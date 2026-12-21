import { ArrowDown01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import React, { useState } from "react";
import { CHI2_TOOLTIP, formatChi2 } from "../../lib/runMetrics";
import type { SessionStats as SessionStatsType } from "../../lib/runUtils";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Card, CardContent } from "../ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../ui/collapsible";

interface SessionStatsProps {
  stats: SessionStatsType;
  onClickBestChi2?: (runId: string) => void;
  onClickBestWfe?: (runId: string) => void;
}

export const SessionStats: React.FC<SessionStatsProps> = ({
  stats,
  onClickBestChi2,
  onClickBestWfe,
}) => {
  const [isOpen, setIsOpen] = useState(true);

  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen}>
      <CollapsibleTrigger asChild>
        <Button variant="outline" size="sm" className="w-full justify-between">
          Session Stats
          <HugeiconsIcon
            icon={ArrowDown01Icon}
            className={`h-4 w-4 transition-transform ${isOpen ? "rotate-180" : ""}`}
          />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-2">
        <Card>
          <CardContent className="space-y-2 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">Total Runs:</span>
              <Badge variant="secondary">{stats.totalRuns}</Badge>
            </div>

            {stats.bestWfe && (
              <div
                className="text-muted-foreground hover:bg-muted/50 -m-1 flex cursor-pointer items-center justify-between rounded p-1 text-xs"
                title="Lowest weighted RMS wavefront error without tip, tilt and defocus (click to select the run)"
                onClick={() => stats.bestWfe && onClickBestWfe?.(stats.bestWfe.runId)}
              >
                <span className="text-muted-foreground">Best WFE:</span>
                <span className="text-accent-green font-mono">
                  {stats.bestWfe.value.toFixed(1)} nm
                </span>
              </div>
            )}

            {stats.bestChi2 && (
              <div
                className="text-muted-foreground hover:bg-muted/50 -m-1 flex cursor-pointer items-center justify-between rounded p-1 text-xs"
                title={`Lowest χ² (fit criterion). ${CHI2_TOOLTIP} Click to select the run.`}
                onClick={() => stats.bestChi2 && onClickBestChi2?.(stats.bestChi2.runId)}
                data-testid="best-chi2"
              >
                <span className="text-muted-foreground">Best χ² (fit criterion):</span>
                <span className="text-accent-cyan font-mono">
                  {formatChi2(stats.bestChi2.value)}
                </span>
              </div>
            )}

            {stats.improvementRate !== null && (
              <div
                className="flex items-center justify-between text-xs"
                title="Continued runs whose χ² (fit criterion) is more than 5% lower than their parent run's (runs without χ² or fitted with another weighting are not counted)"
              >
                <span className="text-muted-foreground">Improved continuations:</span>
                <span className="text-accent-purple font-mono">
                  {stats.improvementRate.toFixed(0)}% of {stats.continuedRuns}
                </span>
              </div>
            )}

            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">Avg Duration:</span>
              <span className="text-accent-orange font-mono">{stats.avgDuration.toFixed(1)}s</span>
            </div>
          </CardContent>
        </Card>
      </CollapsibleContent>
    </Collapsible>
  );
};
