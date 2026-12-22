import React from "react";
import { cn } from "@/lib/utils";
import { focusRing } from "./styles";

export interface TextButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** muted: secondary action (Cancel, Remove); danger: deletion */
  variant?: "default" | "muted" | "danger";
}

const variants = {
  default: "text-foreground hover:text-ring",
  muted: "text-muted-foreground hover:text-ring",
  danger: "font-semibold text-error",
};

export const TextButton = React.forwardRef<HTMLButtonElement, TextButtonProps>(
  ({ variant = "default", type = "button", className, ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        "disabled:text-disabled cursor-pointer text-[13px] whitespace-nowrap underline underline-offset-4 disabled:cursor-default",
        focusRing,
        variants[variant],
        className
      )}
      {...props}
    />
  )
);
