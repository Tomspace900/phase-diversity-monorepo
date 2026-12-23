import React, { useMemo, useState } from "react";
import { MapTag } from "@/components/kit";
import { MapCanvas } from "@/components/maps/MapCanvas";
import { filesOf, sourceText } from "@/lib/dataset";
import { adu, pixelText } from "@/lib/format";
import { toDisplay } from "@/lib/plotUtils";
import { pixelAt, type PixelValue } from "@/lib/raster";
import { greyRange } from "@/lib/runMaps";
import type { ParsedImages } from "@/types/session";

/** Coordinates and value of the pixel under the pointer */
const PixelReadout: React.FC<{ z: number[][] }> = ({ z }) => {
  const [pixel, setPixel] = useState<PixelValue | null>(null);
  return (
    <div
      className="absolute inset-0 cursor-crosshair"
      onPointerMove={(e) => {
        const { left, top, width, height } = e.currentTarget.getBoundingClientRect();
        setPixel(pixelAt(z, { left: e.clientX - left, top: e.clientY - top }, { width, height }));
      }}
      onPointerLeave={() => setPixel(null)}
    >
      {pixel && <MapTag>{pixelText(pixel.x, pixel.y, `${adu(pixel.value)} ADU`)}</MapTag>}
    </div>
  );
};

const Image: React.FC<{ image: number[][]; index: number; source: string }> = React.memo(
  ({ image, index, source }) => {
    const z = useMemo(() => toDisplay(image), [image]);
    return (
      <figure className="min-w-0">
        <div className="bg-image relative aspect-square">
          <MapCanvas
            z={z}
            range={greyRange([image])}
            colors="grey"
            contrast={0.5}
            label={`Image ${index + 1}, ${source}`}
            className="size-full object-contain"
          />
          <PixelReadout z={z} />
        </div>
        <figcaption className="flex justify-between gap-4 pt-2 text-[13px]">
          <strong className="font-semibold whitespace-nowrap">Image {index + 1}</strong>
          <span className="text-muted-foreground truncate" title={source}>
            {source}
          </span>
        </figcaption>
      </figure>
    );
  }
);
Image.displayName = "Image";

/** `children`: first cell, before the images */
export const ImageGrid: React.FC<{ dataset: ParsedImages; children?: React.ReactNode }> = ({
  dataset,
  children,
}) => {
  const isOneFile = filesOf(dataset).length === 1;
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-6">
      {children}
      {dataset.images.map((image, i) => {
        const info = dataset.image_info[i];
        const { source_hdu_index: hdu } = info;
        return (
          <Image
            key={i}
            image={image}
            index={i}
            source={isOneFile && hdu !== null ? `HDU ${hdu}` : sourceText(info)}
          />
        );
      })}
    </div>
  );
};
