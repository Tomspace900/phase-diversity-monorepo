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
import { useSearch } from "@/contexts/SearchContext";
import { useSession } from "@/contexts/SessionContext";
import { MIN_PAGE_WIDTH, usePanelSizes } from "@/hooks/usePanelSizes";
import { addFiles, loadingCode, loadingLog, MIN_IMAGES, removeFile } from "@/lib/dataset";
import { plural } from "@/lib/format";
import { ACCEPTED_FILES, readImageFiles } from "@/lib/readImageFiles";
import { cn } from "@/lib/utils";
import type { Session } from "@/types/session";

const DEFAULT_SIZES = { side: 320, log: 130, logOpen: 0 };
const MIN_SIDE = 260;
const MAX_SIDE = 560;

const isOffline = !!import.meta.env.VITE_NO_BACKEND;

const Upload: React.FC<{ session: Session }> = ({ session }) => {
  const navigate = useNavigate();
  const { updateSessionImages, createSession } = useSession();
  const { running } = useSearch();
  const { pageRef, sizes, setSize } = usePanelSizes("upload_sizes", DEFAULT_SIZES);
  const [isReading, setIsReading] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const isShown = useRef(true);
  useEffect(() => {
    isShown.current = true;
    return () => {
      isShown.current = false;
    };
  }, []);

  const { images: dataset, runs } = session;
  const count = dataset?.images.length ?? 0;
  /** The runs of a session all have the same images: why these can no longer change */
  const fixedBy =
    running?.sessionId === session.id
      ? "a run is being computed with them"
      : runs.length > 0
        ? `${plural(runs.length, "run")} made with them`
        : null;

  const read = async (chosen: File[]) => {
    setIsReading(true);
    setProblems([]);
    const { files, problems: unread } = await readImageFiles(chosen);
    if (!isShown.current) return;
    setIsReading(false);
    const change = addFiles(dataset, files);
    setProblems([...unread, ...change.problems]);
    if ((change.images?.images.length ?? 0) > count) void updateSessionImages(change);
  };

  const choose = () => inputRef.current?.click();
  const isBusy = isReading || isOffline || fixedBy !== null;

  return (
    <div
      ref={pageRef}
      style={{ minWidth: MIN_PAGE_WIDTH }}
      className="flex h-full min-h-[520px] flex-col overflow-hidden text-[14px] leading-[1.4]"
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPTED_FILES}
        aria-label="Image files"
        className="hidden"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          // The same file can be chosen again
          e.target.value = "";
          if (files.length > 0) void read(files);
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
          <TextButton variant="muted" onClick={() => setProblems([])}>
            Close
          </TextButton>
        </div>
      )}

      <DropZone disabled={isBusy} onFiles={(files) => void read(files)} className="min-h-0 flex-1">
        {(isOver) =>
          dataset ? (
            <>
              <section
                aria-label="Images"
                className={cn("min-w-0 flex-1 overflow-y-auto p-6", isOver && "bg-drop")}
              >
                {isReading && (
                  <p role="status" className="pb-4 text-[13px]">
                    Reading the files…
                  </p>
                )}
                <ImageGrid dataset={dataset} />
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
                        setProblems(["The browser refused to store a new session, no space left?"])
                      )
                    }
                    onAdd={choose}
                    onRemove={(id) => {
                      setProblems([]);
                      void updateSessionImages(removeFile(dataset, id));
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
                {isReading ? "Reading the files…" : "Drop your images here"}
              </strong>
              <span>2 images or more, of the same size, FITS (.fits, .fit) or NumPy (.npy)</span>
              {isOffline ? (
                <span className="text-muted-foreground text-[13px]">
                  Not available online: the files are read by the app installed on your machine.
                </span>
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
        logOpen={sizes.logOpen === 1}
        onLogOpenChange={(open) => setSize("logOpen", open ? 1 : 0)}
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
