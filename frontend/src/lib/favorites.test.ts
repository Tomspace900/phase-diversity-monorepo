import { describe, expect, it } from "vitest";
import { generateDefaultConfig, type FavoriteConfig } from "../types/session";
import { adaptedText, applySetup, CUSTOM_SETUP, DEFAULT_SETUP, matchSetup } from "./favorites";

const elt: FavoriteConfig = {
  id: "elt",
  name: "ELT",
  config: { ...generateDefaultConfig(2), pupilType: 2, defoc_z: [-0.02, 0.03] },
};

describe("applySetup", () => {
  it("repeats the last defocus for more images, and says it", () => {
    const applied = applySetup("elt", [elt], 3);
    expect(applied?.config.defoc_z).toEqual([-0.02, 0.03, 0.03]);
    expect(applied?.adaptedFrom).toEqual([-0.02, 0.03]);
    expect(adaptedText([-0.02, 0.03], 3, "metres")).toBe(
      "Made for 2 images: image 3 repeats the last defocus, 0.03 m"
    );
    expect(adaptedText([-0.02, 0.03], 5, "adapted")).toBe(
      "Made for 2 images: images 3 to 5 repeat the last defocus, 30 mm"
    );
  });

  it("drops the last defocus for fewer images, and says it", () => {
    const five = { ...elt, config: { ...elt.config, defoc_z: [1, 2, 3, 4, 5] } };
    const applied = applySetup("elt", [five], 2);
    expect(applied?.config.defoc_z).toEqual([1, 2]);
    expect(adaptedText([1, 2, 3, 4, 5], 2, "adapted")).toBe(
      "Made for 5 images: the last 3 defocus not used"
    );
  });

  it("says nothing for the same number of images", () => {
    expect(applySetup("elt", [elt], 2)).toEqual({ config: elt.config, adaptedFrom: null });
    expect(applySetup(DEFAULT_SETUP, [], 4)).toEqual({
      config: generateDefaultConfig(4),
      adaptedFrom: null,
    });
  });
});

describe("matchSetup", () => {
  it("recognises the default setup, a favorite, or neither", () => {
    expect(matchSetup(generateDefaultConfig(3), [elt], 3, null)).toBe(DEFAULT_SETUP);
    expect(matchSetup({ ...elt.config, xc: undefined }, [elt], 2, null)).toBe("elt");
    expect(matchSetup({ ...elt.config, wvl: 1e-6 }, [elt], 2, "elt")).toBe(CUSTOM_SETUP);
  });

  it("recognises a favorite adapted to another number of images", () => {
    const applied = applySetup("elt", [elt], 3);
    expect(applied && matchSetup(applied.config, [elt], 3, null)).toBe("elt");
  });

  it("prefers the one just chosen among equal ones", () => {
    const twin = { ...elt, id: "twin" };
    expect(matchSetup(elt.config, [elt, twin], 2, "twin")).toBe("twin");
    const same = { id: "same", name: "Same", config: generateDefaultConfig(2) };
    expect(matchSetup(same.config, [same], 2, "same")).toBe("same");
  });
});
