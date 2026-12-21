import React, { useEffect, useMemo, useState } from "react";
import {
  applyFFTShift,
  createBasicSquareLayout,
  scientificPlotConfig,
  DIVERGING_COLORSCALE,
  symmetricRange,
} from "../../lib/plotUtils";
import type { AnalysisRun } from "../../types/session";
import { SquarePlot } from "../common";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { Slider } from "../ui/slider";
import { Switch } from "../ui/switch";
import { Button } from "../ui/button";
import { Label } from "../ui/label";

interface ImageComparisonGridProps {
  run: AnalysisRun;
}

export const ImageComparisonGrid: React.FC<ImageComparisonGridProps> = ({ run }) => {
  const { origin_images, model_images, image_differences, background, optax_pixels, defoc_z } =
    run.response.results;

  const [alpha, setAlpha] = useState(0.5);
  const [blinkMode, setBlinkMode] = useState(false);
  const [blinkImage, setBlinkImage] = useState(0);
  const [blinkShowsModel, setBlinkShowsModel] = useState(false);

  // Blink: alternate observed <-> model of the selected image every 500 ms
  useEffect(() => {
    if (!blinkMode) return;
    setBlinkShowsModel(false);
    const interval = setInterval(() => setBlinkShowsModel((prev) => !prev), 500);
    return () => clearInterval(interval);
  }, [blinkMode]);

  // origin="lower", as in diversity.visualize_images() (see plotUtils display convention)
  const baseLayout = useMemo(() => createBasicSquareLayout(), []);

  const plotConfig = useMemo(
    () => ({
      ...scientificPlotConfig,
      displayModeBar: false,
    }),
    []
  );

  // range: fixed colour scale (blink shares one between observed and model), else autoscale
  const heatmapData = (z: number[][], range?: [number, number]) => ({
    z,
    type: "heatmap" as const,
    colorscale: "Greys",
    showscale: false,
    ...(range ? { zmin: range[0], zmax: range[1], zauto: false } : {}),
    hovertemplate: "x: %{x}<br>y: %{y}<br>Value: %{z:.2f}<extra></extra>",
  });

  // Residuals: diverging colormap centred on 0 (white), symmetric range
  const diffData = (z: number[][]) => {
    const [zmin, zmax] = symmetricRange(z);
    return {
      z,
      type: "heatmap" as const,
      colorscale: DIVERGING_COLORSCALE,
      zmin,
      zmax,
      showscale: false,
      hovertemplate: "x: %{x}<br>y: %{y}<br>Residual: %{z:.2f}<extra></extra>",
    };
  };

  // Calculate per-image metrics
  const calculateImageRMS = (diff: number[][]) => {
    let sumSquared = 0;
    let count = 0;
    diff.forEach((row) =>
      row.forEach((val) => {
        sumSquared += val * val;
        count++;
      })
    );
    return Math.sqrt(sumSquared / count);
  };

  const calculatePeakDiff = (diff: number[][]) => {
    let max = 0;
    diff.forEach((row) =>
      row.forEach((val) => {
        const abs = Math.abs(val);
        if (abs > max) max = abs;
      })
    );
    return max;
  };

  // Observed / model of image idx as displayed: background removed, xsoft contrast (alpha),
  // FFT-shifted and transposed like diversity.visualize_images()
  const displayed = (images: number[][][], idx: number) =>
    applyFFTShift(
      images[idx].map((row) => row.map((val) => val - background[idx])),
      alpha
    );

  const layoutFor = (idx: number) => ({
    ...baseLayout,
    annotations: [
      {
        x: optax_pixels.x[idx],
        y: optax_pixels.y[idx],
        text: "+",
        showarrow: false,
        font: { size: 20, color: "red" },
        xref: "x" as const,
        yref: "y" as const,
      },
    ],
  });

  const residualStats = (idx: number) => (
    <div className="text-muted-foreground mt-2 grid grid-cols-2 gap-2 text-xs">
      <div title="RMS of observed − model over the whole image">
        RMS: {calculateImageRMS(image_differences[idx]).toFixed(2)} ADU
      </div>
      <div title="Largest |observed − model| in the image">
        Peak: {calculatePeakDiff(image_differences[idx]).toFixed(2)} ADU
      </div>
    </div>
  );

  // Modulo: the selected run may have fewer images than the previous one
  const blinkIdx = origin_images.length > 0 ? blinkImage % origin_images.length : 0;

  const renderBlink = () => {
    const observed = displayed(origin_images, blinkIdx);
    const model = displayed(model_images, blinkIdx);
    // One colour scale for both, so that the blink shows real differences
    let lo = Infinity;
    let hi = -Infinity;
    for (const img of [observed, model])
      for (const row of img)
        for (const v of row) {
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
    const range: [number, number] = [lo, hi];
    return (
      <div className="grid grid-cols-2 gap-4">
        <Card data-testid="blink-panel" data-showing={blinkShowsModel ? "model" : "observed"}>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">
              {blinkShowsModel ? "Retrieved PSF (model)" : "Input PSF (observed)"} {blinkIdx + 1}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <SquarePlot
              data={[heatmapData(blinkShowsModel ? model : observed, range)]}
              layout={layoutFor(blinkIdx)}
              config={plotConfig}
            />
            <div className="text-muted-foreground mt-2 text-center text-xs">
              Defocus: {(defoc_z[blinkIdx] * 1000).toFixed(2)} mm · same grey scale for observed and
              model
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Diff {blinkIdx + 1}</CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <SquarePlot
              data={[diffData(applyFFTShift(image_differences[blinkIdx], 1.0))]}
              layout={layoutFor(blinkIdx)}
              config={plotConfig}
            />
            {residualStats(blinkIdx)}
          </CardContent>
        </Card>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="bg-muted/30 space-y-3 rounded p-4">
        <div>
          <p className="text-sm">
            <strong>Image Comparison</strong> - Observed vs Model vs Difference
          </p>
          <p className="text-muted-foreground mt-1 text-xs">
            FFT-shifted with optical axis overlay (red cross). Difference = observed − model: blue
            &lt; 0 &lt; red, symmetric scale.
          </p>
        </div>

        <div className="flex items-center gap-4">
          <label className="text-sm font-medium whitespace-nowrap">
            Contrast (α = {alpha.toFixed(2)})
          </label>
          <Slider
            value={[alpha]}
            onValueChange={(value) => setAlpha(Math.max(0.01, value[0]))}
            min={0.01}
            max={1}
            step={0.01}
            className="flex-1"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Switch id="blink-mode" checked={blinkMode} onCheckedChange={setBlinkMode} />
          <Label htmlFor="blink-mode" className="cursor-pointer text-sm">
            Blink observed ↔ model (500 ms)
          </Label>
          {blinkMode && origin_images.length > 1 && (
            <div className="ml-2 flex flex-wrap gap-1" role="group" aria-label="Image to blink">
              {origin_images.map((_, idx) => (
                <Button
                  key={idx}
                  size="sm"
                  variant={idx === blinkIdx ? "default" : "outline"}
                  onClick={() => setBlinkImage(idx)}
                  title={`Defocus ${(defoc_z[idx] * 1000).toFixed(2)} mm`}
                >
                  Image {idx + 1}
                </Button>
              ))}
            </div>
          )}
        </div>
      </div>

      {blinkMode ? (
        renderBlink()
      ) : (
        <div className="grid grid-cols-3 gap-4">
          <div className="text-center font-semibold">Observed</div>
          <div className="text-center font-semibold">Model</div>
          <div className="text-center font-semibold">Difference</div>

          {origin_images.map((_, idx) => (
            <React.Fragment key={idx}>
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm">Input PSF {idx + 1}</CardTitle>
                </CardHeader>
                <CardContent className="p-4 pt-0">
                  <SquarePlot
                    data={[heatmapData(displayed(origin_images, idx))]}
                    layout={layoutFor(idx)}
                    config={plotConfig}
                  />
                  <div className="text-muted-foreground mt-2 text-center text-xs">
                    Defocus: {(defoc_z[idx] * 1000).toFixed(2)} mm
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm">Retrieved PSF {idx + 1}</CardTitle>
                </CardHeader>
                <CardContent className="p-4 pt-0">
                  <SquarePlot
                    data={[heatmapData(displayed(model_images, idx))]}
                    layout={layoutFor(idx)}
                    config={plotConfig}
                  />
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm">Diff {idx + 1}</CardTitle>
                </CardHeader>
                <CardContent className="p-4 pt-0">
                  <SquarePlot
                    data={[diffData(applyFFTShift(image_differences[idx], 1.0))]}
                    layout={layoutFor(idx)}
                    config={plotConfig}
                  />
                  {residualStats(idx)}
                </CardContent>
              </Card>
            </React.Fragment>
          ))}
        </div>
      )}
    </div>
  );
};
