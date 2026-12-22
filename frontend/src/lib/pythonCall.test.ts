import { describe, expect, it } from "vitest";
import { DEFAULT_SEARCH_FLAGS, type SearchFlags } from "../types/session";
import { searchCall, type CallStart } from "./pythonCall";

const INITIAL: CallStart = { runNumber: null, modeCount: 10 };

const text = (flags: Partial<SearchFlags>, start = INITIAL) => {
  const { before, args } = searchCall({ ...DEFAULT_SEARCH_FLAGS, ...flags }, start);
  return [before.text, args.map((arg) => arg.join("=")).join(", ")];
};

describe("searchCall", () => {
  it("writes the fitted parameters, the tolerance, and verbose as the backend sends it", () => {
    expect(text({})).toEqual([
      "# starts from zero phase, 10 fitted modes (default)",
      "phase_flag=True, optax_flag=True, amplitude_flag=True, tolerance=1e-5, verbose=True",
    ]);
  });

  it("writes False for the two flags that are on by default in the core", () => {
    const [, args] = text({ phase_flag: false, amplitude_flag: false, optax_flag: false });
    expect(args).toBe("phase_flag=False, amplitude_flag=False, tolerance=1e-5, verbose=True");
  });

  it("writes the other settings when they are used", () => {
    const [, args] = text({ estimate_snr: true, saturation_limit: 60000, tolerance: 2.5e-7 });
    expect(args).toContain("estimate_snr=True, saturation_limit=60000, tolerance=2.5e-7");
  });

  it("starts with the size of the phase vector when it is given", () => {
    const call = searchCall(
      { ...DEFAULT_SEARCH_FLAGS, nb_modes: 30 },
      { ...INITIAL, modeCount: 30 }
    );
    expect(call.before).toEqual({ text: "opt.phase = np.zeros(30)", isComment: false });
  });

  it("starts with the run it continues", () => {
    const start = { runNumber: 5, runModes: 10, modeCount: 10 };
    expect(text({}, start)[0]).toBe("# starts from the result of run 5, 10 fitted modes");
    expect(text({}, { ...start, modeCount: 30 })[0]).toBe(
      "# starts from the result of run 5, 30 fitted modes, 20 added at zero"
    );
    expect(text({ phase_flag: false }, start)[0]).toBe(
      "# starts from the result of run 5, its phase is kept"
    );
  });

  it("never writes a number of modes for the zonal basis", () => {
    expect(text({}, { ...INITIAL, modeCount: null })[0]).toBe(
      "# starts from zero phase, every pupil point is fitted"
    );
  });
});
