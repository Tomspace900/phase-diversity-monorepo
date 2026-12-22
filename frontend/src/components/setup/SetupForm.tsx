import React, { useMemo } from "react";
import { Link } from "react-router-dom";
import { Field, PanelHeader, Segmented, SelectField, Stepper } from "@/components/kit";
import { focusRing } from "@/components/kit/styles";
import { MapCanvas } from "@/components/maps/MapCanvas";
import { useSetup } from "@/contexts/SetupContext";
import { sourceText } from "@/lib/dataset";
import { toDisplay } from "@/lib/plotUtils";
import { greyRange } from "@/lib/runMaps";
import {
  checkDefocus,
  fieldLabel,
  fieldProps,
  withArmCount,
  withIllumCount,
  withPupilType,
  type FieldId,
  type Units,
} from "@/lib/setupFields";
import { cn } from "@/lib/utils";
import type { OpticalConfig, ParsedImages } from "@/types/session";

const Section: React.FC<{ title: string; side?: React.ReactNode; children: React.ReactNode }> = ({
  title,
  side,
  children,
}) => (
  <section className="border-border border-t pb-2.5 first:border-t-0">
    <PanelHeader title={title}>{side}</PanelHeader>
    <div className="px-4">{children}</div>
  </section>
);

const Note: React.FC<{ tone?: "error"; children: React.ReactNode }> = ({ tone, children }) => (
  <p
    className={cn(
      "pb-1.5 text-[12px] leading-[17px]",
      tone === "error" ? "text-error" : "text-muted-foreground"
    )}
  >
    {children}
  </p>
);

/** One value of the setup, with its bounds and its unit: see the table of lib/setupFields */
const SetupField: React.FC<
  { id: FieldId } & Partial<
    Pick<
      React.ComponentProps<typeof Field>,
      "label" | "unit" | "title" | "disabled" | "className" | "inputClassName"
    >
  >
> = ({ id, ...props }) => {
  const { check, edit, units } = useSetup();
  if (!check) return null;
  const { text, refused, error, note } = check.field(id);
  const shown = !props.disabled;
  return (
    <>
      <Field
        {...fieldProps(id, units)}
        aria-label={fieldLabel(id)}
        {...props}
        value={text}
        onChange={(value) => edit(id, value)}
        error={shown ? (refused ?? error) : undefined}
      />
      {shown && note && <Note>{note}</Note>}
    </>
  );
};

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

const UNITS: { value: Units; label: string }[] = [
  { value: "adapted", label: "nm, µm, mm" },
  { value: "metres", label: "metres" },
];

const PUPIL_TYPES = [
  { value: "0", label: "Disk" },
  { value: "1", label: "Polygon" },
  { value: "2", label: "ELT" },
];

const SHAPES = ["gaussian", "disk", "square"];

const BASES: Record<OpticalConfig["basis"], string> = {
  eigen: "Recommended below 1000 phase points",
  eigenfull: "Every mode, slow for large pupils",
  zernike: "Classical polynomials, for circular pupils",
  zonal: "One value per phase point, experimental",
};

const asOptions = (values: string[]) => values.map((value) => ({ value, label: value }));

/** Every setting of Opticsetup, in two columns */
export const SetupForm: React.FC<{
  config: OpticalConfig;
  images: ParsedImages;
  imagesFixed: boolean;
}> = ({ config, images, imagesFixed }) => {
  const { change, units, setUnits } = useSetup();
  const isElt = config.pupilType === 2;
  const defocus = checkDefocus(config.defoc_z, units);

  return (
    <div className="grid min-h-0 flex-1 grid-cols-2 overflow-y-auto">
      <div className="pt-1.5">
        <div className="border-border flex h-11 items-center justify-between border-b px-4 text-[13px]">
          <span className="font-semibold">Units of lengths</span>
          <Segmented
            label="Units of lengths"
            options={UNITS}
            value={units}
            onChange={setUnits}
            className="h-[26px] w-[200px]"
          />
        </div>
        <Section
          title="Defocus"
          side={
            <Link
              to="/upload"
              className={cn("hover:text-ring underline underline-offset-4", focusRing)}
            >
              {imagesFixed ? "See the images" : "Change images"}
            </Link>
          }
        >
          {images.images.map((image, i) => {
            return (
              <SetupField
                key={i}
                id={`defoc_z.${i}`}
                label={<ImageLabel image={image} index={i} />}
                title={`${sourceText(images.image_info[i])}. ${fieldProps("defoc_z.0", units).title}`}
              />
            );
          })}
          {defocus.error && <Note tone="error">{defocus.error}</Note>}
          {defocus.note && <Note>{defocus.note}</Note>}
        </Section>

        <Section title="Optics">
          <SetupField id="wvl" />
          <SetupField id="fratio" />
          <SetupField id="pixelSize" />
        </Section>

        <Section title="Crop">
          <SetupField id="xc" />
          <SetupField id="yc" />
          <SetupField id="N" />
        </Section>

        <Section title="Object">
          <SetupField id="object_fwhm_pix" />
          <SelectField
            label="Shape"
            value={config.object_shape}
            options={asOptions(SHAPES)}
            onChange={(object_shape) => change((c) => ({ ...c, object_shape }))}
            className="pr-[38px]"
          />
        </Section>
      </div>

      <div className="border-border border-l pt-1.5">
        <Section title="Pupil">
          <Segmented
            label="Shape of the pupil"
            options={PUPIL_TYPES}
            value={String(config.pupilType)}
            onChange={(type) => change((c) => withPupilType(c, Number(type)))}
            className="mb-1.5 h-[30px]"
          />
          {isElt && <Note>ELT geometry: the model sets the obscuration and the spider</Note>}
          {config.pupilType === 1 && <SetupField id="nedges" />}
          <SetupField id="flattening" />
          <SetupField id="obscuration" disabled={isElt} />
          <SetupField id="angle" />
          <SetupField id="edgeblur_percent" />
        </Section>

        {!isElt && (
          <Section
            title="Spider arms"
            side={
              <Stepper
                hideLabel
                label="Spider arms"
                value={config.spiderArms.length}
                onChange={(count) => change((c) => withArmCount(c, count))}
              />
            }
          >
            {config.spiderArms.length > 0 && <SetupField id="spiderAngle" />}
            {config.spiderArms.map((_, i) => (
              <div key={i} className="flex flex-wrap items-center justify-end gap-x-4 text-[13px]">
                <span className="flex-1 whitespace-nowrap">Arm {i + 1}</span>
                <SetupField id={`spiderArms.${i}`} label="width" inputClassName="w-14" />
                <SetupField id={`spiderOffset.${i}`} label="offset" inputClassName="w-14" />
              </div>
            ))}
          </Section>
        )}

        <Section title="Phase basis">
          <SelectField
            label="Basis"
            value={config.basis}
            options={asOptions(Object.keys(BASES))}
            onChange={(basis) => change((c) => ({ ...c, basis: basis as OpticalConfig["basis"] }))}
            className="pr-[38px]"
          />
          <Note>{BASES[config.basis]}</Note>
          <SetupField id="Jmax" />
        </Section>

        <Section
          title="Illumination, Zernike"
          side={
            <Stepper
              hideLabel
              label="Illumination coefficients"
              min={1}
              value={config.illum.length}
              onChange={(count) => change((c) => withIllumCount(c, count))}
            />
          }
        >
          {config.illum.map((_, i) => (
            <SetupField key={i} id={`illum.${i}`} />
          ))}
        </Section>
      </div>
    </div>
  );
};
