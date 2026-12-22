import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LogCapture } from "./logCapture";

describe("LogCapture", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("keeps the lines that come after the response", async () => {
    const capture = new LogCapture();
    capture.push("before the run");
    capture.start();
    capture.push("Iteration 1");
    const finished = capture.finish();
    setTimeout(() => capture.push("  Defocus : 7.2"), 150);
    setTimeout(() => capture.push("last"), 300);
    await vi.advanceTimersByTimeAsync(600);
    expect(await finished).toEqual(["Iteration 1", "  Defocus : 7.2", "last"]);
    capture.push("of the next preview");
    expect(capture.getLines()).toHaveLength(3);
  });

  it("does not wait forever for a talkative server", async () => {
    const capture = new LogCapture();
    capture.start();
    const timer = setInterval(() => capture.push("line"), 50);
    const finished = capture.finish();
    await vi.advanceTimersByTimeAsync(1600);
    expect((await finished).length).toBeGreaterThan(20);
    clearInterval(timer);
  });

  it("ignores the greeting of the server, and tells its listeners", () => {
    const capture = new LogCapture();
    const listener = vi.fn();
    capture.start();
    const unsubscribe = capture.subscribe(listener);
    capture.push("✅ Connected to Phase Diversity Backend");
    expect(capture.getLines()).toEqual([]);
    capture.push("a");
    unsubscribe();
    capture.push("b");
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
