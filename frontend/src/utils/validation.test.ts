import { describe, expect, it } from "vitest";
import { validateNbModes } from "./validation";

describe("validateNbModes when continuing a run", () => {
  const validate = (value: number | null) => validateNbModes(value, 55, "eigen", 10);

  it("keeps the modes of the continued run by default", () => {
    expect(validate(null).isValid).toBe(true);
    expect(validate(null).helperText).toContain("continued run (10 modes)");
  });

  it("allows more modes, up to the basis size", () => {
    expect(validate(25).isValid).toBe(true);
    expect(validate(25).helperText).toContain("10 from the continued run, 15 added");
    expect(validate(56).isValid).toBe(false);
  });

  it("refuses fewer modes", () => {
    expect(validate(9).isValid).toBe(false);
  });
});
