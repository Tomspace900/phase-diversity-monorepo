import { expect, it } from "vitest";
import { sessionName } from "./sessionName";

it("takes the name of the file, with a number if it is already used", () => {
  expect(sessionName("nominal3.fits", [])).toBe("nominal3");
  expect(sessionName("bench.2026.npy", [])).toBe("bench.2026");
  expect(sessionName("nominal3.fits", ["nominal3"])).toBe("nominal3 (2)");
  expect(sessionName("nominal3.fits", ["nominal3", "nominal3 (2)"])).toBe("nominal3 (3)");
});
