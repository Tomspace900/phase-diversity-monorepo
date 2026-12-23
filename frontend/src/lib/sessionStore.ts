import type { Session } from "../types/session";
import { deleteSession, getSession, saveSession, SessionDeletedError } from "./indexedDB";
import { lockSession, type LockSession } from "./sessionLock";

interface Held {
  current: Session;
  /** Last state really written in the browser, null = none */
  saved: Session | null;
  /** Lets another tab open it */
  free: () => void;
}

/**
 * Sessions in memory and their writes, one at a time. Each write contains everything that changed
 * since the last one that SUCCEEDED: what the browser refused (quota) is tried again with the next
 * change or by `retry`, and a promise only resolves once nothing is missing.
 *
 * A session in memory is locked: no other tab can open or delete it (SessionLockedError).
 */
export class SessionStore {
  private held = new Map<string, Held>();
  private opening = new Map<string, Promise<Session | null>>();
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly lock: LockSession = lockSession) {}

  /** Latest state of a session in memory */
  get(id: string): Session | null {
    return this.held.get(id)?.current ?? null;
  }

  /** Read a session and keep it in memory */
  async open(id: string): Promise<Session | null> {
    if (this.held.has(id)) return this.get(id);
    const opening =
      this.opening.get(id) ?? this.read(id).finally(() => void this.opening.delete(id));
    this.opening.set(id, opening);
    return opening;
  }

  private async read(id: string): Promise<Session | null> {
    const free = await this.lock(id);
    try {
      const session = await getSession(id);
      if (session) this.held.set(id, { current: session, saved: session, free });
      else free();
      return session;
    } catch (error) {
      free();
      throw error;
    }
  }

  /** Keep a new session, unless the browser refuses to store it */
  async add(session: Session): Promise<void> {
    const free = await this.lock(session.id);
    this.held.set(session.id, { current: session, saved: null, free });
    try {
      await this.write(session.id);
    } catch (error) {
      this.forget(session.id);
      throw error;
    }
  }

  /** Change a session in memory at once, then write what changed */
  update(session: Session): Promise<void> {
    const held = this.held.get(session.id);
    if (!held) return Promise.reject(new Error("The session is not open"));
    held.current = session;
    return this.write(session.id);
  }

  /** Free the memory, except for what is not written yet */
  release(keep: (string | null)[]): void {
    for (const [id, { current, saved }] of this.held)
      if (current === saved && !keep.includes(id)) this.forget(id);
  }

  async delete(id: string): Promise<void> {
    const free = this.held.has(id) ? null : await this.lock(id);
    try {
      await this.enqueue(async () => {
        await deleteSession(id);
        this.forget(id);
      });
    } finally {
      free?.();
    }
  }

  /** Write again what the browser refused, once there is room. Returns the sessions still refused. */
  async retry(): Promise<string[]> {
    const ids = [...this.held].filter(([, h]) => h.current !== h.saved).map(([id]) => id);
    const results = await Promise.allSettled(ids.map((id) => this.write(id)));
    return ids.filter((id, i) => results[i].status === "rejected" && this.held.has(id));
  }

  private forget(id: string): void {
    this.held.get(id)?.free();
    this.held.delete(id);
  }

  private write(id: string): Promise<void> {
    return this.enqueue(async () => {
      const held = this.held.get(id);
      // Deleted, or already written with a previous change of the queue
      if (!held || held.saved === held.current) return;
      const { current, saved } = held;
      try {
        await saveSession(saved, current);
      } catch (error) {
        if (error instanceof SessionDeletedError) this.forget(id);
        throw error;
      }
      held.saved = current;
    });
  }

  private enqueue(task: () => Promise<void>): Promise<void> {
    const done = this.queue.then(task);
    this.queue = done.catch(() => undefined);
    return done;
  }
}
