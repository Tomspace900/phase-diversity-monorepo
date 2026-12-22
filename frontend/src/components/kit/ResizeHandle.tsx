import React, { useRef, useState } from "react";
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

export interface PixelResizeHandleProps {
  label: string;
  /** Width of the panel, in px */
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  onReset: () => void;
  /** Side of the panel that carries the line: dragging away from the panel widens it */
  side: "left" | "right";
}

const KEY_STEP = 16;

/** Main line on one side of a panel whose width is in px. The panel must be `relative`. */
export const PixelResizeHandle: React.FC<PixelResizeHandleProps> = ({
  label,
  value,
  min,
  max,
  onChange,
  onReset,
  side,
}) => {
  const drag = useRef<{ x: number; value: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const sign = side === "right" ? 1 : -1;

  const resizeTo = (next: number) => onChange(Math.round(Math.min(max, Math.max(min, next))));

  const endDrag = () => {
    drag.current = null;
    setIsDragging(false);
  };

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      title="Drag to resize, double-click to reset"
      data-resize-handle-state={isDragging ? "drag" : undefined}
      className={cn(
        "group/handle bg-rule absolute inset-y-0 z-20 w-px outline-none",
        side === "right" ? "right-0" : "left-0"
      )}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, value };
      }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        const moved = e.clientX - drag.current.x;
        if (!isDragging && moved === 0) return;
        setIsDragging(true);
        resizeTo(drag.current.value + sign * moved);
      }}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onDoubleClick={onReset}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") resizeTo(value - sign * KEY_STEP);
        else if (e.key === "ArrowRight") resizeTo(value + sign * KEY_STEP);
        else if (e.key === "Home") resizeTo(min);
        else if (e.key === "End") resizeTo(max);
        else return;
        e.preventDefault();
      }}
    >
      <ResizeGrip orientation="vertical" />
    </div>
  );
};
