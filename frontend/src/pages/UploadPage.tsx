import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ActionBar,
  Button,
  EmptyPanel,
  PixelResizeHandle,
  PythonCall,
  TextButton,
} from "@/components/kit";
import { DatasetPanel } from "@/components/upload/DatasetPanel";
import { DropZone } from "@/components/upload/DropZone";
import { ImageGrid } from "@/components/upload/ImageGrid";
import { useLogs } from "@/contexts/LogsContext";
import { useSearch } from "@/contexts/SearchContext";
import { useSession } from "@/contexts/SessionContext";
import { useUpload } from "@/contexts/UploadContext";
import { MIN_PAGE_WIDTH, usePanelSizes } from "@/hooks/usePanelSizes";
import { loadingCode, loadingLog, MIN_IMAGES, removeFile } from "@/lib/dataset";
import { plural } from "@/lib/format";
import { ACCEPTED_FILES } from "@/lib/readImageFiles";
import { cn } from "@/lib/utils";
import type { Session } from "@/types/session";

const DEFAULT_SIZES = { side: 320, log: 130 };
const MIN_SIDE = 260;
const MAX_SIDE = 560;

const isOffline = !!import.meta.env.VITE_NO_BACKEND;
const OFFLINE_TEXT =
  "Not available online: the files are read by the app installed on your machine.";

const Upload: React.FC<{ session: Session }> = ({ session }) => {
  const navigate = useNavigate();
  const { updateSessionImages, createSession } = useSession();
  const { running } = useSearch();
  const { pageRef, sizes, setSize } = usePanelSizes("upload_sizes", DEFAULT_SIZES);
  const [logOpen, setLogOpen] = useState(false);
  const { logPinned, setLogPinned } = useLogs();
  const { upload, read, setProblems } = useUpload();
  const { isReading, problems } = upload;
  const inputRef = useRef<HTMLInputElement>(null);

  const { images: dataset, runs } = session;
  const count = dataset?.images.length ?? 0;
  /** The runs of a session all have the same images: why these can no longer change */
  const fixedBy =
    running?.sessionId === session.id
      ? "a run is being computed with them"
      : runs.length > 0
        ? `${plural(runs.length, "run")} made with them`
        : null;

  const choose = () => inputRef.current?.click();
  const isBusy = isReading || isOffline || fixedBy !== null;

  return (
    <div
      ref={pageRef}
      style={{ minWidth: MIN_PAGE_WIDTH }}
      className="flex h-full flex-col overflow-hidden text-[14px] leading-[1.4]"
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPTED_FILES}
        aria-label="Files"
        className="hidden"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          // The same file can be chosen again
          e.target.value = "";
          if (files.length > 0) void read(session.id, files);
        }}
      />

      {problems.length > 0 && (
        <div
          role="alert"
          className="border-rule flex shrink-0 items-start gap-5 border-b px-6 py-3 text-[13px]"
        >
          <ul className="text-error min-w-0 flex-1 space-y-1">
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
          <TextButton variant="muted" onClick={() => setProblems(session.id, [])}>
            Close
          </TextButton>
        </div>
      )}

      <DropZone
        disabled={isBusy}
        onFiles={(files) => void read(session.id, files)}
        className="min-h-0 flex-1"
      >
        {(isOver) =>
          dataset ? (
            <>
              <section
                aria-label="Images"
                className={cn("flex min-w-0 flex-1 flex-col", isOver && "bg-drop")}
              >
                <div className="min-h-0 flex-1 overflow-y-auto p-6">
                  <ImageGrid dataset={dataset}>
                    {fixedBy === null && (
                      <div
                        className={cn(
                          "flex aspect-square flex-col items-center justify-center gap-3 p-6 text-center",
                          !isOver && "bg-muted"
                        )}
                      >
                        <strong
                          role="status"
                          className="font-display text-[26px] leading-8 font-medium tracking-[-0.02em]"
                        >
                          {isReading ? "Reading the files…" : "Drop more files here"}
                        </strong>
                        <span className="text-[13px]">
                          {isOffline
                            ? OFFLINE_TEXT
                            : `Images of ${dataset.stats.shape[1]} × ${dataset.stats.shape[2]} px, as the others, FITS (.fits, .fit) or NumPy (.npy)`}
                        </span>
                        {!isOffline && (
                          <Button onClick={choose} disabled={isBusy} className="mt-2">
                            Choose files
                          </Button>
                        )}
                      </div>
                    )}
                  </ImageGrid>
                </div>
              </section>
              <aside
                aria-label="Dataset"
                style={{ width: sizes.side }}
                className="relative shrink-0"
              >
                <div className="h-full overflow-y-auto p-6">
                  <DatasetPanel
                    dataset={dataset}
                    disabled={isBusy}
                    fixedBy={fixedBy}
                    onNewSession={() =>
                      createSession().catch(() =>
                        setProblems(session.id, [
                          "The browser refused to store a new session, no space left?",
                        ])
                      )
                    }
                    onRemove={(id) => {
                      setProblems(session.id, []);
                      void updateSessionImages(session.id, (images) =>
                        images ? removeFile(images, id) : { images, kept: [], problems: [] }
                      );
                    }}
                  />
                </div>
                <PixelResizeHandle
                  label="Resize dataset"
                  side="left"
                  value={sizes.side}
                  min={MIN_SIDE}
                  max={MAX_SIDE}
                  onChange={(value) => setSize("side", value)}
                  onReset={() => setSize("side", DEFAULT_SIZES.side)}
                />
              </aside>
            </>
          ) : (
            <div
              className={cn(
                "flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center",
                isOver ? "bg-drop" : "bg-muted"
              )}
            >
              <strong className="font-display text-[42px] leading-[48px] font-medium tracking-[-0.02em]">
                {isReading ? "Reading the files…" : "Drop your files here"}
              </strong>
              <span>2 images or more, of the same size, FITS (.fits, .fit) or NumPy (.npy)</span>
              {isOffline ? (
                <span className="text-muted-foreground text-[13px]">{OFFLINE_TEXT}</span>
              ) : (
                <Button onClick={choose} disabled={isBusy} className="mt-3">
                  Choose files
                </Button>
              )}
            </div>
          )
        }
      </DropZone>

      <ActionBar
        action={{
          title: "Go to Configure",
          subtitle:
            count >= MIN_IMAGES
              ? `${count} images loaded`
              : count === 1
                ? "1 image loaded, 2 needed at least"
                : "2 images needed at least",
          onClick: () => navigate("/setup"),
          state: count >= MIN_IMAGES ? "idle" : "disabled",
        }}
        log={dataset ? loadingLog(dataset).join("\n") : "No image loaded."}
        logTitle="Images read"
        logOpen={logOpen}
        onLogOpenChange={setLogOpen}
        logPinned={logPinned}
        onLogPinnedChange={setLogPinned}
        logHeight={sizes.log}
        onLogHeightChange={(height) => setSize("log", height)}
        defaultLogHeight={DEFAULT_SIZES.log}
      >
        <PythonCall>
          {dataset ? (
            `img = np.array([${loadingCode(dataset).join(", ")}])`
          ) : (
            <span className="text-terminal-muted"># no image loaded</span>
          )}
        </PythonCall>
      </ActionBar>
    </div>
  );
};

const UploadPage: React.FC = () => {
  const navigate = useNavigate();
  const { currentSession, isLoading } = useSession();

  useEffect(() => {
    if (!isLoading && !currentSession) navigate("/");
  }, [currentSession, isLoading, navigate]);

  return isLoading || !currentSession ? (
    <EmptyPanel className="h-full">Loading the session…</EmptyPanel>
  ) : (
    <Upload key={currentSession.id} session={currentSession} />
  );
};

export default UploadPage;
