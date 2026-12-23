import { cn } from "@/lib/utils";
import { focusRingInset } from "./styles";

export interface SegmentedProps<T extends string> {
  /** Accessible name of the group */
  label: string;
  options: { value: T; label: React.ReactNode; disabled?: boolean }[];
  value: T;
  onChange: (value: T) => void;
  /** Outer line; false when the group fills a panel that already has its lines */
  bordered?: boolean;
  className?: string;
}

/** Tabs, view switch or exclusive choice. Height: 34 px, or set one with className. */
export const Segmented = <T extends string>({
  label,
  options,
  value,
  onChange,
  bordered = true,
  className,
}: SegmentedProps<T>) => (
  <div
    role="group"
    aria-label={label}
    className={cn("box-content flex h-[34px]", bordered && "border-border border", className)}
  >
    {options.map((option) => (
      <button
        key={option.value}
        type="button"
        aria-pressed={option.value === value}
        disabled={option.disabled}
        onClick={() => onChange(option.value)}
        className={cn(
          "flex-1 cursor-pointer px-2 text-[13px] font-medium whitespace-nowrap disabled:cursor-default",
          focusRingInset,
          option.value === value
            ? "bg-foreground text-background focus-visible:outline-background disabled:bg-disabled focus-visible:-outline-offset-4"
            : "text-foreground hover:bg-muted disabled:text-disabled disabled:hover:bg-transparent"
        )}
      >
        {option.label}
      </button>
    ))}
  </div>
);
