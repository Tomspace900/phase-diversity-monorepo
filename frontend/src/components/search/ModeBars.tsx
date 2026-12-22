import React from "react";
import { CORE_NORMALISED_MODES } from "@/lib/runMetrics";

interface ModeBarsProps {
  values: number[];
  /** Bound of the symmetric scale */
  bound: number;
  /** Modes that fill the width, the same for all the runs compared */
  slots: number;
  label: string;
}

/** Signed bars on one line: grey for tip, tilt, defocus, violet above */
export const ModeBars = React.memo<ModeBarsProps>(({ values, bound, slots, label }) => (
  <svg
    role="img"
    aria-label={label}
    viewBox={`0 0 ${slots * 10} 100`}
    preserveAspectRatio="none"
    className="block h-16 w-full"
  >
    <rect x="0" y="49.4" width={values.length * 10} height="1.2" className="fill-foreground" />
    {values.map((v, i) => {
      const height = Math.min(50, Math.max(0.5, (Math.abs(v) / bound) * 50));
      return (
        <rect
          key={i}
          x={i * 10 + 1.5}
          y={v >= 0 ? 50 - height : 50}
          width="7"
          height={height}
          className={i < CORE_NORMALISED_MODES ? "fill-muted-foreground" : "fill-primary"}
        />
      );
    })}
  </svg>
));
ModeBars.displayName = "ModeBars";
