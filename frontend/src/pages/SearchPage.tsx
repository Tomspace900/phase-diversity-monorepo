import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { EmptyPanel, PixelResizeHandle, StatusTag } from "@/components/kit";
import { focusRing } from "@/components/kit/styles";
import { CompareView } from "@/components/search/CompareView";
import { ImagesPanel } from "@/components/search/ImagesPanel";
import { ModesPanel } from "@/components/search/ModesPanel";
import { NewRunPanel } from "@/components/search/NewRunPanel";
import { RunBand, type SearchView } from "@/components/search/RunBand";
import { SearchActionBar, type Blocked } from "@/components/search/SearchActionBar";
import type { ScaleMode } from "@/components/search/scale";
import { TreeView } from "@/components/search/TreeView";
import { useRunColumns, VISIBLE_RUNS } from "@/components/search/useRunColumns";
import { Viewer, type ViewerTab } from "@/components/search/Viewer";
import { useSearch, type Launch } from "@/contexts/SearchContext";
import { useSession } from "@/contexts/SessionContext";
import { hasPupilChanged } from "@/lib/configUtils";
import { basisSizeOf, checkNewRun, type PixelCounter } from "@/lib/newRun";
import { searchCall } from "@/lib/pythonCall";
import { checkStart } from "@/lib/runStart";
import { buildRunNodes } from "@/lib/runUtils";
import {
  DEFAULT_SIZES,
  fitSizes,
  loadSizes,
  MIN_PAGE_WIDTH,
  MIN_SIZES,
  saveSizes,
  type SearchSizes,
} from "@/lib/searchLayout";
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

/** Width of the page and sizes of its panels, remembered in the browser */
const useSizes = () => {
  const pageRef = useRef<HTMLDivElement>(null);
  const [sizes, setSizes] = useState<SearchSizes>(loadSizes);
  const [width, setWidth] = useState(() => Math.max(MIN_PAGE_WIDTH, window.innerWidth));

  useEffect(() => {
    if (!pageRef.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(pageRef.current);
    return () => observer.disconnect();
  }, []);

  const setSize = useCallback(
    (key: keyof SearchSizes, value: number) =>
      setSizes((current) => {
        const next = { ...current, [key]: value };
        return next;
      }),
    []
  );
  useEffect(() => saveSizes(sizes), [sizes]);

  return { pageRef, width, sizes: fitSizes(sizes, width), setSize };
};

const Search: React.FC<{ session: Session; images: ParsedImages }> = ({ session, images }) => {
  const navigate = useNavigate();
  const search = useSearch();
  const { isUnsaved } = useSession();
  const { openRun, openRunById, form, updateForm, outcome, running, start } = search;
  const { pageRef, width, sizes, setSize } = useSizes();
  const [view, setView] = useState<SearchView>("detail");
  const [tab, setTab] = useState<ViewerTab>("phase");
  const [scale, setScale] = useState<ScaleMode>("all");
  const [contrast, setContrast] = useState(0.5);

  const { runs, currentConfig: config, lastPreview } = session;
  const imageCount = images.images.length;
  const nodes = useMemo(() => buildRunNodes(runs), [runs]);
  const latest = nodes[nodes.length - 1] ?? null;
  const openNode =
    openRun.kind === "initial"
      ? null
      : openRun.kind === "run"
        ? (nodes.find((node) => node.run.id === openRun.id) ?? latest)
        : latest;

  const isRunning = running?.sessionId === session.id;
  // The new run is numbered when it starts, and does not change with the run displayed meanwhile
  const startNode = isRunning
    ? (nodes.find((node) => node.run.id === running.startRunId) ?? null)
    : openNode;
  const runNumber = isRunning ? running.runNumber : nodes.length + 1;

  const pixels = useMemo(() => countPixels(images.images), [images]);
  const previewInfo = lastPreview?.preview.config_info;
  const previewIsCurrent =
    !!lastPreview &&
    !!config &&
    lastPreview.config.basis === config.basis &&
    !hasPupilChanged(lastPreview.config, config);
  const check = useMemo(
    () =>
      checkNewRun(form, {
        start: startNode && { run: startNode.run, runNumber: startNode.runNumber },
        config,
        basisSize: config ? basisSizeOf(config, previewInfo) : undefined,
        previewInfo: previewIsCurrent ? previewInfo : undefined,
        pixels,
      }),
    [form, startNode, config, previewInfo, previewIsCurrent, pixels]
  );
  const startCheck = useMemo(
    () => (startNode && config ? checkStart(runs, startNode.run, config, imageCount) : null),
    [runs, startNode, config, imageCount]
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
        message: "This online copy has no server to compute.",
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
        : startCheck && startCheck.imageCount !== null
          ? {
              subtitle: "Choose another start",
              message: `Run ${startNode?.runNumber} was fitted on another number of images.`,
            }
          : form.fitted.length === 0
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
  const columns = useRunColumns(nodes.length, columnWidth);
  const { reveal } = columns;
  const openIndex = openNode ? openNode.runNumber - 1 : null;
  const openId = openNode?.run.id ?? null;
  useEffect(() => {
    if (openIndex !== null) reveal(openIndex);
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
      className="flex h-full min-h-[520px] flex-col overflow-hidden text-[14px] leading-[1.4]"
    >
      <RunBand
        images={images}
        config={config}
        nodes={nodes}
        openId={openId}
        onOpen={openRunById}
        view={view}
        onViewChange={setView}
        leftWidth={sizes.left}
        columnWidth={columnWidth}
        columns={columns}
      />

      {isUnsaved && (
        <p
          role="alert"
          className="border-rule flex shrink-0 items-center gap-3 border-b px-4 py-1.5 text-[13px]"
        >
          <StatusTag tone="error">Session not saved</StatusTag>
          <span>
            The browser refused to store the last changes, probably for lack of space: they will be
            lost when this page is closed. Export the runs to keep (Parameters), or delete some.
          </span>
        </p>
      )}

      {view === "detail" ? (
        <div className="flex min-h-0 flex-1">
          <div style={{ width: sizes.left }} className="relative flex shrink-0 flex-col">
            <NewRunPanel
              nodes={nodes}
              start={startNode}
              openId={openId}
              startCheck={startCheck}
              imageCount={imageCount}
              onOpen={openRunById}
              form={form}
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
          startId={startNode?.run.id ?? null}
          nextRunNumber={runNumber}
          leftWidth={sizes.left}
          columnWidth={columnWidth}
          columns={columns}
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

const SearchPage: React.FC = () => {
  const navigate = useNavigate();
  const { currentSession, isLoading } = useSession();

  useEffect(() => {
    if (!isLoading && !currentSession) navigate("/");
  }, [currentSession, isLoading, navigate]);

  if (isLoading || !currentSession)
    return <EmptyPanel className="h-full">Loading the session…</EmptyPanel>;

  if (!currentSession.images?.images.length)
    return (
      <EmptyPanel className="h-full">
        <p>
          This session has no images.{" "}
          <Link to="/upload" className={`underline underline-offset-4 ${focusRing}`}>
            Go to Upload
          </Link>
        </p>
      </EmptyPanel>
    );

  return <Search key={currentSession.id} session={currentSession} images={currentSession.images} />;
};

export default SearchPage;
