import React from "react";
import { HeaderChoice } from "@/components/HeaderChoice";
import { useSetup } from "@/contexts/SetupContext";
import type { Units } from "@/lib/setupFields";

const UNITS: { value: Units; label: string }[] = [
  { value: "adapted", label: "Adaptive" },
  { value: "metres", label: "Meters" },
];

/** Units of the lengths, on every page and for every session */
export const UnitsSwitcher: React.FC = () => {
  const { units, setUnits } = useSetup();
  return (
    <HeaderChoice
      label="Units"
      title="Lengths in nm, µm and mm, or all in meters"
      options={UNITS}
      value={units}
      onChange={setUnits}
    />
  );
};
