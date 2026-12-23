import React, { useMemo } from "react";
import { MapCanvas } from "@/components/maps/MapCanvas";
import { filesOf, sourceText } from "@/lib/dataset";
import { toDisplay } from "@/lib/plotUtils";
import { greyRange } from "@/lib/runMaps";
import type { ParsedImages } from "@/types/session";

const Image: React.FC<{ image: number[][]; index: number; source: string }> = React.memo(
  ({ image, index, source }) => {
    const z = useMemo(() => toDisplay(image), [image]);
    return (
      <figure className="min-w-0">
        <div className="bg-image aspect-square">
          <MapCanvas
            z={z}
            range={greyRange([image])}
            colors="grey"
            contrast={0.5}
            label={`Image ${index + 1}, ${source}`}
            className="size-full object-contain"
          />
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

export const ImageGrid: React.FC<{ dataset: ParsedImages }> = ({ dataset }) => {
  const isOneFile = filesOf(dataset).length === 1;
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-6">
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
