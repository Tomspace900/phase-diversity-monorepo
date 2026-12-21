import { Clock04Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import React, { useMemo, useState } from "react";
import { useSession } from "../../contexts/SessionContext";
import {
  buildRunTree,
  calculateSessionStats,
  EMPTY_RUN_FILTERS,
  filterRuns,
  flattenRunTree,
  type RunFilters as RunFiltersType,
  type RunSortKey,
  type RunSortOrder,
} from "../../lib/runUtils";
import type { AnalysisRun } from "../../types/session";
import { ConfirmDialog, EmptyState } from "../common";
import { CardHeader, CardTitle } from "../ui/card";
import { ScrollArea } from "../ui/scroll-area";
import { RunCard } from "./RunCard";
import { RunFilters } from "./RunFilters";
import { SessionStats } from "./SessionStats";

interface RunsHistoryPanelProps {
  runs: AnalysisRun[];
  selectedRunId: string | null;
  onSelectRun: (id: string | null) => void;
}

export const RunsHistoryPanel: React.FC<RunsHistoryPanelProps> = ({
  runs,
  selectedRunId,
  onSelectRun,
}) => {
  const { continueFromRun, deleteRun } = useSession();

  // Delete dialog state
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [runToDelete, setRunToDelete] = useState<string | null>(null);

  // Filter and sort state
  const [filters, setFilters] = useState<RunFiltersType>(EMPTY_RUN_FILTERS);
  const [sortKey, setSortKey] = useState<RunSortKey>("time");
  const [sortOrder, setSortOrder] = useState<RunSortOrder>("desc");

  // "Continued from" hierarchy; siblings sorted, children kept under their parent
  const runTree = useMemo(() => buildRunTree(runs), [runs]);
  const sortedNodes = useMemo(
    () => filterRuns(flattenRunTree(runTree, sortKey, sortOrder), filters),
    [runTree, sortKey, sortOrder, filters]
  );
  // No explicit selection: the page shows the latest run, highlight it (and its actions)
  const effectiveSelectedId = selectedRunId ?? runs[runs.length - 1]?.id ?? null;

  // Calculate stats
  const sessionStats = useMemo(() => calculateSessionStats(runs), [runs]);

  // Handlers
  const handleDeleteRun = (runId: string) => {
    setRunToDelete(runId);
    setIsDeleteDialogOpen(true);
  };

  const confirmDelete = async () => {
    if (runToDelete) {
      await deleteRun(runToDelete);
      setRunToDelete(null);
    }
  };

  const handleSortChange = (key: RunSortKey, order: RunSortOrder) => {
    setSortKey(key);
    setSortOrder(order);
  };

  if (runs.length === 0) {
    return (
      <div className="flex h-full flex-1 items-center justify-center p-4">
        <EmptyState
          icon={<HugeiconsIcon icon={Clock04Icon} className="text-muted-foreground/50 h-16 w-16" />}
          title="No runs yet"
          description="Run your first analysis to see history"
          accentColor="pink"
        />
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <CardHeader className="pb-3">
        <CardTitle className="text-lg">Runs History</CardTitle>
      </CardHeader>

      <div className="space-y-2 px-4">
        <SessionStats
          stats={sessionStats}
          onClickBestChi2={(runId) => onSelectRun(runId)}
          onClickBestWfe={(runId) => onSelectRun(runId)}
        />
        <RunFilters
          filters={filters}
          onFiltersChange={setFilters}
          sortKey={sortKey}
          sortOrder={sortOrder}
          onSortChange={handleSortChange}
        />
      </div>

      <ScrollArea className="flex-1 px-4">
        <div className="space-y-3 py-4">
          {sortedNodes.length === 0 && (
            <p className="text-muted-foreground py-4 text-center text-xs">
              No run matches the filters.
            </p>
          )}
          {sortedNodes.map((node) => {
            const isSelected = effectiveSelectedId === node.run.id;
            return (
              <RunCard
                key={node.run.id}
                node={node}
                runNumber={node.runNumber}
                isSelected={isSelected}
                onSelect={() => onSelectRun(isSelected ? null : node.run.id)}
                onContinue={async () => await continueFromRun(node.run.id)}
                onDelete={() => handleDeleteRun(node.run.id)}
              />
            );
          })}
        </div>
      </ScrollArea>

      <ConfirmDialog
        open={isDeleteDialogOpen}
        onOpenChange={setIsDeleteDialogOpen}
        title="Delete Run?"
        description="Are you sure you want to delete this analysis run? This action cannot be undone."
        confirmLabel="Delete"
        onConfirm={confirmDelete}
        variant="destructive"
      />
    </div>
  );
};
