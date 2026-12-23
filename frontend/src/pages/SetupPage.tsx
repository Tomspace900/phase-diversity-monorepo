import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ActionBar, EmptyPanel, PixelResizeHandle, PythonCall } from "@/components/kit";
import { OpenSession } from "@/components/OpenSession";
import { FavoritesBar } from "@/components/setup/FavoritesBar";
import { PreviewPanel } from "@/components/setup/PreviewPanel";
import { SetupForm } from "@/components/setup/SetupForm";
import { usePreview } from "@/components/setup/usePreview";
import { useLogs } from "@/contexts/LogsContext";
import { useSearch } from "@/contexts/SearchContext";
import { useSession } from "@/contexts/SessionContext";
import { useSetup } from "@/contexts/SetupContext";
import { MIN_PAGE_WIDTH, usePanelSizes } from "@/hooks/usePanelSizes";
import { setupCall } from "@/lib/pythonCall";
import { checkDefocus, samplingFactor, toCorrect } from "@/lib/setupFields";
import {
  generateDefaultConfig,
  type OpticalConfig,
  type ParsedImages,
  type Session,
} from "@/types/session";

/** `left` is a share of the width until the user drags the line */
const DEFAULT_SIZES = { left: 0, log: 130 };
const LEFT_SHARE = 0.64;
const MIN_LEFT = 640;
const MIN_PREVIEW = 320;

const CHARACTER_WIDTH = 7.85;
const LINE_HEIGHT = 19;
/** Next to the call in the bar: the action, the prompt and the log toggle */
const BESIDE_CALL = 430;

/** The whole call is visible: more lines in a narrow window or with many images */
const barHeightFor = (call: [string, string][], width: number): number => {
  const length = call.reduce((sum, [name, value]) => sum + name.length + value.length + 3, 28);
  const lines = Math.ceil((length * CHARACTER_WIDTH * 1.08) / (width - BESIDE_CALL));
  return Math.min(168, Math.max(92, lines * LINE_HEIGHT + 16));
};

const Setup: React.FC<{ session: Session; images: ParsedImages; config: OpticalConfig }> = ({
  session,
  images,
  config,
}) => {
  const navigate = useNavigate();
  const { check, units } = useSetup();
  const { running } = useSearch();
  const preview = usePreview(session, config);
  const { pageRef, width, sizes, setSize } = usePanelSizes("setup_sizes", DEFAULT_SIZES);
  const [logOpen, setLogOpen] = useState(false);
  const { logPinned, setLogPinned } = useLogs();
  const call = useMemo(() => setupCall(config), [config]);

  const refusedCount = check?.refusedCount ?? 0;
  const maxLeft = width - MIN_PREVIEW;
  const left = Math.min(maxLeft, Math.max(MIN_LEFT, sizes.left || Math.round(width * LEFT_SHARE)));
  const log = preview.failure
    ? [...preview.failure.log, "", preview.failure.title, preview.failure.message]
    : (preview.preview?.log ?? []);

  const subtitle =
    refusedCount > 0
      ? toCorrect(refusedCount)
      : preview.failure
        ? preview.failure.title
        : samplingFactor(config) < 2
          ? "Undersampled, will ask to confirm"
          : checkDefocus(config.defoc_z, units).error
            ? "Same defocus twice"
            : "Setup valid";

  return (
    <div
      ref={pageRef}
      style={{ minWidth: MIN_PAGE_WIDTH }}
      className="flex h-full flex-col overflow-hidden text-[14px] leading-[1.4]"
    >
      <div className="flex min-h-0 flex-1">
        <div style={{ width: left }} className="relative flex shrink-0 flex-col pr-px">
          <FavoritesBar
            config={config}
            imageCount={images.images.length}
            refusedCount={refusedCount}
          />
          <SetupForm
            config={config}
            images={images}
            imagesFixed={session.runs.length > 0 || running?.sessionId === session.id}
          />
          <PixelResizeHandle
            label="Resize setup"
            side="right"
            value={left}
            min={MIN_LEFT}
            max={maxLeft}
            onChange={(value) => setSize("left", value)}
            onReset={() => setSize("left", 0)}
          />
        </div>
        <PreviewPanel {...preview} refusedCount={refusedCount} />
      </div>

      <ActionBar
        action={{
          title: "Go to Search",
          subtitle,
          onClick: () => navigate("/search"),
          state: refusedCount > 0 ? "disabled" : "idle",
        }}
        barHeight={barHeightFor(call, width)}
        log={log.join("\n") || "The core has printed nothing yet."}
        logTitle="Output of the core, preview"
        logOpen={logOpen}
        onLogOpenChange={setLogOpen}
        logPinned={logPinned}
        onLogPinnedChange={setLogPinned}
        logHeight={sizes.log}
        onLogHeightChange={(height) => setSize("log", height)}
        defaultLogHeight={DEFAULT_SIZES.log}
      >
        <PythonCall name="opt = diversity.Opticsetup" args={call} />
      </ActionBar>
    </div>
  );
};

/** A session gets its setup when it is opened here for the first time */
const WithSetup: React.FC<{ session: Session; images: ParsedImages }> = ({ session, images }) => {
  const { updateSessionConfig } = useSession();
  const { currentConfig: config } = session;
  const count = images.images.length;

  useEffect(() => {
    if (!config) void updateSessionConfig(generateDefaultConfig(count));
  }, [config, count, updateSessionConfig]);

  return config ? (
    <Setup key={session.id} session={session} images={images} config={config} />
  ) : (
    <EmptyPanel className="h-full">Loading the setup…</EmptyPanel>
  );
};

const SetupPage: React.FC = () => (
  <OpenSession>{(session, images) => <WithSetup session={session} images={images} />}</OpenSession>
);

export default SetupPage;
