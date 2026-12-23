import { describe, expect, it } from "vitest";
import { ApiError } from "../api";
import { describeFailure } from "./failure";

const api = (status: number, detail: string, code?: string, warnings: string[] = []) =>
  describeFailure(new ApiError(`Phase search failed: ${detail}`, status, code, warnings), 6);
const withDetail = (status: number, detail: string, code?: string, warnings: string[] = []) =>
  describeFailure(new ApiError(`x (HTTP ${status}): ${detail}`, status, code, warnings, detail), 6);

describe("describeFailure", () => {
  it("tells the three 409 apart", () => {
    expect(withDetail(409, "generic", "confirmation_required", ["Undersampled", "Odd"])).toEqual({
      kind: "confirm",
      title: "The core asks for a confirmation",
      message: "Undersampled\n\nOdd",
    });
    expect(withDetail(409, "other basis", "basis_mismatch").kind).toBe("basis");
    expect(withDetail(409, "cancelled", "cancelled")).toEqual({
      kind: "cancelled",
      title: "Run 6 cancelled",
      message: "",
    });
  });

  it("keeps the full message, without the HTTP prefix", () => {
    expect(withDetail(400, "nb_modes=99 exceeds")).toEqual({
      kind: "failed",
      title: "Run 6 refused",
      message: "nb_modes=99 exceeds",
    });
    expect(withDetail(422, "config.wvl: too small").title).toBe("Value refused");
    expect(withDetail(400, "9 GB", "memory_limit").title).toBe("Not enough memory");
    expect(withDetail(500, "Computation failed: LinAlgError").title).toBe("Run 6 failed");
  });

  it("recognises an app that does not answer", () => {
    expect(describeFailure(new TypeError("Failed to fetch"), 6).title).toBe(
      "phase-diversity-app does not answer"
    );
    expect(api(502, "").title).toBe("phase-diversity-app does not answer");
  });
});
