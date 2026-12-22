import React from "react";
import { cn } from "@/lib/utils";

export interface StatusTagProps {
  tone: "success" | "error" | "neutral" | "plain";
  /** Always a word or a number: the colour never says it alone */
  children: React.ReactNode;
  className?: string;
}

const tones = {
  success: "bg-success px-1.5 py-px font-medium text-primary-foreground",
  error: "bg-error px-1.5 py-px font-medium text-error-foreground",
  neutral: "bg-foreground px-1.5 py-px font-medium text-background",
  plain: "font-mono text-muted-foreground",
};

/** Purely presentational: the caller decides what is improved, degraded or not comparable */
export const StatusTag: React.FC<StatusTagProps> = ({ tone, children, className }) => (
  <span className={cn("inline-block text-[12px] whitespace-nowrap", tones[tone], className)}>
    {children}
  </span>
);
