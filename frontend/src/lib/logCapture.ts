/**
 * Lines printed by the core during a run. The websocket and the response of the run are two
 * separate channels: `finish` waits until no line has come for a moment, so that the last ones
 * are never lost.
 */
const QUIET_MS = 200;
const MAX_WAIT_MS = 1500;

/** Greeting of the server at each connection, not printed by the core */
const GREETING = "Connected to Phase Diversity Backend";

export class LogCapture {
  private lines: string[] = [];
  private active = false;
  private lastPush = 0;
  private listeners = new Set<() => void>();

  start = (): void => {
    this.lines = [];
    this.active = true;
    this.lastPush = Date.now();
    this.notify();
  };

  push = (line: string): void => {
    if (!this.active || line.includes(GREETING)) return;
    this.lines = [...this.lines, line];
    this.lastPush = Date.now();
    this.notify();
  };

  finish = async (): Promise<string[]> => {
    const deadline = Date.now() + MAX_WAIT_MS;
    this.lastPush = Date.now();
    for (;;) {
      const now = Date.now();
      const wait = Math.min(this.lastPush + QUIET_MS, deadline) - now;
      if (wait <= 0) break;
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
    this.active = false;
    return this.lines;
  };

  getLines = (): string[] => this.lines;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private notify() {
    this.listeners.forEach((listener) => listener());
  }
}
