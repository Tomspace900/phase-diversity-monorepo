import React from "react";
import { cn } from "@/lib/utils";

export interface PanelHeaderProps {
  title: React.ReactNode;
  /** Right side: a link, a stepper */
  children?: React.ReactNode;
  /** Secondary line under the title */
  bordered?: boolean;
  className?: string;
}

export const PanelHeader: React.FC<PanelHeaderProps> = ({
  title,
  children,
  bordered = false,
  className,
}) => (
  <div
    className={cn(
      "flex h-9 shrink-0 items-center justify-between gap-4 px-4 text-[13px]",
      bordered && "border-border border-b",
      className
    )}
  >
    <h2 className="font-semibold">{title}</h2>
    {children}
  </div>
);

export interface KeyValueProps {
  label: React.ReactNode;
  value: React.ReactNode;
  unit?: string;
  /** A StatusTag, before the value */
  tag?: React.ReactNode;
  /** lg: main figures of a panel */
  size?: "sm" | "lg";
  className?: string;
}

export const KeyValue: React.FC<KeyValueProps> = ({
  label,
  value,
  unit,
  tag,
  size = "sm",
  className,
}) => (
  <div
    className={cn(
      "flex items-center gap-3 text-[13px] leading-[1.4]",
      size === "lg" ? "min-h-9" : "min-h-7",
      className
    )}
  >
    <span className="flex-1">{label}</span>
    {tag}
    <span
      className={cn(
        "text-right whitespace-nowrap",
        size === "lg" ? "font-display text-[20px] font-medium" : "font-mono"
      )}
    >
      {value}
      {unit && <span className="text-[13px]"> {unit}</span>}
    </span>
  </div>
);

export interface EmptyPanelProps {
  children: React.ReactNode;
  className?: string;
}

export const EmptyPanel: React.FC<EmptyPanelProps> = ({ children, className }) => (
  <div
    className={cn(
      "bg-muted text-foreground flex min-h-24 items-center justify-center px-8 text-center text-[13px]",
      className
    )}
  >
    {children}
  </div>
);
