import { describe, expect, it } from "vitest";
import { generateDefaultConfig } from "../types/session";
import { hasPupilChanged, isPreviewOutdated } from "./configUtils";

describe("isPreviewOutdated", () => {
  const config = generateDefaultConfig(2);

  it("follows the modal basis, which does not change the pupil", () => {
    for (const changed of [
      { ...config, basis: "zernike" as const },
      { ...config, Jmax: config.Jmax + 1 },
    ]) {
      expect(hasPupilChanged(config, changed)).toBe(false);
      expect(isPreviewOutdated(config, changed)).toBe(true);
    }
  });

  it("follows the pupil, not the defocus", () => {
    expect(isPreviewOutdated(config, { ...config, obscuration: 0.5 })).toBe(true);
    expect(isPreviewOutdated(config, { ...config, defoc_z: [0, 1] })).toBe(false);
  });
});
