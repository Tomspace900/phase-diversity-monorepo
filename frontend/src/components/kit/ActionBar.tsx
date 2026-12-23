import React, { useRef, useState } from "react";
import { useOutsideClick } from "@/hooks/useOutsideClick";
import { cn } from "@/lib/utils";
import { ResizeGrip } from "./ResizeHandle";

const MIN_LOG_HEIGHT = 48;
const KEY_STEP = 16;
/** Header and page content kept visible above the log */
const RESERVED_HEIGHT = 356;

const linkClass =
  "shrink-0 cursor-pointer px-5 text-[13px] text-terminal-foreground underline underline-offset-4 hover:text-terminal-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-terminal-accent";

const actionStates = {
  idle: "bg-primary text-primary-foreground cursor-pointer hover:bg-primary-hover",
  running: "bg-running text-primary-foreground cursor-pointer",
  disabled: "bg-terminal-line text-terminal-foreground",
};

export interface ActionBarProps {
  /** The only main action of the page. While running, the caller passes the cancel action. */
  action: {
    title: string;
    subtitle?: string;
    onClick: () => void;
    state?: keyof typeof actionStates;
  };
  /** Next to the action: a PythonCall or a message */
  children?: React.ReactNode;
  /** Replaces the log toggle while an answer is expected, e.g. Cancel next to "Run anyway" */
  dismiss?: { label: string; onClick: () => void };
  log: React.ReactNode;
  /** Name of the log, under the action */
  logTitle?: React.ReactNode;
  logOpen: boolean;
  onLogOpenChange: (open: boolean) => void;
  /** Open whatever logOpen says, until the user hides it */
  logPinned: boolean;
  onLogPinnedChange: (pinned: boolean) => void;
  /** Height of the log alone, in px, without the bar */
  logHeight: number;
  onLogHeightChange: (height: number) => void;
  defaultLogHeight?: number;
  /** Scrolling element of the log */
  logRef?: React.Ref<HTMLDivElement>;
  /** 65 px, 92 for a call on several lines */
  barHeight?: number;
  /** Aligned with the left column of the page */
  actionWidth?: number;
}

/**
 * Black bar at the bottom of a page: main action, Python call, and the log it opens. A click
 * anywhere else closes the log, on every page, unless "Keep open" was chosen.
 */
export const ActionBar: React.FC<ActionBarProps> = ({
  action,
  children,
  dismiss,
  log,
  logTitle,
  logOpen: isOpened,
  onLogOpenChange,
  logPinned,
  onLogPinnedChange,
  logHeight,
  onLogHeightChange,
  defaultLogHeight = 235,
  logRef,
  barHeight = 65,
  actionWidth = 264,
}) => {
  const barRef = useRef<HTMLElement>(null);
  const logOpen = isOpened || logPinned;
  useOutsideClick(barRef, logOpen && !logPinned, () => onLogOpenChange(false));
  const drag = useRef<{ y: number; height: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const maxHeight = () =>
    Math.max(MIN_LOG_HEIGHT, window.innerHeight - barHeight - RESERVED_HEIGHT);
  const state = action.state ?? "idle";

  const hideLog = () => {
    onLogPinnedChange(false);
    onLogOpenChange(false);
  };

  const togglePinned = () => {
    onLogPinnedChange(!logPinned);
    // Released, it closes at the next click elsewhere, not at once
    onLogOpenChange(true);
  };

  const resizeTo = (height: number) => {
    if (height < MIN_LOG_HEIGHT / 2) {
      hideLog();
      return;
    }
    onLogOpenChange(true);
    onLogHeightChange(Math.round(Math.min(maxHeight(), Math.max(MIN_LOG_HEIGHT, height))));
  };

  const currentHeight = () => (logOpen ? Math.min(logHeight, maxHeight()) : 0);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    const height = currentHeight();
    if (e.key === "ArrowUp") resizeTo(Math.max(MIN_LOG_HEIGHT, height + KEY_STEP));
    else if (e.key === "ArrowDown")
      resizeTo(height - KEY_STEP < MIN_LOG_HEIGHT ? 0 : height - KEY_STEP);
    else if (e.key === "Home") resizeTo(0);
    else if (e.key === "End") resizeTo(maxHeight());
    else return;
    e.preventDefault();
  };

  const endDrag = () => {
    drag.current = null;
    setIsDragging(false);
  };

  return (
    <section
      ref={barRef}
      aria-label="Action and log"
      className="bg-terminal text-terminal-foreground relative shrink-0 font-sans text-[13px] leading-[19px] shadow-[0_-1px_0_var(--rule)]"
    >
      <div
        role="separator"
        tabIndex={0}
        aria-orientation="horizontal"
        aria-label="Resize log"
        aria-valuemin={0}
        aria-valuemax={maxHeight()}
        aria-valuenow={currentHeight()}
        title="Drag to resize, double-click to reset"
        data-resize-handle-state={isDragging ? "drag" : undefined}
        className="group/handle absolute inset-x-0 -top-px h-px outline-none"
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { y: e.clientY, height: currentHeight() };
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const moved = drag.current.y - e.clientY;
          if (!isDragging && moved === 0) return;
          setIsDragging(true);
          resizeTo(drag.current.height + moved);
        }}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onDoubleClick={() => resizeTo(defaultLogHeight)}
        onKeyDown={handleKeyDown}
      >
        <ResizeGrip orientation="horizontal" className="bg-primary" />
      </div>

      <div className="flex" style={{ height: barHeight }}>
        <button
          type="button"
          disabled={state === "disabled"}
          onClick={action.onClick}
          style={{ width: actionWidth }}
          className={cn(
            "focus-visible:outline-primary-foreground shrink-0 px-4 text-left focus-visible:outline-2 focus-visible:-outline-offset-4",
            actionStates[state]
          )}
        >
          <span className="font-display block text-[20px] leading-6 font-bold">{action.title}</span>
          {action.subtitle && (
            <span className="block text-[13px] leading-[18px]">{action.subtitle}</span>
          )}
        </button>
        <div className="flex min-w-0 flex-1 items-center-safe overflow-auto px-4">{children}</div>
        {dismiss ? (
          <button type="button" onClick={dismiss.onClick} className={linkClass}>
            {dismiss.label}
          </button>
        ) : (
          <div className="flex shrink-0 flex-col items-start justify-center gap-1">
            <button
              type="button"
              aria-expanded={logOpen}
              onClick={logOpen ? hideLog : () => onLogOpenChange(true)}
              className={linkClass}
            >
              {logOpen ? "Hide log" : "Show log"}
            </button>
            {logOpen && (
              <button
                type="button"
                title={
                  logPinned
                    ? "The log closes again at a click elsewhere"
                    : "The log stays open on every page, until it is hidden"
                }
                onClick={togglePinned}
                className={linkClass}
              >
                {logPinned ? "Auto close" : "Keep open"}
              </button>
            )}
          </div>
        )}
      </div>

      <div
        style={{
          height: logOpen ? logHeight : 0,
          maxHeight: `max(${MIN_LOG_HEIGHT}px, calc(100vh - ${barHeight + RESERVED_HEIGHT}px))`,
        }}
        className={cn(
          "flex overflow-hidden",
          logOpen ? "visible" : "invisible",
          !isDragging &&
            "transition-[height,visibility] duration-200 ease-out motion-reduce:transition-none"
        )}
      >
        <div
          style={{ width: actionWidth }}
          className="border-terminal-line shrink-0 border-t border-r px-4 py-3"
        >
          {logTitle}
        </div>
        <div className="border-terminal-line flex min-w-0 flex-1 border-t py-2">
          <div
            ref={logRef}
            role="log"
            aria-label="Log"
            tabIndex={0}
            className="text-terminal-log focus-visible:outline-terminal-accent flex-1 overflow-auto px-4 font-mono text-[12px] leading-[17px] whitespace-pre focus-visible:outline-2 focus-visible:-outline-offset-2"
          >
            {log}
          </div>
        </div>
      </div>
    </section>
  );
};

export interface PythonCallProps {
  /** e.g. "opt.search_phase", with its arguments as [name, value] */
  name?: string;
  args?: [name: string, value: string][];
  /** Line above the call: a comment or another statement */
  before?: React.ReactNode;
  /** Any other code, instead of a call */
  children?: React.ReactNode;
}

export const PythonCall: React.FC<PythonCallProps> = ({ name, args = [], before, children }) => (
  <div
    className={cn("flex gap-3 font-mono text-[13px] leading-[19px]", !!before && "items-center")}
  >
    <span aria-hidden className="text-terminal-muted">
      &gt;&gt;&gt;
    </span>
    <code className="font-mono whitespace-pre-wrap">
      {before && <span className="block">{before}</span>}
      {name && (
        <>
          {name}(
          {args.map(([arg, value], index) => (
            <React.Fragment key={arg}>
              <span className="whitespace-nowrap">
                <span className="text-terminal-accent">{arg}</span>={value}
                {index < args.length - 1 && ","}
              </span>
              {index < args.length - 1 && " "}
            </React.Fragment>
          ))}
          )
        </>
      )}
      {children}
    </code>
  </div>
);
