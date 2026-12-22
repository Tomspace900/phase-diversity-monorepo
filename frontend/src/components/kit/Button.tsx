import React from "react";
import { cn } from "@/lib/utils";
import { focusRing } from "./styles";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "outline";
}

const variants = {
  primary:
    "h-11 bg-primary px-6 text-[14px] text-primary-foreground hover:bg-primary-hover disabled:bg-muted disabled:text-muted-foreground",
  outline:
    "h-9 border border-rule px-4 text-[13px] text-foreground hover:bg-muted disabled:border-disabled disabled:bg-transparent disabled:text-disabled",
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = "primary", type = "button", className, ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        "inline-flex cursor-pointer items-center justify-center font-semibold whitespace-nowrap disabled:cursor-default",
        focusRing,
        variants[variant],
        className
      )}
      {...props}
    />
  )
);
