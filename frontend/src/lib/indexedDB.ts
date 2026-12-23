/**
 * Browser storage. One record per run and per uploaded image, and one light record per session:
 * Chromium refuses a record above about 130 MB, and a change of the setup must not rewrite the runs.
 */
import {
  type AnalysisRun,
  type FavoriteConfig,
  type ParsedImages,
  type Session,
  type SessionSummary,
} from "../types/session";
import { summarizeSession } from "./sessionSummary";
import { packArray, packRun, unpackArray, unpackRun, type PackedArray } from "./storedArrays";

const DB_NAME = "phase-diversity-db";
const DB_VERSION = 8;

const STORE_SESSIONS = "sessions";
const STORE_IMAGES = "images";
const STORE_RUNS = "runs";
const STORE_FAVORITES = "favorite_configs";
const INDEX_TIMESTAMP = "timestamp";

/** Session without its runs and without the pixels of its images */
interface SessionRecord extends Omit<Session, "images" | "runs"> {
  images: Omit<ParsedImages, "images"> | null;
  /** Written with the session, so that the list never reads a run or an image */
  summary: SessionSummary;
}

interface ImageRecord {
  session_id: string;
  index: number;
  pixels: PackedArray;
}

/** The key starts with the session: deleting it deletes a range of keys */
interface RunRecord extends AnalysisRun {
  session_id: string;
}

class IndexedDBError extends Error {
  constructor(
    message: string,
    public cause?: unknown
  ) {
    super(message);
    this.name = "IndexedDBError";
  }
}

/** Deleted elsewhere: writing only what changed would bring it back without its images and runs */
export class SessionDeletedError extends Error {
  constructor() {
    super("This session was deleted in another tab");
    this.name = "SessionDeletedError";
  }
}

/** Every key [sessionId, …] */
const ofSession = (id: string): IDBKeyRange => IDBKeyRange.bound([id], [id, []]);

const toSessionRecord = (session: Session): SessionRecord => {
  const { images: parsed, runs: _runs, ...rest } = session;
  const light = { ...rest, summary: summarizeSession(session) };
  if (!parsed) return { ...light, images: null };
  const { images: _pixels, ...info } = parsed;
  return { ...light, images: info };
};

const toImageRecords = (session: Session): ImageRecord[] =>
  (session.images?.images ?? []).map((image, index) => ({
    session_id: session.id,
    index,
    // Sent back to the core at each run: never rounded
    pixels: packArray(image, "exact"),
  }));

const toRunRecord = (session_id: string, run: AnalysisRun): RunRecord => ({
  ...packRun(run),
  session_id,
});

const toRun = ({ session_id: _session, ...run }: RunRecord): AnalysisRun => unpackRun(run);

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) {
      reject(
        new IndexedDBError(
          "IndexedDB not available. Please use a modern browser or disable private browsing mode."
        )
      );
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onerror = () => {
      reject(new IndexedDBError("Failed to open database", request.error));
    };

    request.onsuccess = () => {
      resolve(request.result);
    };

    // No migration while the app is in development: a new schema starts from an empty storage
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const name of Array.from(db.objectStoreNames)) db.deleteObjectStore(name);

      db.createObjectStore(STORE_SESSIONS, { keyPath: "id" });
      db.createObjectStore(STORE_FAVORITES, { keyPath: "id" });
      db.createObjectStore(STORE_IMAGES, { keyPath: ["session_id", "index"] });
      // The order of the runs is the one of their timestamps
      db.createObjectStore(STORE_RUNS, { keyPath: ["session_id", "id"] }).createIndex(
        INDEX_TIMESTAMP,
        ["session_id", "timestamp"]
      );
    };
  });
}

const resultOf = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/** Resolves once the transaction is committed: the quota is only checked at its end */
const inTransaction = async <T>(
  stores: string[],
  mode: IDBTransactionMode,
  errorLabel: string,
  work: (transaction: IDBTransaction) => Promise<T>
): Promise<T> => {
  const db = await openDB();
  try {
    const transaction = db.transaction(stores, mode);
    const committed = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
    });
    const worked = work(transaction).catch((error) => {
      // An exception outside a request (record too large) would let the rest be committed
      try {
        transaction.abort();
      } catch {
        // Already aborted by the request that failed
      }
      throw error;
    });
    const [result] = await Promise.all([worked, committed]);
    return result;
  } catch (error) {
    if (error instanceof SessionDeletedError) throw error;
    throw new IndexedDBError(errorLabel, error);
  } finally {
    db.close();
  }
};

export const listSessions = (): Promise<SessionSummary[]> =>
  inTransaction([STORE_SESSIONS], "readonly", "Failed to get all sessions", async (t) => {
    const records: SessionRecord[] = await resultOf(t.objectStore(STORE_SESSIONS).getAll());
    return records.map((record) => record.summary);
  });

export const getSession = (id: string): Promise<Session | null> =>
  inTransaction(
    [STORE_SESSIONS, STORE_IMAGES, STORE_RUNS],
    "readonly",
    "Failed to get session",
    async (transaction) => {
      const record: SessionRecord | undefined = await resultOf(
        transaction.objectStore(STORE_SESSIONS).get(id)
      );
      if (!record) return null;

      // One record at a time: the whole session at once would double the memory needed
      const imageStore = transaction.objectStore(STORE_IMAGES);
      const pixels: number[][][] = [];
      if (record.images)
        for (const key of await resultOf(imageStore.getAllKeys(ofSession(id)))) {
          const image: ImageRecord = await resultOf(imageStore.get(key));
          pixels.push(unpackArray(image.pixels));
        }

      const runStore = transaction.objectStore(STORE_RUNS);
      const runs: AnalysisRun[] = [];
      for (const key of await resultOf(runStore.index(INDEX_TIMESTAMP).getAllKeys(ofSession(id))))
        runs.push(toRun(await resultOf(runStore.get(key))));

      const { summary: _summary, images, ...light } = record;
      return { ...light, images: images && { ...images, images: pixels }, runs };
    }
  );

/**
 * Write what differs between two states of a session, compared by reference: `before` is the last
 * state written (null = new session). SessionDeletedError if it is no longer stored.
 */
export const saveSession = async (before: Session | null, after: Session): Promise<void> => {
  const { id } = after;
  const known = new Set(before?.runs);
  const kept = new Set(after.runs.map((run) => run.id));
  const newRuns = after.runs.filter((run) => !known.has(run));
  const deletedRuns = (before?.runs ?? []).filter((run) => !kept.has(run.id));
  const hasNewImages = after.images?.images !== before?.images?.images;

  // Committed first: when the browser is full, a refused run must not cancel the deletions that
  // would make room for it
  if (deletedRuns.length > 0)
    await inTransaction([STORE_RUNS], "readwrite", "Failed to delete runs", async (transaction) => {
      const store = transaction.objectStore(STORE_RUNS);
      for (const run of deletedRuns) await resultOf(store.delete([id, run.id]));
    });

  const stores = [STORE_SESSIONS];
  if (hasNewImages) stores.push(STORE_IMAGES);
  if (newRuns.length > 0) stores.push(STORE_RUNS);

  await inTransaction(stores, "readwrite", "Failed to save session", async (transaction) => {
    const sessions = transaction.objectStore(STORE_SESSIONS);
    if (before && (await resultOf(sessions.getKey(id))) === undefined)
      throw new SessionDeletedError();
    await resultOf(sessions.put(toSessionRecord(after)));

    if (hasNewImages) {
      const store = transaction.objectStore(STORE_IMAGES);
      await resultOf(store.delete(ofSession(id)));
      for (const record of toImageRecords(after)) await resultOf(store.put(record));
    }

    if (newRuns.length > 0) {
      const store = transaction.objectStore(STORE_RUNS);
      for (const run of newRuns) await resultOf(store.put(toRunRecord(id, run)));
    }
  });
};

export const deleteSession = (id: string): Promise<void> =>
  inTransaction(
    [STORE_SESSIONS, STORE_IMAGES, STORE_RUNS],
    "readwrite",
    "Failed to delete session",
    async (transaction) => {
      await resultOf(transaction.objectStore(STORE_SESSIONS).delete(id));
      await resultOf(transaction.objectStore(STORE_IMAGES).delete(ofSession(id)));
      await resultOf(transaction.objectStore(STORE_RUNS).delete(ofSession(id)));
    }
  );

export const getAllFavoriteConfigs = (): Promise<FavoriteConfig[]> =>
  inTransaction([STORE_FAVORITES], "readonly", "Failed to get all favorite configs", (t) =>
    resultOf(t.objectStore(STORE_FAVORITES).getAll())
  );

export const saveFavoriteConfig = (config: FavoriteConfig): Promise<void> =>
  inTransaction([STORE_FAVORITES], "readwrite", "Failed to save favorite config", async (t) => {
    await resultOf(t.objectStore(STORE_FAVORITES).put(config));
  });

export const deleteFavoriteConfig = (id: string): Promise<void> =>
  inTransaction([STORE_FAVORITES], "readwrite", "Failed to delete favorite config", (t) =>
    resultOf(t.objectStore(STORE_FAVORITES).delete(id))
  );
