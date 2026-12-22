import React from "react";
import { KeyValue, TextButton } from "@/components/kit";
import { filesOf } from "@/lib/dataset";
import { adu } from "@/lib/format";
import type { ParsedImages } from "@/types/session";

interface DatasetPanelProps {
  dataset: ParsedImages;
  disabled: boolean;
  onAdd: () => void;
  onRemove: (fileId: string) => void;
}

export const DatasetPanel: React.FC<DatasetPanelProps> = ({
  dataset,
  disabled,
  onAdd,
  onRemove,
}) => {
  const { shape, original_dtype, min, max, mean, std } = dataset.stats;
  return (
    <>
      <div className="flex items-baseline justify-between text-[13px]">
        <h2 className="font-semibold">Files</h2>
        <TextButton onClick={onAdd} disabled={disabled}>
          Add files
        </TextButton>
      </div>
      <ul className="pt-2">
        {filesOf(dataset).map(({ id, name, imageCount }) => (
          <li key={id} className="flex h-7 items-baseline justify-between gap-3 text-[13px]">
            <span className="min-w-0 truncate" title={name}>
              {name}
            </span>
            <span className="flex shrink-0 gap-3">
              {imageCount > 1 && <span className="text-muted-foreground">{imageCount} images</span>}
              <TextButton
                variant="muted"
                onClick={() => onRemove(id)}
                disabled={disabled}
                aria-label={`Remove ${name}`}
              >
                Remove
              </TextButton>
            </span>
          </li>
        ))}
      </ul>

      <div className="border-border mt-5 border-t pt-5">
        <h2 className="pb-1.5 text-[13px] font-semibold">Dataset</h2>
        <KeyValue label="Images" value={shape[0]} className="min-h-8" />
        <KeyValue label="Size" value={`${shape[1]} × ${shape[2]}`} unit="px" className="min-h-8" />
        <KeyValue label="Type" value={original_dtype} className="min-h-8" />
        <KeyValue label="Minimum" value={adu(min)} unit="ADU" className="min-h-8" />
        <KeyValue label="Maximum" value={adu(max)} unit="ADU" className="min-h-8" />
        <KeyValue label="Mean" value={adu(mean)} unit="ADU" className="min-h-8" />
        <KeyValue label="Standard deviation" value={adu(std)} unit="ADU" className="min-h-8" />
        <p className="text-muted-foreground pt-3 text-[12px] leading-[17px]">
          Grey level: square root of the value, from the minimum to the maximum of each image.
        </p>
      </div>
    </>
  );
};
