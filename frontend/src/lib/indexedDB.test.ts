import { IDBFactory, IDBObjectStore } from "fake-indexeddb";
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "../types/session";
import { asStored, makeFullRun, makeSession } from "./__fixtures__/sessions";
import {
  deleteSession,
  getSession,
  listSessions,
  saveSession,
  SessionDeletedError,
} from "./indexedDB";
import { SessionLockedError, type LockSession } from "./sessionLock";
import { SessionStore } from "./sessionStore";

const stored = (session: Session): Session => ({ ...session, runs: session.runs.map(asStored) });

/** Names of the stores written, in order, one per record */
const spyOnWrites = () => {
  const writes: string[] = [];
  const put = IDBObjectStore.prototype.put;
  const spy = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (
    this: IDBObjectStore,
    ...args
  ) {
    writes.push(this.name);
    return put.apply(this, args);
  });
  return { writes, spy };
};

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});
afterEach(() => {
  vi.restoreAllMocks();
});

it("starts from an empty storage when the schema changes", async () => {
  await new Promise<void>((resolve) => {
    const request = indexedDB.open("phase-diversity-db", 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("sessions", { keyPath: "id" }).put({ id: "old" });
    request.onsuccess = () => {
      request.result.close();
      resolve();
    };
  });
  expect(await listSessions()).toEqual([]);
});

describe("saveSession", () => {
  it("rewrites neither the runs nor the images when the setup changes", async () => {
    const session = makeSession("a", ["r1", "r2"]);
    await saveSession(null, session);
    const { writes } = spyOnWrites();
    const renamed = { ...session, name: "New name" };
    await saveSession(session, renamed);
    expect(writes).toEqual(["sessions"]);
    expect(await getSession("a")).toEqual(stored(renamed));
  });

  it("writes one record for a new run and keeps the order after a deletion", async () => {
    const first = makeSession("a", ["r1", "r2", "r3"]);
    await saveSession(null, first);
    const { writes } = spyOnWrites();
    const second = { ...first, runs: [first.runs[0], first.runs[2]] };
    await saveSession(first, second);
    expect(writes).toEqual(["sessions"]);
    const third = { ...second, runs: [...second.runs, makeFullRun("a-first-by-name", 9)] };
    await saveSession(second, third);
    expect(writes).toEqual(["sessions", "sessions", "runs"]);
    expect(await getSession("a")).toEqual(stored(third));
  });

  it("keeps a changed run at its place", async () => {
    const session = makeSession("a", ["r1", "r2"]);
    await saveSession(null, session);
    const changed = { ...session, runs: [{ ...session.runs[0], log: ["end"] }, session.runs[1]] };
    await saveSession(session, changed);
    expect((await getSession("a"))?.runs.map((r) => [r.id, r.log])).toEqual([
      ["r1", ["end"]],
      ["r2", undefined],
    ]);
  });

  it("marks a run without writing its maps again, and keeps the numbers after a deletion", async () => {
    const session = makeSession("a", ["r1", "r2", "r3"]);
    await saveSession(null, session);
    const { writes } = spyOnWrites();
    const marked: Session = { ...session, marks: { r3: "good" } };
    await saveSession(session, marked);
    expect(writes).toEqual(["sessions"]);
    await saveSession(marked, { ...marked, runs: [session.runs[0], session.runs[2]] });
    const read = await getSession("a");
    expect(read?.runs.map((run) => run.number)).toEqual([1, 3]);
    expect([read?.next_run_number, read?.marks]).toEqual([4, { r3: "good" }]);
  });

  it("replaces all the images", async () => {
    const session = makeSession("a");
    await saveSession(null, session);
    if (!session.images) throw new Error("no images");
    const fewer = { ...session, images: { ...session.images, images: [[[1.1, 2.2]]] } };
    await saveSession(session, fewer);
    expect(await getSession("a")).toEqual(fewer);
  });

  it("deletes a session with its runs and images, and nothing of another one", async () => {
    const other = makeSession("b", ["r2"]);
    await saveSession(null, makeSession("a", ["r1"]));
    await saveSession(null, other);
    await deleteSession("a");
    expect(await getSession("a")).toBeNull();
    expect(await getSession("b")).toEqual(stored(other));
    await saveSession(null, { ...makeSession("a"), images: null });
    expect((await getSession("a"))?.runs).toEqual([]);
  });
});

it("does not bring back a session deleted elsewhere", async () => {
  const session = makeSession("a", ["r1"]);
  await saveSession(null, session);
  await deleteSession("a");
  await expect(saveSession(session, { ...session, name: "Late" })).rejects.toThrow(
    SessionDeletedError
  );
  expect(await listSessions()).toEqual([]);
});

describe("SessionStore", () => {
  const refuseRuns = () => {
    const put = IDBObjectStore.prototype.put;
    vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (
      this: IDBObjectStore,
      ...args
    ) {
      if (this.name === "runs") throw new DOMException("Full", "QuotaExceededError");
      return put.apply(this, args);
    });
  };

  it("stays unsaved while a refused run is missing, then writes it with the next change", async () => {
    const store = new SessionStore();
    const session = makeSession("a");
    await store.add(session);

    refuseRuns();
    const withRun = { ...session, runs: [makeFullRun("r1")] };
    await expect(store.update(withRun)).rejects.toThrow();
    const renamed = { ...withRun, name: "Renamed" };
    await expect(store.update(renamed)).rejects.toThrow();
    // Left for another session, then opened again: the run is still there
    store.release([]);
    expect(await store.open("a")).toBe(renamed);

    vi.restoreAllMocks();
    await store.update({ ...renamed, name: "Again" });
    expect(await getSession("a")).toEqual(stored({ ...renamed, name: "Again" }));
  });

  it("deletes runs even when the browser is full: it makes room for the refused one", async () => {
    const store = new SessionStore();
    const session = makeSession("a", ["r1", "r2"]);
    await store.add(session);

    refuseRuns();
    const r3 = makeFullRun("r3", 9);
    const withRun = { ...session, runs: [...session.runs, r3] };
    await expect(store.update(withRun)).rejects.toThrow();
    const lighter = { ...withRun, runs: [session.runs[1], r3] };
    await expect(store.update(lighter)).rejects.toThrow();
    expect((await getSession("a"))?.runs.map((r) => r.id)).toEqual(["r2"]);
    expect(store.get("a")?.runs.map((r) => r.id)).toEqual(["r2", "r3"]);

    vi.restoreAllMocks();
    await store.update({ ...lighter, name: "Again" });
    expect(await getSession("a")).toEqual(stored({ ...lighter, name: "Again" }));
  });

  it("writes the refused run once another session is deleted, even if it is no longer open", async () => {
    const store = new SessionStore();
    const session = makeSession("a");
    await store.add(session);
    await store.add(makeSession("b", []));

    refuseRuns();
    const withRun = { ...session, runs: [makeFullRun("r1")] };
    await expect(store.update(withRun)).rejects.toThrow();
    store.release([]);
    expect(await store.retry()).toEqual(["a"]);

    vi.restoreAllMocks();
    await store.delete("b");
    expect(await store.retry()).toEqual([]);
    expect(await getSession("a")).toEqual(stored(withRun));
  });

  it("opens a session in one tab at a time", async () => {
    const taken = new Set<string>();
    const lock: LockSession = async (id) => {
      if (taken.has(id)) throw new SessionLockedError();
      taken.add(id);
      return () => void taken.delete(id);
    };
    const [tabA, tabB] = [new SessionStore(lock), new SessionStore(lock)];
    const session = makeSession("a", ["r1"]);
    await tabA.add(session);
    await expect(tabB.open("a")).rejects.toThrow(SessionLockedError);
    await expect(tabB.delete("a")).rejects.toThrow(SessionLockedError);

    await tabA.update({ ...session, next_run_number: 3 });
    tabA.release([]);
    const [first, second] = await Promise.all([tabB.open("a"), tabB.open("a")]);
    expect(first?.next_run_number).toBe(3);
    expect(second).toBe(first);

    await tabB.delete("a");
    expect(await tabA.open("a")).toBeNull();
    expect(taken.size).toBe(0);
  });

  it("writes changes of the same tick together", async () => {
    const store = new SessionStore();
    const session = makeSession("a", ["r1"]);
    await store.add(session);
    const { writes } = spyOnWrites();
    await Promise.all(["1", "2", "3"].map((name) => store.update({ ...session, name })));
    expect(writes).toEqual(["sessions"]);
    expect((await getSession("a"))?.name).toBe("3");
  });

  it("does not bring a deleted session back", async () => {
    const store = new SessionStore();
    const session = makeSession("a");
    await store.add(session);
    const deleted = store.delete("a");
    const late = store.update({ ...session, runs: [makeFullRun("r1")] });
    await Promise.all([deleted, late]);
    expect(await getSession("a")).toBeNull();
    expect(await listSessions()).toEqual([]);
  });

  it("frees the saved sessions and reads them again", async () => {
    const store = new SessionStore();
    const session = makeSession("a", ["r1"]);
    await store.add(session);
    store.release(["a"]);
    expect(store.get("a")).toBe(session);
    store.release([]);
    expect(store.get("a")).toBeNull();
    expect(await store.open("a")).toEqual(stored(session));
  });
});
