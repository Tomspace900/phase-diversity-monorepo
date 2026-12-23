import React, { useMemo, useState } from "react";
import { Field, Segmented } from "@/components/kit";
import { MapCanvas } from "@/components/maps/MapCanvas";
import { useSetup } from "@/contexts/SetupContext";
import { sourceText } from "@/lib/dataset";
import {
  defocusBetween,
  defocusByStep,
  entryOf,
  stepOf,
  type DefocusEntry,
} from "@/lib/defocusSeries";
import { toDisplay } from "@/lib/plotUtils";
import { greyRange } from "@/lib/runMaps";
import { checkDefocus, fieldProps, fieldUnit, parseField, toText } from "@/lib/setupFields";
import type { OpticalConfig, ParsedImages } from "@/types/session";
import { Note, Section, SetupField } from "./SetupField";

const ImageLabel: React.FC<{ image: number[][]; index: number }> = React.memo(
  ({ image, index }) => {
    const z = useMemo(() => toDisplay(image), [image]);
    return (
      <span className="inline-flex items-center gap-2.5">
        <MapCanvas
          z={z}
          range={greyRange([image])}
          colors="grey"
          contrast={0.5}
          label=""
          className="bg-image size-7 object-contain"
        />
        Image {index + 1}
      </span>
    );
  }
);
ImageLabel.displayName = "ImageLabel";

const ENTRIES: { value: DefocusEntry; label: string }[] = [
  { value: "step", label: "Step" },
  { value: "ends", label: "First and last" },
  { value: "each", label: "Each image" },
];

/** A value from which every image is filled, while it is typed. Left refused, it goes back. */
const SeriesField: React.FC<{
  label: string;
  title: string;
  value: number | null;
  config: OpticalConfig;
  refuse?: (value: number) => string | undefined;
  onFill: (value: number) => void;
}> = ({ label, title, value, config, refuse, onFill }) => {
  const { units } = useSetup();
  const [typed, setTyped] = useState<string | null>(null);

  const read = (text: string): { value?: number; error?: string } => {
    const { value: si, refused, error } = parseField("defoc_z.0", text, config, [0, 0], units);
    if (typeof si !== "number") return { error: refused };
    const reason = refuse?.(si);
    return reason ? { error: reason } : { value: si, error };
  };

  return (
    <Field
      label={label}
      title={title}
      unit={fieldUnit("defoc_z.0", units)}
      value={typed ?? toText("defoc_z.0", value, units)}
      placeholder="uneven"
      error={typed === null ? undefined : read(typed).error}
      onChange={(text) => {
        setTyped(text);
        const { value: si } = read(text);
        if (si !== undefined) onFill(si);
      }}
      onBlur={() => setTyped(null)}
    />
  );
};

const ImageValue: React.FC<{ label: React.ReactNode; index: number; title: string }> = ({
  label,
  index,
  title,
}) => {
  const { check, units } = useSetup();
  if (!check) return null;
  const { text, refused, error } = check.field(`defoc_z.${index}`);
  const problem = refused ?? error;
  return (
    <div title={title} className="flex min-h-8 items-center gap-2 text-[13px] leading-[1.4]">
      <span className="flex-1 whitespace-nowrap">{label}</span>
      {problem && <span className="text-error text-right text-[12px]">{problem}</span>}
      <span className="min-w-[72px] shrink-0 text-right font-mono">{text}</span>
      <span className="text-muted-foreground w-[30px] shrink-0 font-mono text-[12px]">
        {fieldUnit("defoc_z.0", units)}
      </span>
    </div>
  );
};

/** Defocus of the images: by a step, between two ends, or one by one. Changing the entry changes no value. */
export const DefocusSection: React.FC<{ config: OpticalConfig; images: ParsedImages }> = ({
  config,
  images,
}) => {
  const { units, fillDefocus } = useSetup();
  const { defoc_z } = config;
  const count = defoc_z.length;
  const [first, last] = [defoc_z[0], defoc_z[count - 1]];
  const [entry, setEntry] = useState(() => entryOf(defoc_z));
  const check = checkDefocus(defoc_z, units);

  return (
    <Section title="Defocus">
      <Segmented
        label="Entry of the defocus"
        options={ENTRIES}
        value={entry}
        onChange={setEntry}
        className="mb-1.5 h-[30px]"
      />
      {entry === "step" && (
        <SeriesField
          label="Between two images"
          title="0 on the middle image. A negative step reverses the series"
          value={stepOf(defoc_z)}
          config={config}
          refuse={(step) => (step === 0 ? "must not be 0" : undefined)}
          onFill={(step) => fillDefocus(defocusByStep(step, count))}
        />
      )}
      {entry === "ends" && (
        <>
          <SeriesField
            label="First image"
            title="The other images are spread evenly up to the last one"
            value={first}
            config={config}
            onFill={(value) => fillDefocus(defocusBetween(value, last, count))}
          />
          <SeriesField
            label="Last image"
            title="The other images are spread evenly from the first one"
            value={last}
            config={config}
            onFill={(value) => fillDefocus(defocusBetween(first, value, count))}
          />
        </>
      )}
      {entry !== "each" && <div className="h-2" />}
      {images.images.map((image, i) => {
        const label = <ImageLabel image={image} index={i} />;
        const title = `${sourceText(images.image_info[i])}. ${fieldProps("defoc_z.0", units).title}`;
        return entry === "each" ? (
          <SetupField key={i} id={`defoc_z.${i}`} label={label} title={title} />
        ) : (
          <ImageValue key={i} index={i} label={label} title={title} />
        );
      })}
      {check.error && <Note tone="error">{check.error}</Note>}
      {check.note && <Note>{check.note}</Note>}
    </Section>
  );
};
