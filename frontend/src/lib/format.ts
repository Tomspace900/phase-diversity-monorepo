/** Number formats of the new pages: a real minus sign, no sign on a rounded zero */

const MINUS = "−";

export const fixed = (v: number, digits: number): string => {
  const text = Math.abs(v).toFixed(digits);
  return v < 0 && Number(text) !== 0 ? MINUS + text : text;
};

/** "+63.6", "−31.4", "0.0" */
export const signed = (v: number, digits = 1): string => {
  const text = fixed(v, digits);
  return Number(Math.abs(v).toFixed(digits)) !== 0 && v > 0 ? `+${text}` : text;
};

/** Defocus distance in mm, with its sign and at most 2 decimals: "−10", "0", "+7.25" */
export const defocusMm = (meters: number): string => {
  const mm = Math.round(meters * 1e5) / 100;
  if (mm === 0) return "0";
  return `${mm > 0 ? "+" : MINUS}${Math.abs(mm)}`;
};

/** As typed in Python: "1e-5", "0.02" */
export const pythonNumber = (v: number): string =>
  v !== 0 && Math.abs(v) < 1e-2 ? v.toExponential() : String(v);

/** At most `digits` significant digits, without exponent below 1e6 */
export const compact = (v: number, digits = 3): string => {
  if (v !== 0 && (Math.abs(v) >= 1e6 || Math.abs(v) < 1e-3))
    return v
      .toExponential(digits - 1)
      .replace("-", MINUS)
      .replace("e+", "e");
  return String(Number(v.toPrecision(digits))).replace("-", MINUS);
};

export const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "79 871" */
export const integer = (v: number): string =>
  fixed(v, 0).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");

/** Pixel value: "13.2", "1 055.6", "79 871" */
export const adu = (v: number): string => {
  const size = Math.abs(v);
  if (v !== 0 && (size >= 1e9 || size < 1)) return compact(v, 4);
  const digits = size >= 1e4 || Number.isInteger(v) ? 0 : 1;
  const [whole, decimals] = fixed(Math.abs(v), digits).split(".");
  return `${v < 0 ? MINUS : ""}${integer(Number(whole))}${decimals ? `.${decimals}` : ""}`;
};

/** χ²/nfree at a glance: "105 578", "774.9", "1.034" */
export const chi2Text = (v: number): string => {
  if (Math.abs(v) >= 1e9 || (v !== 0 && Math.abs(v) < 1e-3)) return compact(v, 4);
  if (Math.abs(v) < 1000) return String(Number(v.toPrecision(4)));
  return integer(v);
};
