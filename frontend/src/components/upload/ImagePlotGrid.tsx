import React, { useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { ScrollArea } from "../ui/scroll-area";
import { SquarePlot } from "../common";
import { createBasicSquareLayout, toDisplay } from "../../lib/plotUtils";

interface ImageInfo {
  source_file: string;
  source_hdu_index: number;
}

interface ImagePlotGridProps {
  images: number[][][]; // 3D array [N, H, W]
  imageInfo: ImageInfo[];
}

export const ImagePlotGrid: React.FC<ImagePlotGridProps> = ({ images, imageInfo }) => {
  const baseLayout = useMemo(() => createBasicSquareLayout(), []);

  // Raw image A[i][j] shown as diversity.py does: imshow(A.T, origin="lower") (x = axis 0 = xc)
  const heatmapData = (image: number[][]) => ({
    z: toDisplay(image),
    type: "heatmap" as const,
    colorscale: "Greys",
    showscale: false,
    hovertemplate: "x: %{x}<br>y: %{y}<br>Value: %{z:.2f}<extra></extra>",
  });

  return (
    <ScrollArea className="h-full">
      <div className="grid grid-cols-2 gap-4 p-1 lg:grid-cols-3">
        {images.map((image, idx) => {
          const info = imageInfo[idx];
          return (
            <Card key={idx}>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Image {idx + 1}</CardTitle>
              </CardHeader>
              <CardContent>
                <SquarePlot data={[heatmapData(image)]} layout={baseLayout} />
                <div className="text-muted-foreground mt-2 text-center text-xs">
                  <p className="truncate font-mono">{info.source_file}</p>
                  {info.source_hdu_index > 0 && <p>HDU {info.source_hdu_index}</p>}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </ScrollArea>
  );
};
