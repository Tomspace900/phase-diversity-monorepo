import { describe, expect, it } from "vitest";
import { generateDefaultConfig } from "../types/session";
import { hasPupilChanged, previewKey } from "./configUtils";

describe("previewKey", () => {
  const config = generateDefaultConfig(2);

  it("follows the modal basis, which does not change the pupil", () => {
    for (const changed of [
      { ...config, basis: "zernike" as const },
      { ...config, Jmax: config.Jmax + 1 },
    ]) {
      expect(hasPupilChanged(config, changed)).toBe(false);
      expect(previewKey(changed)).not.toBe(previewKey(config));
    }
  });

  it("follows the pupil, not the defocus", () => {
    expect(previewKey({ ...config, xc: 40 })).not.toBe(previewKey(config));
    expect(previewKey({ ...config, obscuration: 0.5 })).not.toBe(previewKey(config));
    expect(previewKey({ ...config, defoc_z: [0, 1] })).toBe(previewKey(config));
  });
});
