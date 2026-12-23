import React from "react";
import { cn } from "@/lib/utils";
import { focusRing } from "./styles";

export interface CheckboxProps {
  label: React.ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}

export const Checkbox: React.FC<CheckboxProps> = ({ label, checked, onChange, disabled }) => (
  <label
    className={cn(
      "flex min-h-[26px] items-center gap-2.5 text-[13px] leading-[1.4]",
      checked ? "text-foreground" : "text-muted-foreground",
      disabled ? "opacity-45" : "cursor-pointer"
    )}
  >
    <input
      type="checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      disabled={disabled}
      className={cn(
        "border-field checked:border-foreground checked:bg-primary size-3.5 shrink-0 cursor-[inherit] appearance-none border shadow-[inset_0_0_0_2px_var(--background)]",
        focusRing
      )}
    />
    {label}
  </label>
);
