import type { Session } from "../types/session";
import { deleteSession, getSession, saveSession } from "./indexedDB";

interface Held {
  current: Session;
  /** Last state really written in the browser, null = none */
  saved: Session | null;
}

/**
 * Sessions in memory and their writes, one at a time. Each write contains everything that changed
 * since the last one that SUCCEEDED: what the browser refused (quota) is tried again with the next
 * change, and a promise only resolves once nothing is missing.
 */
export class SessionStore {
  private held = new Map<string, Held>();
  private queue: Promise<unknown> = Promise.resolve();

  /** Latest state of a session in memory */
  get(id: string): Session | null {
    return this.held.get(id)?.current ?? null;
  }

  /** Latest state of a session, from the browser storage if it is not in memory */
  async read(id: string): Promise<Session | null> {
    return this.get(id) ?? (await getSession(id));
  }

  /** Read a session and keep it in memory */
  async open(id: string): Promise<Session | null> {
    const session = await this.read(id);
    if (session && !this.held.has(id)) this.held.set(id, { current: session, saved: session });
    return this.get(id);
  }

  /** Keep a new session, unless the browser refuses to store it */
  async add(session: Session): Promise<void> {
    this.held.set(session.id, { current: session, saved: null });
    try {
      await this.write(session.id);
    } catch (error) {
      this.held.delete(session.id);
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
      if (current === saved && !keep.includes(id)) this.held.delete(id);
  }

  async delete(id: string): Promise<void> {
    await this.enqueue(async () => {
      await deleteSession(id);
      this.held.delete(id);
    });
  }

  private write(id: string): Promise<void> {
    return this.enqueue(async () => {
      const held = this.held.get(id);
      // Deleted, or already written with a previous change of the queue
      if (!held || held.saved === held.current) return;
      const { current, saved } = held;
      await saveSession(saved, current);
      held.saved = current;
    });
  }

  private enqueue(task: () => Promise<void>): Promise<void> {
    const done = this.queue.then(task);
    this.queue = done.catch(() => undefined);
    return done;
  }
}
