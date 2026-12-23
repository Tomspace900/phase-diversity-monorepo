import type { Data, Layout, PlotHoverEvent } from "plotly.js";
import React, { useEffect, useMemo, useRef, useState } from "react";
import Plot from "react-plotly.js";
import { MapTag } from "@/components/kit";
import { pixelText } from "@/lib/format";
import { scientificPlotConfig } from "@/lib/plotUtils";
import type { DisplayMap } from "@/lib/raster";
import { cn } from "@/lib/utils";

interface PlotAreaProps {
  data: Data[];
  /** From plotUtils: its axes carry the orientation */
  layout: Partial<Layout>;
  label: string;
  /** Text always over the map */
  tag?: string;
  /** Values under the pointer, z[row][col], and how they are written */
  values: DisplayMap;
  valueText: (value: number) => string;
  /** Free space around the map, in px */
  padding?: number;
  className?: string;
}

const CONFIG = { ...scientificPlotConfig, displayModeBar: false, responsive: false };

/** Plotly map that fills its panel: hover values, drag to zoom, double-click to reset */
export const PlotArea: React.FC<PlotAreaProps> = ({
  data,
  layout,
  label,
  tag,
  values,
  valueText,
  padding = 0,
  className,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);

  const [pixel, setPixel] = useState<{ x: number; y: number } | null>(null);
  const value = pixel && values[pixel.y]?.[pixel.x];
  const lines = [
    tag,
    pixel && typeof value === "number" && pixelText(pixel.x, pixel.y, valueText(value)),
  ].filter(Boolean);

  useEffect(() => {
    if (!ref.current) return;
    // Redrawn once the size settles: during a drag or the opening of the log, Plotly would blink
    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      const next = { width: Math.floor(width), height: Math.floor(height) };
      clearTimeout(timer);
      timer = setTimeout(() => setSize(next), 80);
      setSize((current) => current ?? next);
    });
    observer.observe(ref.current);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, []);

  const sizedLayout = useMemo(
    () => ({
      ...layout,
      ...size,
      xaxis: { ...layout.xaxis, ticks: "" as const },
      yaxis: { ...layout.yaxis, ticks: "" as const },
      autosize: false,
      margin: { l: padding, r: padding, t: padding, b: padding },
    }),
    [layout, size, padding]
  );

  return (
    <div
      ref={ref}
      role="img"
      aria-label={label}
      title="Drag to zoom, double-click to reset"
      className={cn("relative min-h-0 flex-1 overflow-hidden", className)}
    >
      {size && size.width > 0 && size.height > 0 && (
        <Plot
          data={data}
          layout={sizedLayout}
          config={CONFIG}
          className="absolute inset-0"
          onHover={({ points: [point] }: Readonly<PlotHoverEvent>) =>
            setPixel({ x: Number(point.x), y: Number(point.y) })
          }
          onUnhover={() => setPixel(null)}
        />
      )}
      {lines.length > 0 && <MapTag>{lines.join("\n")}</MapTag>}
    </div>
  );
};
