import { useEffect, useState } from "react";
import { previewConfig } from "@/api";
import { useLogs } from "@/contexts/LogsContext";
import { useSearch } from "@/contexts/SearchContext";
import { useSession } from "@/contexts/SessionContext";
import { previewKey } from "@/lib/configUtils";
import { describePreviewFailure } from "@/lib/failure";
import type { CachedPreview, OpticalConfig, Session } from "@/types/session";

const DELAY_MS = 500;

interface PreviewFailure {
  title: string;
  message: string;
  log: string[];
}

export interface PreviewState {
  /** Last one computed, maybe for another setup: see status */
  preview: CachedPreview | null;
  /** current: `preview` is the one of the setup. run: a run is computed, the preview waits */
  status: "current" | "computing" | "run" | "failed" | "offline";
  failure: PreviewFailure | null;
  retry: () => void;
}

/** Preview made by the core, refreshed by itself after each change that matters to it */
export const usePreview = (session: Session, config: OpticalConfig): PreviewState => {
  const { updateSessionPreview } = useSession();
  const { previewCapture } = useLogs();
  const isRunning = useSearch().running !== null;
  const [failed, setFailed] = useState<{ request: string; failure: PreviewFailure } | null>(null);

  const { id, lastPreview: preview } = session;
  const images = session.images?.images;
  const key = previewKey(config);
  const isCurrent = preview !== null && previewKey(preview.config) === key;
  const request = `${id} ${images?.length} ${key}`;
  const failure = failed?.request === request ? failed.failure : null;
  const isOffline = !!import.meta.env.VITE_NO_BACKEND;
  const isNeeded = !isCurrent && !failure && !isOffline && !isRunning;

  useEffect(() => {
    if (!isNeeded || !images) return;
    const controller = new AbortController();
    const { signal } = controller;

    const compute = async () => {
      previewCapture.start();
      try {
        const result = await previewConfig({ images, config }, signal);
        const log = await previewCapture.finish();
        if (!signal.aborted) await updateSessionPreview(id, { preview: result, config, log });
      } catch (error) {
        if (signal.aborted) return;
        const log = await previewCapture.finish();
        if (!signal.aborted)
          setFailed({ request, failure: { ...describePreviewFailure(error), log } });
      }
    };
    const timer = setTimeout(() => void compute(), DELAY_MS);

    // Another setup, session or page: the backend stops the computation when the request is closed
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // `request` stands for the config and the images: the defocus does not change the preview
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isNeeded, request]);

  return {
    preview,
    status: isCurrent
      ? "current"
      : isOffline
        ? "offline"
        : failure
          ? "failed"
          : isRunning
            ? "run"
            : "computing",
    failure: isCurrent ? null : failure,
    retry: () => setFailed(null),
  };
};
