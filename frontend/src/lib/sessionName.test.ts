import { expect, it } from "vitest";
import { nameAfterChange, sessionName, UNTITLED } from "./sessionName";

it("takes the name of the file, with a number if it is already used", () => {
  expect(sessionName("nominal3.fits", [])).toBe("nominal3");
  expect(sessionName("bench.2026.npy", [])).toBe("bench.2026");
  expect(sessionName("nominal3.fits", ["nominal3"])).toBe("nominal3 (2)");
  expect(sessionName("nominal3.fits", ["nominal3", "nominal3 (2)"])).toBe("nominal3 (3)");
});

it("follows the first file only without a typed name", () => {
  const untitled = { name: UNTITLED, is_named: false };
  expect(nameAfterChange(untitled, "bench.fits", ["bench"])).toBe("bench (2)");
  const fromFile = { name: "bench", is_named: false };
  expect(nameAfterChange(fromFile, "other.fits", [])).toBe("bench");
  expect(nameAfterChange(fromFile, null, [])).toBe(UNTITLED);
  const typed = { name: "Night 3", is_named: true };
  expect(nameAfterChange(typed, "bench.fits", [])).toBe("Night 3");
  expect(nameAfterChange(typed, null, [])).toBe("Night 3");
});
