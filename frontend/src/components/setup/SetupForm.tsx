import React from "react";
import { Segmented, SelectField, Stepper } from "@/components/kit";
import { useSetup } from "@/contexts/SetupContext";
import { withArmCount, withIllumCount, withPupilType } from "@/lib/setupFields";
import type { OpticalConfig, ParsedImages } from "@/types/session";
import { DefocusSection } from "./DefocusSection";
import { Note, Section, SetupField } from "./SetupField";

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
}> = ({ config, images }) => {
  const { change } = useSetup();
  const isElt = config.pupilType === 2;

  return (
    <div className="grid min-h-0 flex-1 grid-cols-2 overflow-y-auto">
      <div className="pt-1.5">
        <Section title="Crop">
          <SetupField id="xc" />
          <SetupField id="yc" />
          <SetupField id="N" />
        </Section>

        <DefocusSection key={images.images.length} config={config} images={images} />

        <Section title="Optics">
          <SetupField id="wvl" />
          <SetupField id="fratio" />
          <SetupField id="pixelSize" />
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
      </div>
    </div>
  );
};
