/** A session is open in one tab at a time: each tab has its own copy, and would write over the other */

/** Another tab that reloads or closes the session frees it in a moment */
const WAIT_MS = 1000;

export class SessionLockedError extends Error {
  constructor() {
    super("This session is open in another tab. Close it there first.");
    this.name = "SessionLockedError";
  }
}

/** Gives the function that frees the session. Closing the tab frees it too. */
export type LockSession = (id: string) => Promise<() => void>;

export const lockSession: LockSession = (id) =>
  new Promise((resolve, reject) => {
    // Missing when the app is opened from another machine (http): no protection then
    if (!globalThis.navigator?.locks) {
      resolve(() => undefined);
      return;
    }
    navigator.locks
      .request(
        `session ${id}`,
        { signal: AbortSignal.timeout(WAIT_MS) },
        () => new Promise<void>((free) => resolve(free))
      )
      .catch((error: unknown) =>
        reject(
          error instanceof DOMException && error.name === "TimeoutError"
            ? new SessionLockedError()
            : error
        )
      );
  });
