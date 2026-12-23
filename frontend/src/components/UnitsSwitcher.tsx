import React from "react";
import { Segmented } from "@/components/kit";
import { useSetup } from "@/contexts/SetupContext";
import type { Units } from "@/lib/setupFields";

const UNITS: { value: Units; label: string }[] = [
  { value: "adapted", label: "nm, µm, mm" },
  { value: "metres", label: "meters" },
];

/** Units of the lengths, on every page and for every session */
export const UnitsSwitcher: React.FC = () => {
  const { units, setUnits } = useSetup();
  return (
    <Segmented
      label="Units of lengths"
      options={UNITS}
      value={units}
      onChange={setUnits}
      className="h-6 w-[164px] shrink-0"
    />
  );
};
