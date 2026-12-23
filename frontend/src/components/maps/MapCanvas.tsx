import React, { useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { DIVERGING_COLORSCALE } from "@/lib/plotUtils";
import { colorTable, GREY_COLORSCALE, paintMap, type DisplayMap } from "@/lib/raster";

const COLORS = {
  diverging: colorTable(DIVERGING_COLORSCALE),
  grey: colorTable(GREY_COLORSCALE),
};

interface MapCanvasProps {
  /** Prepared by plotUtils (row 0 at the bottom of the screen) */
  z: DisplayMap;
  range: [number, number];
  colors: keyof typeof COLORS;
  contrast?: number;
  label: string;
  className?: string;
}

/** A small map, one canvas pixel per value, never smoothed. For hover values and zoom: PlotArea. */
export const MapCanvas = React.memo<MapCanvasProps>(
  ({ z, range: [low, high], colors, contrast = 1, label, className }) => {
    const ref = useRef<HTMLCanvasElement>(null);

    useLayoutEffect(() => {
      const canvas = ref.current;
      const context = canvas?.getContext("2d");
      if (!canvas || !context || !z.length) return;
      const { width, height, data } = paintMap(z, [low, high], COLORS[colors], contrast);
      canvas.width = width;
      canvas.height = height;
      context.putImageData(new ImageData(data, width, height), 0, 0);
    }, [z, low, high, colors, contrast]);

    return (
      <canvas
        ref={ref}
        role="img"
        aria-label={label}
        className={cn("block w-full [image-rendering:pixelated]", className)}
      />
    );
  }
);
MapCanvas.displayName = "MapCanvas";
