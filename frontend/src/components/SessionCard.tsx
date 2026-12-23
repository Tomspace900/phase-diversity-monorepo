import React, { useMemo, useState } from "react";
import { TextButton } from "@/components/kit";
import { focusRing } from "@/components/kit/styles";
import { MapCanvas } from "@/components/maps/MapCanvas";
import { MIN_IMAGES } from "@/lib/dataset";
import { chi2Text, compact, plural } from "@/lib/format";
import { CHI2_TOOLTIP, chi2Unit } from "@/lib/runMetrics";
import { SessionLockedError } from "@/lib/sessionLock";
import { unpackArray } from "@/lib/storedArrays";
import { cn } from "@/lib/utils";
import type { SessionSummary, Thumbnail } from "@/types/session";

const ThumbnailMap: React.FC<{
  thumbnail: Thumbnail;
  colors: "grey" | "diverging";
  label: string;
  className: string;
}> = ({ thumbnail, colors, label, className }) => {
  const z = useMemo(() => unpackArray<number[][]>(thumbnail), [thumbnail]);
  return (
    <MapCanvas
      z={z}
      range={thumbnail.range}
      colors={colors}
      contrast={colors === "grey" ? 0.5 : 1}
      label={label}
      className={cn("object-contain", className)}
    />
  );
};

const Tag: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="bg-image text-image-foreground absolute top-2.5 left-2.5 px-1.5 py-0.5 text-[12px]">
    {children}
  </span>
);

const DATE: Intl.DateTimeFormatOptions = {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
};

/** Where the work on this session stopped */
const nextStep = ({ imageCount, runCount }: SessionSummary): { path: string; verb: string } =>
  imageCount < MIN_IMAGES
    ? { path: "/upload", verb: "Continue to Upload" }
    : runCount === 0
      ? { path: "/setup", verb: "Continue to Configure" }
      : { path: "/search", verb: "Open" };

interface SessionCardProps {
  session: SessionSummary;
  /** Number of its run being computed */
  runningRun: number | null;
  isOpening: boolean;
  onOpen: (path: string) => void;
  onDelete: () => Promise<void>;
}

export const SessionCard: React.FC<SessionCardProps> = ({
  session,
  runningRun,
  isOpening,
  onOpen,
  onDelete,
}) => {
  const [isAsking, setIsAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { name, imageCount, runCount, chi2, isSnrWeighted, observed, phase, updated_at } = session;
  const { path, verb } = nextStep(session);
  const open = () => onOpen(path);

  const content = [
    imageCount === 0 ? "No images" : plural(imageCount, "image"),
    ...(runCount > 0 ? [plural(runCount, "run")] : imageCount > 0 ? ["no run"] : []),
    ...(runningRun ? [`run ${runningRun} is running`] : []),
  ].join(", ");

  return (
    <article className="min-w-0">
      <button
        type="button"
        onClick={open}
        aria-label={`${verb}, ${name}`}
        className={cn(
          "bg-muted hover:outline-primary flex w-full cursor-pointer hover:outline-2",
          focusRing
        )}
      >
        <span className="bg-image relative flex aspect-square w-1/2 items-center justify-center text-[13px]">
          {observed ? (
            <>
              <ThumbnailMap
                thumbnail={observed}
                colors="grey"
                label="First observed image"
                className="size-full"
              />
              <Tag>Observed</Tag>
            </>
          ) : (
            <span className="text-image-foreground">No images</span>
          )}
        </span>
        <span className="text-muted-foreground relative flex aspect-square w-1/2 items-center justify-center text-[13px]">
          {phase ? (
            <>
              <ThumbnailMap
                thumbnail={phase}
                colors="diverging"
                label={`Phase of the last run, scale ±${compact(phase.range[1])} nm`}
                className="size-[84%]"
              />
              <Tag>Phase, last run</Tag>
            </>
          ) : runCount > 0 ? (
            "Phase not fitted"
          ) : (
            "No run yet"
          )}
        </span>
      </button>

      <div className="font-display flex items-baseline justify-between gap-4 pt-3 text-[22px] leading-[1.4]">
        <h3 className="truncate font-bold" title={name}>
          {name}
        </h3>
        {chi2 !== null && (
          <span title={`Last run. ${CHI2_TOOLTIP}`} className="font-medium whitespace-nowrap">
            {chi2Text(chi2)}
            <span className="text-[14px]"> {chi2Unit(isSnrWeighted)}, last run</span>
          </span>
        )}
      </div>
      <div className="text-muted-foreground flex justify-between gap-4 pt-0.5 text-[13px]">
        <span>{content}</span>
        <time dateTime={updated_at} title="Last change">
          {new Date(updated_at).toLocaleString("en-GB", DATE)}
        </time>
      </div>
      <div className="flex items-center gap-5 pt-2.5 text-[13px]">
        {isOpening ? (
          <span role="status">Opening…</span>
        ) : (
          <TextButton onClick={open} className="font-semibold">
            {verb}
          </TextButton>
        )}
        <span className="flex-1" />
        {isAsking ? (
          <>
            <span className="text-error font-semibold">{error ?? "Delete for good?"}</span>
            <TextButton
              onClick={() =>
                void onDelete().catch((reason) =>
                  setError(
                    reason instanceof SessionLockedError
                      ? "Not deleted: open in another tab"
                      : "Not deleted: the browser refused"
                  )
                )
              }
            >
              Delete
            </TextButton>
            <TextButton
              onClick={() => {
                setIsAsking(false);
                setError(null);
              }}
            >
              Keep
            </TextButton>
          </>
        ) : (
          <TextButton
            variant="muted"
            onClick={() => setIsAsking(true)}
            aria-label={`Delete ${name}`}
          >
            Delete
          </TextButton>
        )}
      </div>
    </article>
  );
};
