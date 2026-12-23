import { describe, expect, it } from "vitest";
import type { ConfigInfo, PhaseResults } from "../types/session";
import { makeRun } from "./__fixtures__/runs";
import {
  chi2Label,
  modeNmRms,
  nollIndexOfMode,
  pairSplitWarning,
  zernikeName,
  zernikeOrders,
} from "./runMetrics";

describe("Zernike naming (Noll, as the core's zernike.zer)", () => {
  it("computes (n, m) like zernike.zer", () => {
    expect(zernikeOrders(4)).toEqual({ n: 2, m: 0 });
    expect(zernikeOrders(8)).toEqual({ n: 3, m: 1 });
    expect(zernikeOrders(11)).toEqual({ n: 4, m: 0 });
    expect(zernikeOrders(16)).toEqual({ n: 5, m: 1 });
    expect(zernikeOrders(22)).toEqual({ n: 6, m: 0 });
  });

  it("names modes with their angular factor (even Noll index = cos)", () => {
    expect(zernikeName(2)).toBe("Tip (cos θ, x)");
    expect(zernikeName(3)).toBe("Tilt (sin θ, y)");
    expect(zernikeName(4)).toBe("Defocus");
    expect(zernikeName(6)).toBe("Astigmatism (cos 2θ)");
    expect(zernikeName(7)).toBe("Coma (sin θ, y)");
    expect(zernikeName(8)).toBe("Coma (cos θ, x)");
    expect(zernikeName(11)).toBe("Spherical");
    expect(zernikeName(16)).toBe("2nd coma (cos θ, x)");
    expect(zernikeName(17)).toBe("2nd coma (sin θ, y)");
  });

  it("maps fitted modes to Noll indices only in the zernike basis (starts at Z2)", () => {
    expect(nollIndexOfMode(1, "zernike")).toBe(2);
    expect(nollIndexOfMode(3, "zernike")).toBe(4);
    expect(nollIndexOfMode(1, "eigen")).toBeNull();
  });
});

describe("χ² in a sentence", () => {
  it("says when the SNR puts it on another scale", () => {
    expect(chi2Label(makeRun("a", { chi2: 526.23 }))).toBe("χ²/nfree 526.2");
    expect(chi2Label(makeRun("a", { chi2: 2.8283, snr: true }))).toBe("χ²/nfree 2.828, SNR");
  });
});

describe("equivalent mode pairs", () => {
  const info = { pair_splitting_modes: [8, 20] } as unknown as ConfigInfo;

  it("warns only when the number of modes separates a pair", () => {
    expect(pairSplitWarning(20, info)).toContain("Prefer 19 or 21 modes");
    expect(pairSplitWarning(10, info)).toBeNull();
    expect(pairSplitWarning(20, undefined)).toBeNull();
  });
});

describe("per-mode nm rms shown in the UI", () => {
  const make = (nm: PhaseResults["phase_nm_rms"]) => ({ phase_nm_rms: nm }) as PhaseResults;

  it("is the per_mode array of the backend", () => {
    expect(modeNmRms(make({ weighted: [1, 2, 3, 4], raw: [], per_mode: [9, 8, 7, 4] }))).toEqual([
      9, 8, 7, 4,
    ]);
  });

  it("has no values in the zonal basis", () => {
    expect(modeNmRms(make(null))).toBeNull();
  });
});
