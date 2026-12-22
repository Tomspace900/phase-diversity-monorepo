import { describe, expect, it } from "vitest";
import { makeSession } from "./__fixtures__/sessions";
import fixture from "./__fixtures__/orientation.json";
import { toDisplay } from "./plotUtils";
import { makeThumbnail, summarizeSession } from "./sessionSummary";

const rowsOf = ({ shape: [rows, columns], data }: { shape: number[]; data: Float32Array }) =>
  Array.from({ length: rows }, (_, r) => Array.from(data.slice(r * columns, (r + 1) * columns)));

describe("makeThumbnail", () => {
  it("keeps the orientation of diversity.py: row 0 at the bottom of the screen", () => {
    const thumbnail = makeThumbnail(toDisplay(fixture.pattern as number[][]), [0, 1]);
    expect(rowsOf(thumbnail).reverse()).toEqual(fixture.map_screen);
  });

  it("averages large images, in the same orientation", () => {
    const pattern = fixture.pattern as number[][];
    const factor = Math.ceil(129 / Math.min(pattern.length, pattern[0].length));
    const enlarged = pattern.flatMap((row) =>
      Array.from({ length: factor }, () => row.flatMap((v) => Array<number>(factor).fill(v)))
    );
    const { shape, data } = makeThumbnail(toDisplay(enlarged), [0, 1]);
    expect(Math.max(...shape)).toBeLessThanOrEqual(128);
    // First and last values drawn: the corners of the pattern
    const display = toDisplay(pattern);
    expect(data[0]).toBeCloseTo(display[0][0]);
    expect(data[shape[1] - 1]).toBeCloseTo(display[0][display[0].length - 1]);
    expect(data[(shape[0] - 1) * shape[1]]).toBeCloseTo(display[display.length - 1][0]);
  });

  it("draws nothing outside the pupil", () => {
    expect(rowsOf(makeThumbnail([[1, null]], [0, 1]))).toEqual([[1, NaN]]);
  });
});

describe("summarizeSession", () => {
  it("has what the card shows, and reduces an image or a run only once", () => {
    const session = makeSession("a", ["r1", "r2"]);
    const summary = summarizeSession(session);
    expect(summary).toMatchObject({ name: "Session a", imageCount: 2, runCount: 2, wfe: 80 });
    expect(summary.observed?.shape).toEqual([4, 4]);
    const renamed = summarizeSession({ ...session, name: "b" });
    expect(renamed.observed).toBe(summary.observed);
    expect(renamed.phase).toBe(summary.phase);
  });

  it("has no phase when it was not fitted, and no image before the upload", () => {
    const session = makeSession("a", ["r1"]);
    const [run] = session.runs;
    run.flags.phase_flag = false;
    run.response.results.rms_stats.weighted_notiltdef = 0;
    expect(summarizeSession(session)).toMatchObject({ runCount: 1, wfe: null, phase: null });
    expect(summarizeSession({ ...session, images: null, runs: [] })).toMatchObject({
      imageCount: 0,
      runCount: 0,
      observed: null,
    });
  });
});
