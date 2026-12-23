import React from "react";
import { cn } from "@/lib/utils";
import { focusRing } from "./styles";

export interface StepperProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  disabled?: boolean;
  /** Only the buttons and the value, e.g. on the right of a PanelHeader */
  hideLabel?: boolean;
}

const stepClass = cn(
  "bg-muted text-foreground hover:bg-border disabled:text-disabled disabled:hover:bg-muted h-6 w-[26px] cursor-pointer disabled:cursor-default",
  focusRing
);

export const Stepper: React.FC<StepperProps> = ({
  label,
  value,
  onChange,
  min = 0,
  max = Infinity,
  disabled,
  hideLabel,
}) => (
  <div
    role="group"
    aria-label={label}
    className="flex min-h-8 items-center justify-between gap-2 text-[13px] leading-[1.4]"
  >
    {!hideLabel && <span className={cn(disabled && "opacity-45")}>{label}</span>}
    <span className="flex items-center gap-1">
      <button
        type="button"
        aria-label={`${label}: one less`}
        disabled={disabled || value <= min}
        onClick={() => onChange(value - 1)}
        className={stepClass}
      >
        −
      </button>
      <output className={cn("w-6 text-center font-mono", disabled && "opacity-45")}>{value}</output>
      <button
        type="button"
        aria-label={`${label}: one more`}
        disabled={disabled || value >= max}
        onClick={() => onChange(value + 1)}
        className={stepClass}
      >
        +
      </button>
    </span>
  </div>
);
