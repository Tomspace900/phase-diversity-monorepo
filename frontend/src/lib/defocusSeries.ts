/** Defocus of a series of images, evenly spaced. In metres, as in the setup. */

/** Removes the noise of a computation: 0.1 + 0.2 is 0.3. Never -0. */
const clean = (v: number, digits = 12): number => Number(v.toPrecision(digits)) || 0;

/** 0 on the middle image. An even number of images has one more at the end. */
export const defocusByStep = (step: number, count: number): number[] => {
  const middle = Math.floor((count - 1) / 2);
  return Array.from({ length: count }, (_, i) => clean((i - middle) * step));
};

/** Both ends exactly as given, the others rounded to 6 digits: they are read and sent as shown */
export const defocusBetween = (first: number, last: number, count: number): number[] =>
  Array.from({ length: count }, (_, i) =>
    i === 0 ? first : i === count - 1 ? last : clean(first + ((last - first) * i) / (count - 1), 6)
  );

/** Step of evenly spaced images, null if they are not */
export const stepOf = (defocus: number[]): number | null => {
  const last = defocus.length - 1;
  if (last < 1) return null;
  const step = (defocus[last] - defocus[0]) / last;
  const isEven = defocus.every(
    (v, i) => Math.abs(v - defocus[0] - i * step) <= 1e-5 * Math.abs(defocus[last] - defocus[0])
  );
  return isEven && step !== 0 ? clean(step, 6) : null;
};

export type DefocusEntry = "step" | "ends" | "each";

/** The entry that gives these values back */
export const entryOf = (defocus: number[]): DefocusEntry => {
  const step = stepOf(defocus);
  if (step === null) return "each";
  const isCentred = defocusByStep(step, defocus.length).every((v, i) => v === clean(defocus[i]));
  return isCentred ? "step" : "ends";
};
