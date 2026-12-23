import React from "react";
import { cn } from "@/lib/utils";

export interface ColorbarProps {
  /** Accessible name, e.g. "Phase, nm" */
  label: string;
  /** Plotly-style stops, e.g. DIVERGING_COLORSCALE of lib/plotUtils */
  colorscale: [position: number, color: string][];
  /** Evenly spread from left to right, unit included, e.g. ["−200", "0", "+200 nm"] */
  ticks: string[];
  className?: string;
}

export const Colorbar: React.FC<ColorbarProps> = ({ label, colorscale, ticks, className }) => (
  <div
    role="img"
    aria-label={`${label}: ${ticks.filter(Boolean).join(", ")}`}
    className={cn("flex flex-col gap-1", className)}
  >
    <div
      className="border-border h-2.5 border"
      style={{
        background: `linear-gradient(to right, ${colorscale
          .map(([position, color]) => `${color} ${position * 100}%`)
          .join(", ")})`,
      }}
    />
    <div className="text-muted-foreground flex justify-between font-mono text-[11px] leading-[14px]">
      {ticks.map((tick, index) => (
        <span key={index}>{tick}</span>
      ))}
    </div>
  </div>
);

/** What is written over a map, always in its top left corner: one text per line */
export const MapTag: React.FC<React.HTMLAttributes<HTMLSpanElement>> = ({
  className,
  ...props
}) => (
  <span
    className={cn(
      "bg-image text-image-foreground pointer-events-none absolute top-2 left-2 px-1.5 py-0.5 text-left font-mono text-[12px] leading-4 whitespace-pre",
      className
    )}
    {...props}
  />
);

export interface MapFrameProps {
  label?: string;
  /** image: observed or model image, edge to edge on black; map: pupil map, with a margin */
  kind: "image" | "map";
  /** Fills the frame: an <img>, a canvas or a plot */
  children: React.ReactNode;
  className?: string;
}

/** Square frame. Orientation and scales belong to the content (lib/plotUtils). */
export const MapFrame: React.FC<MapFrameProps> = ({ label, kind, children, className }) => (
  <figure
    className={cn(
      "relative flex aspect-square items-center justify-center overflow-hidden",
      kind === "image" ? "bg-image" : "bg-muted",
      className
    )}
  >
    <div className={cn("relative", kind === "image" ? "size-full" : "size-[84%]")}>{children}</div>
    {label && (
      <figcaption>
        <MapTag>{label}</MapTag>
      </figcaption>
    )}
  </figure>
);
