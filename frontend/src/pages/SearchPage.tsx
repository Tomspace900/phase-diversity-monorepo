import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { EmptyPanel, PixelResizeHandle } from "@/components/kit";
import { OpenSession } from "@/components/OpenSession";
import { CompareView } from "@/components/search/CompareView";
import { ImagesPanel } from "@/components/search/ImagesPanel";
import { ModesPanel } from "@/components/search/ModesPanel";
import { NewRunPanel } from "@/components/search/NewRunPanel";
import { RunBand, type SearchView } from "@/components/search/RunBand";
import { SearchActionBar, type Blocked } from "@/components/search/SearchActionBar";
import type { ScaleMode } from "@/components/search/scale";
import { TreeView } from "@/components/search/TreeView";
import { SETUP_CELL_WIDTH, useRunColumns, VISIBLE_RUNS } from "@/components/search/useRunColumns";
import { Viewer, type ViewerTab } from "@/components/search/Viewer";
import { useLogs } from "@/contexts/LogsContext";
import { useSearch, type Launch } from "@/contexts/SearchContext";
import { useSession } from "@/contexts/SessionContext";
import { useSetup } from "@/contexts/SetupContext";
import { MIN_PAGE_WIDTH, usePanelSizes } from "@/hooks/usePanelSizes";
import { hasPupilChanged } from "@/lib/configUtils";
import { basisSizeOf, checkNewRun, formOfRun, type PixelCounter } from "@/lib/newRun";
import { searchCall } from "@/lib/pythonCall";
import { checkStart, startNotice } from "@/lib/runStart";
import { buildRunNodes, descendantsOf, openAfterDelete, type RunNode } from "@/lib/runUtils";
import { DEFAULT_SIZES, fitSizes, MIN_SIZES } from "@/lib/searchLayout";
import type { ParsedImages, Session } from "@/types/session";

const countPixels = (images: number[][][]): PixelCounter => {
  let max = -Infinity;
  let total = 0;
  for (const image of images)
    for (const row of image) {
      total += row.length;
      for (const v of row) if (v > max) max = v;
    }
  return {
    max,
    total,
    above: (limit) => {
      let count = 0;
      for (const image of images)
        for (const row of image) for (const v of row) if (v > limit) count++;
      return count;
    },
  };
};

const Search: React.FC<{ session: Session; images: ParsedImages }> = ({ session, images }) => {
  const navigate = useNavigate();
  const search = useSearch();
  const refusedCount = useSetup().check?.refusedCount ?? 0;
  const { openRun, openRunById, form, updateForm, outcome, running, start } = search;
  const { isAnswering } = useLogs();
  const panels = usePanelSizes("search_sizes", DEFAULT_SIZES);
  const { pageRef, width, setSize } = panels;
  const sizes = fitSizes(panels.sizes, width);
  const [view, setView] = useState<SearchView>("detail");
  const [tab, setTab] = useState<ViewerTab>("phase");
  const [blinkIndex, setBlinkIndex] = useState(0);
  const [scale, setScale] = useState<ScaleMode>("all");
  const [contrast, setContrast] = useState(0.5);

  const { markRun, deleteRuns } = useSession();
  const { runs, marks, currentConfig: config, lastPreview } = session;
  const nodes = useMemo(() => buildRunNodes(runs, marks), [runs, marks]);
  const openNode = nodes.find((node) => node.run.id === openRun?.id) ?? null;

  const isRunning = running?.sessionId === session.id;
  // The new run is numbered when it starts, and does not change with the run displayed meanwhile
  const startNode = isRunning
    ? (nodes.find((node) => node.run.id === running.startRunId) ?? null)
    : openNode;
  const runNumber = isRunning ? running.runNumber : session.next_run_number;

  // Of the run being computed, whatever the run displayed meanwhile
  const shownForm = useMemo(
    () =>
      isRunning ? { ...formOfRun(running), modes: String(running.flags.nb_modes ?? "") } : form,
    [isRunning, running, form]
  );

  const pixels = useMemo(() => countPixels(images.images), [images]);
  const previewInfo = lastPreview?.preview.config_info;
  const previewIsCurrent =
    !!lastPreview &&
    !!config &&
    lastPreview.config.basis === config.basis &&
    !hasPupilChanged(lastPreview.config, config);
  const check = useMemo(
    () =>
      checkNewRun(shownForm, {
        start: startNode && { run: startNode.run, runNumber: startNode.runNumber },
        config,
        basisSize: config ? basisSizeOf(config, previewInfo) : undefined,
        previewInfo: previewIsCurrent ? previewInfo : undefined,
        pixels,
      }),
    [shownForm, startNode, config, previewInfo, previewIsCurrent, pixels]
  );
  const notice = useMemo(
    () =>
      startNode && config
        ? startNotice(checkStart(startNode, config), startNode.runNumber, runNumber)
        : null,
    [startNode, config, runNumber]
  );

  const flags = isRunning ? running.flags : check.flags;
  const call = useMemo(
    () =>
      searchCall(flags, {
        runNumber: startNode?.runNumber ?? null,
        runModes: startNode?.run.response.results.phase.length,
        modeCount: check.modeCount,
      }),
    [flags, startNode, check.modeCount]
  );

  const errorCount = Object.keys(check.errors).length;
  const blocked: Blocked | null = import.meta.env.VITE_NO_BACKEND
    ? {
        subtitle: "Not available online",
        message: "This online copy cannot compute.",
      }
    : !isAnswering
      ? {
          subtitle: "phase-diversity-app is stopped",
          message:
            "phase-diversity-app does not answer: no run can start. Start it again in the terminal, this page will notice.",
        }
      : running && !isRunning
        ? {
            subtitle: "Another session is running",
            message: "A run of another session is being computed.",
            link: { label: "Cancel it", onClick: search.cancel },
          }
        : !config
          ? {
              subtitle: "No setup",
              message: "The optical setup is not configured yet.",
              link: { label: "Go to Configure", onClick: () => navigate("/setup") },
            }
          : refusedCount > 0
            ? {
                subtitle: "Setup to correct",
                message: "A value typed in Configure is not valid.",
                link: { label: "Go to Configure", onClick: () => navigate("/setup") },
              }
            : shownForm.fitted.length === 0
              ? {
                  subtitle: "Nothing to fit",
                  message: "Choose at least one fitted parameter.",
                }
              : errorCount > 0
                ? { subtitle: `${errorCount} value${errorCount > 1 ? "s" : ""} to correct` }
                : null;

  // A failure or a confirmation is about the setup it was sent with
  const currentOutcome = outcome?.launch.config === config ? outcome : null;

  // "Run anyway" sends the same run again, even if another one was opened meanwhile
  const actionStart =
    currentOutcome?.kind === "confirm"
      ? (nodes.find((node) => node.run.id === currentOutcome.launch.startRunId) ?? null)
      : startNode;

  const launch: Launch = {
    sessionId: session.id,
    runNumber,
    startRunId: startNode?.run.id ?? null,
    flags: check.flags,
    config,
  };

  const columnWidth = (width - sizes.left) / VISIBLE_RUNS;
  const columns = useRunColumns(
    nodes.length,
    columnWidth,
    view === "compare" ? 0 : SETUP_CELL_WIDTH
  );
  const { reveal } = columns;
  const openIndex = openNode ? openNode.index : -1;
  const openId = openNode?.run.id ?? null;
  useEffect(() => {
    reveal(openIndex);
    // Only when another run is opened, not on each scroll or resize
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId]);

  const openDetail = useCallback(
    (id: string) => {
      openRunById(id);
      setView("detail");
    },
    [openRunById]
  );

  const openInBlink = useCallback((index: number) => {
    setBlinkIndex(index);
    setTab("blink");
  }, []);

  const deleteRun = useCallback(
    (node: RunNode) => {
      const next = openAfterDelete(nodes, node, openNode);
      deleteRuns([node, ...descendantsOf(node)].map(({ run }) => run.id));
      if (next !== openNode) openRunById(next?.run.id ?? null);
    },
    [nodes, openNode, deleteRuns, openRunById]
  );

  const leftHandle = (
    <PixelResizeHandle
      label="Resize left column"
      side="right"
      value={sizes.left}
      min={MIN_SIZES.left}
      max={sizes.max.left}
      onChange={(value) => setSize("left", value)}
      onReset={() => setSize("left", DEFAULT_SIZES.left)}
    />
  );

  return (
    <div
      ref={pageRef}
      style={{ minWidth: MIN_PAGE_WIDTH }}
      className="flex h-full flex-col overflow-hidden text-[14px] leading-[1.4]"
    >
      <RunBand
        images={images}
        config={config}
        nodes={nodes}
        openId={openId}
        onOpen={openRunById}
        onMark={markRun}
        view={view}
        onViewChange={setView}
        leftWidth={sizes.left}
        columnWidth={columnWidth}
        columns={columns}
      />

      {view === "detail" ? (
        <div className="flex min-h-0 flex-1">
          <div style={{ width: sizes.left }} className="relative flex shrink-0 flex-col">
            <NewRunPanel
              start={startNode}
              notice={notice}
              onStartFromSetup={() => openRunById(null)}
              form={shownForm}
              onFormChange={updateForm}
              check={check}
              runNumber={runNumber}
              isRunning={isRunning}
            />
            {leftHandle}
          </div>
          <Viewer
            node={openNode}
            runCount={nodes.length}
            nextRunNumber={runNumber}
            isRunning={isRunning}
            tab={tab}
            onTabChange={setTab}
            contrast={contrast}
            blinkIndex={blinkIndex}
            onBlinkIndexChange={setBlinkIndex}
            onDelete={deleteRun}
          />
          <div style={{ width: sizes.modes }} className="relative flex shrink-0 flex-col pl-px">
            <ModesPanel run={openNode?.run ?? null} />
            <PixelResizeHandle
              label="Resize modes"
              side="left"
              value={sizes.modes}
              min={MIN_SIZES.modes}
              max={sizes.max.modes}
              onChange={(value) => setSize("modes", value)}
              onReset={() => setSize("modes", DEFAULT_SIZES.modes)}
            />
          </div>
          <div style={{ width: sizes.images }} className="relative flex shrink-0 flex-col pl-px">
            <ImagesPanel
              run={openNode?.run ?? null}
              images={images}
              config={config}
              contrast={contrast}
              onContrastChange={setContrast}
              onOpenImage={openInBlink}
            />
            <PixelResizeHandle
              label="Resize images"
              side="left"
              value={sizes.images}
              min={MIN_SIZES.images}
              max={sizes.max.images}
              onChange={(value) => setSize("images", value)}
              onReset={() => setSize("images", DEFAULT_SIZES.images)}
            />
          </div>
        </div>
      ) : nodes.length === 0 ? (
        <EmptyPanel className="flex-1">
          <p>No run yet. {view === "compare" ? "Compare" : "Tree"} shows the runs side by side.</p>
        </EmptyPanel>
      ) : view === "compare" ? (
        <CompareView
          nodes={nodes}
          leftWidth={sizes.left}
          columnWidth={columnWidth}
          columns={columns}
          scale={scale}
          onScaleChange={setScale}
          onOpenDetail={openDetail}
          leftHandle={leftHandle}
        />
      ) : (
        <TreeView
          nodes={nodes}
          openId={openId}
          leftWidth={sizes.left}
          boardWidth={width - sizes.left}
          scale={scale}
          onScaleChange={setScale}
          onOpen={openRunById}
          onOpenDetail={openDetail}
          leftHandle={leftHandle}
        />
      )}

      <SearchActionBar
        runNumber={runNumber}
        startText={actionStart ? `from run ${actionStart.runNumber}` : "from initial setup"}
        isRunning={isRunning}
        outcome={currentOutcome}
        blocked={blocked}
        call={call}
        openNode={openNode}
        onRun={() => void start(launch)}
        onRunAnyway={() => currentOutcome && void start(currentOutcome.launch, true)}
        onCancel={search.cancel}
        onDismiss={search.dismissOutcome}
        onStartFromSetup={() => openRunById(null)}
        logOpen={search.logOpen}
        onLogOpenChange={search.setLogOpen}
        logHeight={sizes.log}
        onLogHeightChange={(height) => setSize("log", height)}
        leftWidth={sizes.left}
        pageWidth={width}
      />
    </div>
  );
};

const SearchPage: React.FC = () => (
  <OpenSession>
    {(session, images) => <Search key={session.id} session={session} images={images} />}
  </OpenSession>
);

export default SearchPage;
