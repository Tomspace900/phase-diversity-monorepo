import React from "react";
import { PanelResizeHandle } from "react-resizable-panels";
import { cn } from "@/lib/utils";

/**
 * Grip centred on a line, 11 px wide to the pointer: a short bar at rest, the full violet line on
 * hover, drag and keyboard focus. The parent is the separator: it carries `group/handle` and
 * `data-resize-handle-state`.
 */
export const ResizeGrip: React.FC<{
  orientation: "vertical" | "horizontal";
  className?: string;
}> = ({ orientation, className }) => (
  <span
    className={cn(
      "absolute z-10 flex touch-none items-center justify-center",
      orientation === "vertical"
        ? "-inset-x-[5px] inset-y-0 cursor-col-resize"
        : "inset-x-0 -inset-y-[5px] cursor-row-resize"
    )}
  >
    <span
      className={cn(
        "bg-foreground",
        "group-hover/handle:bg-primary group-focus-visible/handle:bg-primary group-data-[resize-handle-state=drag]/handle:bg-primary",
        orientation === "vertical"
          ? "h-8 w-[5px] group-hover/handle:h-full group-hover/handle:w-[3px] group-focus-visible/handle:h-full group-focus-visible/handle:w-[3px] group-data-[resize-handle-state=drag]/handle:h-full group-data-[resize-handle-state=drag]/handle:w-[3px]"
          : "h-[5px] w-8 group-hover/handle:h-[3px] group-hover/handle:w-full group-focus-visible/handle:h-[3px] group-focus-visible/handle:w-full group-data-[resize-handle-state=drag]/handle:h-[3px] group-data-[resize-handle-state=drag]/handle:w-full",
        className
      )}
    />
  </span>
);

export interface ResizeHandleProps {
  label: string;
  /** Same as the direction of the PanelGroup */
  direction: "horizontal" | "vertical";
  /** Double-click: put the default layout back, e.g. groupRef.current?.setLayout([20, 80]) */
  onReset: () => void;
}

/** Handle of `react-resizable-panels`, drawn on the main line between two panels */
export const ResizeHandle: React.FC<ResizeHandleProps> = ({ label, direction, onReset }) => (
  <PanelResizeHandle
    aria-label={label}
    title="Drag to resize, double-click to reset"
    onDoubleClick={onReset}
    hitAreaMargins={{ coarse: 12, fine: 5 }}
    className={cn(
      "group/handle bg-rule relative shrink-0 outline-none",
      direction === "horizontal" ? "w-px" : "h-px"
    )}
  >
    <ResizeGrip orientation={direction === "horizontal" ? "vertical" : "horizontal"} />
  </PanelResizeHandle>
);
