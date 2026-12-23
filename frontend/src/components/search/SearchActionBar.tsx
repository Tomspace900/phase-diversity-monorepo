import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
} from "react";
import { ActionBar, PythonCall, StatusTag } from "@/components/kit";
import { useLogs } from "@/contexts/LogsContext";
import type { Outcome } from "@/contexts/SearchContext";
import { useOutsideClick } from "@/hooks/useOutsideClick";
import type { SearchCall } from "@/lib/pythonCall";
import type { RunNode } from "@/lib/runUtils";
import { cn } from "@/lib/utils";

/** Why the run cannot start, and where to fix it */
export interface Blocked {
  subtitle: string;
  /** Replaces the Python call; without it the errors are shown next to the fields */
  message?: string;
  link?: { label: string; onClick: () => void };
}

const terminalLink =
  "cursor-pointer underline underline-offset-4 hover:text-terminal-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terminal-accent";

const LogTitle: React.FC<{ color: string; title: string; detail?: string }> = ({
  color,
  title,
  detail,
}) => (
  <>
    <p className="flex items-center gap-2">
      <span aria-hidden className={cn("size-2.5 shrink-0", color)} />
      {title}
    </p>
    {detail && (
      <p className="text-terminal-muted pl-[18px] font-mono text-[12px] leading-[17px]">{detail}</p>
    )}
  </>
);

interface SearchActionBarProps {
  runNumber: number;
  startText: string;
  isRunning: boolean;
  outcome: Outcome | null;
  blocked: Blocked | null;
  call: SearchCall | null;
  openNode: RunNode | null;
  onRun: () => void;
  onRunAnyway: () => void;
  onCancel: () => void;
  onDismiss: () => void;
  onStartFromSetup: () => void;
  logOpen: boolean;
  onLogOpenChange: (open: boolean) => void;
  logHeight: number;
  onLogHeightChange: (height: number) => void;
  leftWidth: number;
  pageWidth: number;
}

/** A call with many arguments takes more lines than the bar has: 92 px, as in Configure */
const CHARACTER_WIDTH = 7.85;
const barHeightFor = (call: SearchCall | null, width: number): number => {
  if (!call) return 65;
  const length = call.args.reduce((sum, [name, value]) => sum + name.length + value.length + 3, 18);
  return length * CHARACTER_WIDTH > 1.9 * width ? 92 : 65;
};

export const SearchActionBar: React.FC<SearchActionBarProps> = ({
  runNumber,
  startText,
  isRunning,
  outcome,
  blocked,
  call,
  openNode,
  onRun,
  onRunAnyway,
  onCancel,
  onDismiss,
  onStartFromSetup,
  logOpen,
  onLogOpenChange,
  logHeight,
  onLogHeightChange,
  leftWidth,
  pageWidth,
}) => {
  const { capture } = useLogs();
  const live = useSyncExternalStore(capture.subscribe, capture.getLines);
  const barRef = useRef<HTMLElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const closeLog = useCallback(() => onLogOpenChange(false), [onLogOpenChange]);
  useOutsideClick(barRef, logOpen, closeLog);
  const followsEnd = useRef(true);
  const wasRunning = useRef(isRunning);

  const stored = openNode?.run.log;
  const failureText = outcome ? [outcome.title, outcome.message].filter(Boolean).join("\n") : "";
  const lines = isRunning
    ? live
    : outcome
      ? [...outcome.log, ...(outcome.log.length > 0 ? [""] : []), failureText]
      : (stored ?? []);
  const text = lines.join("\n");

  // Running: stay at the end, unless the user scrolled up
  useEffect(() => {
    const element = logRef.current;
    if (!element) return;
    const onScroll = () => {
      followsEnd.current =
        element.scrollHeight - element.scrollTop - element.clientHeight < element.clientHeight / 2;
    };
    element.addEventListener("scroll", onScroll, { passive: true });
    return () => element.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    if (isRunning) followsEnd.current = true;
  }, [isRunning]);

  const openId = openNode?.run.id;
  useLayoutEffect(() => {
    const element = logRef.current;
    if (!element) return;
    const justEnded = wasRunning.current && !isRunning;
    wasRunning.current = isRunning;
    if (isRunning || justEnded || outcome) {
      if (followsEnd.current || outcome) element.scrollTop = element.scrollHeight;
      return;
    }
    // A stored log opens at the beginning of the fit
    const from = text.split("\n").findIndex((line) => line.startsWith("Starting minimisation"));
    const lineHeight = 17;
    element.scrollTop = Math.max(0, from) * lineHeight;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRunning, outcome, openId, isRunning ? live : null]);

  const subtitle = `Run ${runNumber}, ${startText}`;
  const confirm = outcome?.kind === "confirm";
  const action = isRunning
    ? {
        title: "Cancel",
        subtitle: `Run ${runNumber} is running`,
        onClick: onCancel,
        state: "running" as const,
      }
    : blocked
      ? {
          title: "Run analysis",
          subtitle: blocked.subtitle,
          onClick: onRun,
          state: "disabled" as const,
        }
      : {
          title: confirm ? "Run anyway" : "Run analysis",
          subtitle,
          onClick: confirm ? onRunAnyway : onRun,
        };

  const showsMessage = !isRunning && (blocked?.message || outcome);

  return (
    <ActionBar
      action={action}
      actionWidth={leftWidth}
      barHeight={barHeightFor(call, pageWidth - leftWidth - 170)}
      dismiss={confirm && !isRunning ? { label: "Cancel", onClick: onDismiss } : undefined}
      log={
        text ||
        (isRunning
          ? "Waiting for the core…"
          : openNode
            ? "No log stored for this run."
            : "No run selected.")
      }
      logTitle={
        isRunning ? (
          <LogTitle color="bg-running" title={`Log of run ${runNumber}`} detail="running" />
        ) : outcome ? (
          <LogTitle
            color={confirm ? "bg-terminal-muted" : "bg-error"}
            title={outcome.title}
            detail={confirm ? "not started" : undefined}
          />
        ) : openNode ? (
          <LogTitle
            color="bg-success"
            title={`Log of run ${openNode.runNumber}`}
            detail={`done in ${(openNode.run.response.duration_ms / 1000).toFixed(1)} s`}
          />
        ) : (
          <LogTitle color="bg-terminal-muted" title="No run selected" />
        )
      }
      barRef={barRef}
      logRef={logRef}
      logOpen={logOpen}
      onLogOpenChange={onLogOpenChange}
      logHeight={logHeight}
      onLogHeightChange={onLogHeightChange}
    >
      {showsMessage ? (
        <div role="alert" className="py-1">
          {blocked?.message ? (
            <p>
              {blocked.message}{" "}
              {blocked.link && (
                <button type="button" className={terminalLink} onClick={blocked.link.onClick}>
                  {blocked.link.label}
                </button>
              )}
            </p>
          ) : (
            outcome && (
              <>
                <p>
                  {confirm || outcome.kind === "cancelled" ? (
                    <strong className="font-semibold">{outcome.title}</strong>
                  ) : (
                    <StatusTag tone="error">{outcome.title}</StatusTag>
                  )}{" "}
                  {outcome.kind === "basis" && (
                    <button type="button" className={terminalLink} onClick={onStartFromSetup}>
                      Start from the initial setup
                    </button>
                  )}
                </p>
                <p className="text-terminal-log whitespace-pre-line">
                  {/* The core wraps its messages at 80 columns: the log keeps them as they are */}
                  {outcome.message.replace(/([^\n])\n(?!\n)/g, "$1 ")}
                </p>
              </>
            )
          )}
        </div>
      ) : (
        call && (
          <PythonCall
            before={
              <span className={call.before.isComment ? "text-terminal-muted" : undefined}>
                {call.before.text}
              </span>
            }
            name="opt.search_phase"
            args={call.args}
          />
        )
      )}
    </ActionBar>
  );
};
