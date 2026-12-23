import React, { useId } from "react";
import { cn } from "@/lib/utils";
import { focusRing, focusRingInset } from "./styles";

export interface FieldProps extends Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange"
> {
  label: React.ReactNode;
  /** Raw text, so that "1e-5" or an empty value can be typed: the caller parses it */
  value: string;
  onChange: (value: string) => void;
  /** The unit column is kept, empty, without a unit; false removes it */
  unit?: string | false;
  error?: string;
  slider?: { min: number; max: number; step: number };
  /** Of the text input, e.g. another width */
  inputClassName?: string;
}

/** One line of settings: label, optional slider, right-aligned value, unit */
export const Field: React.FC<FieldProps> = ({
  label,
  value,
  onChange,
  unit,
  error,
  slider,
  disabled,
  className,
  inputClassName,
  ...props
}) => {
  const id = useId();
  const number = Number(value);

  return (
    <div
      className={cn(
        "flex min-h-8 items-center gap-2 text-[13px] leading-[1.4]",
        disabled && "opacity-45",
        className
      )}
    >
      <label id={`${id}-label`} htmlFor={id} className="flex-1 whitespace-nowrap">
        {label}
      </label>
      {error && (
        <span
          id={`${id}-error`}
          className={cn(
            "text-error min-w-0 text-right text-[12px]",
            // The slider gives way
            slider && "shrink-0"
          )}
        >
          {error}
        </span>
      )}
      {slider && (
        <input
          type="range"
          aria-labelledby={`${id}-label`}
          min={slider.min}
          max={slider.max}
          step={slider.step}
          value={value.trim() !== "" && Number.isFinite(number) ? number : slider.min}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          className={cn("range-square w-[130px] min-w-10 cursor-pointer", focusRing)}
        />
      )}
      <input
        {...props}
        id={id}
        type="text"
        autoComplete="off"
        spellCheck={false}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={cn(
          "placeholder:text-muted-foreground h-6 w-[72px] shrink-0 border-b bg-transparent text-right font-mono placeholder:opacity-100",
          focusRing,
          slider && "w-12",
          error ? "border-error text-error" : "border-field text-foreground",
          inputClassName
        )}
      />
      {unit !== false && (
        <span className="text-muted-foreground w-[30px] shrink-0 font-mono text-[12px]">
          {unit}
        </span>
      )}
    </div>
  );
};

export interface SelectFieldProps extends Omit<
  React.SelectHTMLAttributes<HTMLSelectElement>,
  "value" | "onChange"
> {
  label: React.ReactNode;
  options: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
  /** Of the select, e.g. another width */
  selectClassName?: string;
}

export const SelectField: React.FC<SelectFieldProps> = ({
  label,
  options,
  value,
  onChange,
  disabled,
  className,
  selectClassName,
  ...props
}) => {
  const id = useId();

  return (
    <div
      className={cn(
        "flex min-h-8 items-center justify-between gap-2 text-[13px] leading-[1.4]",
        disabled && "opacity-45",
        className
      )}
    >
      <label htmlFor={id}>{label}</label>
      <select
        {...props}
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        className={cn(
          "border-field bg-background text-foreground h-6 w-28 cursor-pointer border-b font-medium disabled:cursor-default",
          focusRingInset,
          selectClassName
        )}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
};
