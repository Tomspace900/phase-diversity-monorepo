/**
 * Every value typed in Configure: label, unit, bounds. The setup itself is always in the units of
 * the core, SI for the lengths. `adapted` is the unit of a length when the user prefers units
 * adapted to each field: a choice of display, which never changes a stored value.
 */
import type { OpticalConfig } from "../types/session";
import { plural } from "./format";
import { zernikeName } from "./runMetrics";

type ListKey = "defoc_z" | "spiderArms" | "spiderOffset" | "illum";
type ScalarKey =
  | "xc"
  | "yc"
  | "N"
  | "wvl"
  | "fratio"
  | "pixelSize"
  | "object_fwhm_pix"
  | "nedges"
  | "flattening"
  | "obscuration"
  | "angle"
  | "edgeblur_percent"
  | "spiderAngle"
  | "Jmax";
/** "wvl", or "defoc_z.0" for the first image */
export type FieldId = ScalarKey | `${ListKey}.${number}`;

/** Lengths in nm, µm or mm depending on the field, or all in metres */
export type Units = "adapted" | "metres";

interface FieldCheck {
  /** The server would refuse the value: it is never written to the setup */
  refused?: string;
  /** Accepted by the core, but wrong or suspicious: shown in red, never blocking */
  error?: string;
  /** Good to know */
  note?: string;
}

interface CheckContext {
  config: OpticalConfig;
  /** Size of the images along x and y */
  size: [number, number];
  /** An SI value as it is written in this field, unit included */
  show: (si: number) => string;
}

interface FieldSpec {
  label: string | ((index: number) => string);
  unit?: string;
  /** One unit = 10^power metres */
  adapted?: { unit: string; power: number };
  integer?: boolean;
  /** Placeholder of a field that may stay empty */
  empty?: string;
  slider?: { min: number; max: number; step: number };
  title?: string;
  /** How to type it in metres */
  siTitle?: string;
  check?: (si: number, context: CheckContext) => FieldCheck;
}

const above0 = (v: number): FieldCheck => (v > 0 ? {} : { refused: "must be above 0" });
const atLeast0 = (v: number): FieldCheck => (v >= 0 ? {} : { refused: "min 0" });

/** The crop is centred: the core needs 8 pixels at least */
const centre =
  (axis: 0 | 1) =>
  (v: number, { size }: CheckContext): FieldCheck =>
    v >= 4 && v <= size[axis] - 4 ? {} : { refused: `4 to ${size[axis] - 4}` };

const FULL_TURN = { min: 0, max: 6.28, step: 0.01 };

const FIELDS: Record<ScalarKey | ListKey, FieldSpec> = {
  defoc_z: {
    label: (i) => `Image ${i + 1}`,
    unit: "m",
    adapted: { unit: "mm", power: -3 },
    title: "Position along the optical axis: positive downstream of the focal plane",
    check: (v, { show }) => (Math.abs(v) > 0.1 ? { error: `above ${show(0.1)}` } : {}),
  },
  wvl: {
    label: "Wavelength λ",
    unit: "m",
    adapted: { unit: "nm", power: -9 },
    siTitle: "800e-9 or 8e-7 for 800 nm",
    check: (v, { show }) =>
      v <= 0
        ? above0(v)
        : v >= 1e-2
          ? { refused: `must be below ${show(1e-2)}` }
          : v < 100e-9
            ? { note: `Very short wavelength, below ${show(100e-9)}` }
            : {},
  },
  fratio: {
    label: "Focal ratio",
    unit: "f/D",
    check: (v) => (v > 0 && v < 1 ? { note: "Very fast optics, below f/1" } : above0(v)),
  },
  pixelSize: {
    label: "Pixel size",
    unit: "m",
    adapted: { unit: "µm", power: -6 },
    siTitle: "7.4e-6 for 7.4 µm",
    check: (v, { show }) =>
      v <= 0
        ? above0(v)
        : v >= 1e-3
          ? { refused: `must be below ${show(1e-3)}` }
          : v < 1e-6
            ? { note: `Very small pixels, below ${show(1e-6)}` }
            : {},
  },
  xc: {
    label: "Centre x",
    unit: "px",
    integer: true,
    empty: "auto",
    title: "Centre of the crop, horizontal axis. Empty: centre of the image",
    check: centre(0),
  },
  yc: {
    label: "Centre y",
    unit: "px",
    integer: true,
    empty: "auto",
    title: "Centre of the crop, vertical axis. Empty: centre of the image",
    check: centre(1),
  },
  N: {
    label: "Computation size",
    unit: "px",
    integer: true,
    empty: "auto",
    title: "Side of the square used by the Fourier transforms. Empty: the largest square",
    check: (v) =>
      v < 8
        ? { refused: "min 8" }
        : v % 2 !== 0
          ? { error: "should be even" }
          : (v & (v - 1)) !== 0
            ? { note: "Not a power of 2: slower Fourier transforms" }
            : {},
  },
  object_fwhm_pix: {
    label: "FWHM",
    unit: "px",
    title: "Full width at half maximum of the object, 0 for a point source",
    check: (v) =>
      v === 0
        ? { note: "Point source" }
        : v > 10
          ? { note: "Large object, above 10 px: the phase may be less accurate" }
          : atLeast0(v),
  },
  nedges: {
    label: "Edges",
    integer: true,
    check: (v) =>
      v < 1
        ? { refused: "min 3" }
        : v < 3
          ? { error: "should be 3 or more" }
          : v > 12
            ? { note: "Above 12 edges, nearly a disk" }
            : {},
  },
  flattening: {
    label: "Flattening",
    slider: { min: 0.1, max: 2, step: 0.01 },
    title: "Ratio of the axes: 1 circular, below 1 flattened, above 1 expanded",
    check: (v) => (v > 2 ? { note: "Very elongated pupil, above 2" } : above0(v)),
  },
  obscuration: {
    label: "Obscuration",
    slider: { min: 0, max: 0.99, step: 0.01 },
    title: "Diameter of the central obscuration, relative to the pupil diameter",
    check: (v) => (v >= 1 ? { refused: "must be below 1" } : atLeast0(v)),
  },
  angle: {
    label: "Rotation",
    unit: "rad",
    slider: FULL_TURN,
    title: "Rotation of the whole pupil, spider arms included",
  },
  edgeblur_percent: {
    label: "Edge blur",
    unit: "%",
    title: "Width of the blurred edge, relative to the pupil diameter. 3 to 5 % recommended",
    check: (v) =>
      v > 20
        ? { note: "Very large blur, above 20 %: the shape of the pupil changes" }
        : v >= 0 && v < 1
          ? { note: "Low blur, below 1 %: aliasing is possible" }
          : atLeast0(v),
  },
  spiderAngle: { label: "Angle of arm 1", unit: "rad", slider: FULL_TURN },
  spiderArms: {
    label: (i) => `Arm ${i + 1} width`,
    unit: "/ D",
    title: "Width of the arm, as a fraction of the pupil diameter D",
  },
  spiderOffset: {
    label: (i) => `Arm ${i + 1} offset`,
    unit: "/ D",
    title:
      "Distance between the axis of the arm and the centre of the pupil, as a fraction of the pupil diameter D",
  },
  Jmax: {
    label: "Basis size, Jmax",
    integer: true,
    title:
      "Modes computed at the start. The number of fitted modes is chosen in Search, 10 by default",
    check: (v, { config: { basis } }) =>
      v < 4
        ? { refused: "min 4" }
        : basis === "eigenfull" || basis === "zonal"
          ? { note: `Not used by the ${basis} basis` }
          : v > 200
            ? { note: "Above 200 modes, the start may be slow" }
            : {},
  },
  illum: {
    label: (i) => (i === 0 ? "Z1, flat" : `Z${i + 1}, ${zernikeName(i + 1)}`),
  },
};

const split = (id: FieldId): { key: ScalarKey | ListKey; index: number | null } => {
  const [key, index] = id.split(".");
  return { key: key as ScalarKey | ListKey, index: index === undefined ? null : Number(index) };
};

const specOf = (id: FieldId): FieldSpec => FIELDS[split(id).key];

export const fieldLabel = (id: FieldId): string => {
  const { label } = specOf(id);
  return typeof label === "string" ? label : label(split(id).index ?? 0);
};

const unitOf = (id: FieldId, units: Units): { unit?: string; power: number } => {
  const { unit, adapted } = specOf(id);
  return units === "adapted" && adapted ? adapted : { unit, power: 0 };
};

export const fieldUnit = (id: FieldId, units: Units): string => unitOf(id, units).unit ?? "";

/** What the Field component of the kit needs, apart from the text */
export const fieldProps = (id: FieldId, units: Units) => {
  const { slider, title, siTitle, empty } = specOf(id);
  return {
    label: fieldLabel(id),
    unit: unitOf(id, units).unit,
    slider,
    title: units === "metres" ? (siTitle ?? title) : title,
    placeholder: empty,
  };
};

/**
 * Moves the decimal point in the text itself: multiplying would leave 7.3999999999999995e-6 for
 * 7.4 µm, and a value written then read again would not always be the same.
 */
const shift = (text: string, power: number): string => {
  const [digits, exponent = "0"] = text.trim().toLowerCase().split("e");
  return `${digits}e${Number(exponent) + power}`;
};

/** NaN when the text is not a finite number: "8e" is not one, although "8e" + "-9" would be */
const toSI = (text: string, power: number): number => {
  const typed = text.trim() === "" ? NaN : Number(text);
  if (!Number.isFinite(typed)) return NaN;
  return power === 0 ? typed : Number(shift(text, power));
};

/** "" when the value is left to the core. Reading the text again gives exactly the same value. */
export const toText = (id: FieldId, si: number | null | undefined, units: Units): string => {
  if (si === null || si === undefined) return "";
  const { power } = unitOf(id, units);
  const exact = shift(si.toExponential(), -power);
  const v = Number(exact);
  const text = v !== 0 && Math.abs(v) < 1e-4 ? v.toExponential() : String(v);
  return toSI(text, power) === si ? text : exact;
};

/** An SI value as its field writes it, unit included */
export const showField = (id: FieldId, si: number, units: Units): string =>
  [toText(id, si, units), fieldUnit(id, units)].filter(Boolean).join(" ");

const MINUS = "−";

/** A length to read, not to type: "800 nm", "8e−7 m" */
export const lengthText = (
  id: "wvl" | "pixelSize",
  si: number,
  units: Units,
  digits: number
): string => showField(id, Number(si.toPrecision(digits)), units).replace("-", MINUS);

/** Defocus with its sign, to 0.01 mm: "−10", "0", "+7.25", or "−0.01" in metres */
export const defocusText = (metres: number, units: Units): string => {
  const rounded = Math.round(metres * 1e5) / 1e5;
  if (rounded === 0) return "0";
  const text = toText("defoc_z.0", Math.abs(rounded), units).replace("-", MINUS);
  return `${rounded > 0 ? "+" : MINUS}${text}`;
};

const readField = (config: OpticalConfig, id: FieldId): number | null | undefined => {
  const { key, index } = split(id);
  const value = config[key];
  return Array.isArray(value) ? value[index ?? 0] : value;
};

const writeField = (config: OpticalConfig, id: FieldId, value: number | null): OpticalConfig => {
  const { key, index } = split(id);
  const current = config[key];
  return {
    ...config,
    [key]: Array.isArray(current) ? current.map((v, i) => (i === index ? value : v)) : value,
  };
};

interface ParsedField extends FieldCheck {
  /** In SI units; null = left empty. Undefined when the value is refused */
  value?: number | null;
}

export const parseField = (
  id: FieldId,
  text: string,
  config: OpticalConfig,
  size: [number, number],
  units: Units
): ParsedField => {
  const spec = specOf(id);
  if (text.trim() === "")
    return spec.empty === undefined ? { refused: "value needed" } : { value: null };
  const si = toSI(text, unitOf(id, units).power);
  if (!Number.isFinite(si)) return { refused: "not a number" };
  if (spec.integer && !Number.isInteger(si)) return { refused: "not an integer" };
  const show = (v: number) => showField(id, v, units);
  const check = spec.check?.(si, { config, size, show }) ?? {};
  return check.refused ? check : { ...check, value: si };
};

/** Fields shown for this setup. The ELT model sets its own obscuration and spider. */
const visibleFields = (config: OpticalConfig): FieldId[] => {
  const each = (key: ListKey) => config[key].map((_, i): FieldId => `${key}.${i}`);
  const isElt = config.pupilType === 2;
  return [
    ...each("defoc_z"),
    "wvl",
    "fratio",
    "pixelSize",
    "xc",
    "yc",
    "N",
    "object_fwhm_pix",
    ...(config.pupilType === 1 ? (["nedges"] as const) : []),
    "flattening",
    ...(isElt ? [] : (["obscuration"] as const)),
    "angle",
    "edgeblur_percent",
    ...(isElt || config.spiderArms.length === 0 ? [] : (["spiderAngle"] as const)),
    ...(isElt ? [] : [...each("spiderArms"), ...each("spiderOffset")]),
    "Jmax",
    ...each("illum"),
  ];
};

/** Texts typed by the user, for the fields whose text is not simply the value of the setup */
type FieldTexts = Partial<Record<FieldId, string>>;

interface CheckedField extends FieldCheck {
  text: string;
}

export interface CheckedSetup {
  field: (id: FieldId) => CheckedField;
  /** Values that keep the user from going to Search */
  refusedCount: number;
}

export const checkSetup = (
  config: OpticalConfig,
  texts: FieldTexts,
  size: [number, number],
  units: Units
): CheckedSetup => {
  const field = (id: FieldId): CheckedField => {
    const text = texts[id] ?? toText(id, readField(config, id), units);
    const { value: _value, ...check } = parseField(id, text, config, size, units);
    return { text, ...check };
  };
  return {
    field,
    refusedCount: visibleFields(config).filter((id) => field(id).refused).length,
  };
};

/** A setup and the texts being typed in it */
export interface SetupEdit {
  config: OpticalConfig;
  texts: FieldTexts;
}

export const editField = (
  { config, texts }: SetupEdit,
  id: FieldId,
  text: string,
  size: [number, number],
  units: Units
): SetupEdit => {
  const { value } = parseField(id, text, config, size, units);
  const isSame = value === undefined || value === (readField(config, id) ?? null);
  return {
    config: isSame ? config : writeField(config, id, value),
    texts: { ...texts, [id]: text },
  };
};

/**
 * The texts being typed, in other units. A refused number is converted too: 0.02 m left as it is
 * would become 0.02 nm. What is not a number has no value to convert.
 */
export const changeUnits = ({ config, texts }: SetupEdit, from: Units, to: Units): SetupEdit => ({
  config,
  texts: Object.fromEntries(
    Object.entries(texts).map(([key, text = ""]) => {
      const id = key as FieldId;
      const { power } = unitOf(id, from);
      const si = toSI(text, power);
      const isKept = power === unitOf(id, to).power || !Number.isFinite(si);
      return [id, isKept ? text : toText(id, si, to)];
    })
  ),
});

/** The texts stay, except those of the values changed or removed */
export const changeSetup = (
  { config, texts }: SetupEdit,
  change: (config: OpticalConfig) => OpticalConfig
): SetupEdit => {
  const next = change(config);
  const kept = Object.entries(texts).filter(([id]) => {
    const value = readField(next, id as FieldId);
    return value !== undefined && value === readField(config, id as FieldId);
  });
  return { config: next, texts: Object.fromEntries(kept) };
};

/** Every image at once: the texts typed for them are dropped, even the refused ones */
export const fillDefocus = ({ config, texts }: SetupEdit, defoc_z: number[]): SetupEdit => ({
  config: { ...config, defoc_z },
  texts: Object.fromEntries(Object.entries(texts).filter(([id]) => !id.startsWith("defoc_z."))),
});

export const toCorrect = (count: number): string => `${plural(count, "value")} to correct`;

/** The defocus values taken together */
export const checkDefocus = (defocus: number[], units: Units): FieldCheck => {
  if (new Set(defocus).size < defocus.length) return { error: "Two images have the same defocus" };
  if (defocus.every((v) => v > 1e-6) || defocus.every((v) => v < -1e-6))
    return { note: "All on the same side of the focus: both sides give a better result" };
  const closest = Math.min(...defocus.map(Math.abs));
  return closest < 1e-5
    ? {}
    : { note: `No image in focus, the closest is at ${showField("defoc_z.0", closest, units)}` };
};

interface Sampling {
  tone: "error" | "neutral" | "success";
  text: string;
}

/** Shannon criterion, λ·(f/D) / pixel. Below 2 the core asks for a confirmation. */
export const checkSampling = (factor: number): Sampling =>
  factor < 2
    ? { tone: "error", text: "undersampled, below 2" }
    : factor < 2.5
      ? { tone: "neutral", text: "marginal, below 2.5" }
      : { tone: "success", text: "well sampled" };

export const samplingFactor = ({ wvl, fratio, pixelSize }: OpticalConfig): number =>
  (wvl * fratio) / pixelSize;

/** Edges when the user chooses the polygon: the core has none for the other shapes */
const DEFAULT_EDGES = 6;

export const withPupilType = (config: OpticalConfig, pupilType: number): OpticalConfig => ({
  ...config,
  pupilType,
  nedges: pupilType === 1 ? config.nedges || DEFAULT_EDGES : 0,
});

const DEFAULT_ARM_WIDTH = 0.035;

const resized = (values: number[], length: number, added: number): number[] =>
  Array.from({ length }, (_, i) => values[i] ?? added);

export const withArmCount = (config: OpticalConfig, count: number): OpticalConfig => ({
  ...config,
  spiderArms: resized(config.spiderArms, count, DEFAULT_ARM_WIDTH),
  spiderOffset: resized(config.spiderOffset, count, 0),
});

export const withIllumCount = (config: OpticalConfig, count: number): OpticalConfig => ({
  ...config,
  illum: resized(config.illum, count, 0),
});
