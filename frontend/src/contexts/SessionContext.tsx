import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { cancelJob, searchPhase } from "../api";
import {
  deleteFavoriteConfig as deleteFavoriteConfigFromDB,
  getAllFavoriteConfigs,
  listSessions,
  saveFavoriteConfig as saveFavoriteConfigToDB,
  SessionDeletedError,
} from "../lib/indexedDB";
import { configForImages, type DatasetChange } from "../lib/dataset";
import { newId } from "../lib/newId";
import { seedFromRun } from "../lib/runStart";
import { SessionLockedError } from "../lib/sessionLock";
import { nameAfterChange, UNTITLED } from "../lib/sessionName";
import { SessionStore } from "../lib/sessionStore";
import { summarizeSession } from "../lib/sessionSummary";
import {
  type AnalysisRun,
  type CachedPreview,
  type FavoriteConfig,
  type OpticalConfig,
  type ParsedImages,
  type RunMark,
  type SearchFlags,
  type Session,
  type SessionSummary,
} from "../types/session";

export interface RunOptions {
  /** Run whose result seeds this one (its parent), null = initial setup */
  startRunId: string | null;
  /** Answer "yes" to the confirmations of the core */
  force?: boolean;
  /** Called once the result is there: the log lines to store with the run */
  collectLog?: () => Promise<string[]>;
}

interface SessionContextType {
  // Read-only state
  /** Every session, without its images and maps: only the current one is entirely in memory */
  sessions: SessionSummary[];
  currentSession: Session | null;
  favoriteConfigs: FavoriteConfig[];
  isLoading: boolean;
  /** The sessions stored in the browser could not be read */
  loadError: string | null;
  /** The browser refused to store the last changes of a session, open or not (no space left) */
  isUnsaved: boolean;

  // Session management
  /**
   * Open a new session, without images. Without a name it takes the one of its first file, and a
   * session already waiting for this file is opened again.
   */
  createSession: (name?: string) => Promise<void>;
  loadSession: (id: string) => Promise<void>;
  unsetCurrentSession: () => void;
  deleteSession: (id: string) => Promise<void>;

  // Session data updates
  updateSessionConfig: (config: OpticalConfig) => Promise<void>;
  /**
   * Replace the images; the defocus follows, and the first file gives its name to the session.
   * Refused once the session has a run: its runs all have the same images. For a given session,
   * which may no longer be the open one. Returns the problems of the change.
   */
  updateSessionImages: (
    sessionId: string,
    changeOf: (images: ParsedImages | null) => DatasetChange
  ) => Promise<string[]>;
  /** For the session it was computed for, which may no longer be the open one */
  updateSessionPreview: (sessionId: string, preview: CachedPreview) => Promise<void>;

  // Analysis
  runAnalysis: (flags: SearchFlags, options: RunOptions) => Promise<AnalysisRun>;
  cancelAnalysis: () => Promise<void>;
  /** Delete runs: a run always goes with every run started from it. Refused during a run. */
  deleteRuns: (runIds: string[]) => void;
  /** null = neutral */
  markRun: (runId: string, mark: RunMark | null) => void;

  // Favorites
  /** Returns the id of the new favorite */
  saveFavoriteConfig: (name: string, config: OpticalConfig) => Promise<string>;
  deleteFavoriteConfig: (id: string) => Promise<void>;
}

const SessionContext = createContext<SessionContextType | undefined>(undefined);

const CURRENT_SESSION_ID_KEY = "current_session_id";

export const SessionProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [currentSession, setCurrentSession] = useState<Session | null>(null);
  const [favoriteConfigs, setFavoriteConfigs] = useState<FavoriteConfig[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [unsavedIds, setUnsavedIds] = useState<ReadonlySet<string>>(new Set());
  // Backend job id of the running analysis (to cancel it)
  const analysisJobIdRef = useRef<string | null>(null);

  // Latest state of the open sessions, read by async actions without side effects in state updaters
  const [store] = useState(() => new SessionStore());
  const currentIdRef = useRef<string | null>(null);
  // Session of the running analysis: kept in memory until its result is there
  const analysisSessionIdRef = useRef<string | null>(null);
  const sessionsRef = useRef<SessionSummary[]>([]);
  useEffect(() => {
    sessionsRef.current = sessions;
  }, [sessions]);

  /** Sessions left and written: another tab can open them */
  const releaseUnused = useCallback(
    () => store.release([currentIdRef.current, analysisSessionIdRef.current]),
    [store]
  );

  const showSession = useCallback(
    (session: Session | null): void => {
      currentIdRef.current = session?.id ?? null;
      releaseUnused();
      setCurrentSession(session);
      if (session) localStorage.setItem(CURRENT_SESSION_ID_KEY, session.id);
      else localStorage.removeItem(CURRENT_SESSION_ID_KEY);
    },
    [releaseUnused]
  );

  /** Take a deleted session off the list, and close it */
  const removeSession = useCallback(
    (id: string): void => {
      setSessions((prev) => prev.filter((s) => s.id !== id));
      setUnsavedIds((ids) => new Set([...ids].filter((other) => other !== id)));
      if (currentIdRef.current === id) showSession(null);
    },
    [showSession]
  );

  /** After a deletion: there may be room for what the browser refused, whatever its session */
  const retryUnsaved = useCallback(async (): Promise<void> => {
    setUnsavedIds(new Set(await store.retry()));
    releaseUnused();
  }, [store, releaseUnused]);

  /**
   * Change an open session: memory at once (several changes in the same tick chain correctly),
   * React state, then the browser storage. Never inside a setState updater: React calls updaters
   * twice in StrictMode.
   */
  const updateSession = useCallback(
    (id: string | null, change: (session: Session) => Session, errorLabel: string): void => {
      const session = id && store.get(id);
      if (!session) return;
      const updated: Session = { ...change(session), updated_at: new Date().toISOString() };

      store
        .update(updated)
        .then(() => {
          setUnsavedIds((ids) =>
            ids.has(updated.id) ? new Set([...ids].filter((other) => other !== updated.id)) : ids
          );
          releaseUnused();
        })
        .catch((err) => {
          console.error(errorLabel, err);
          if (err instanceof SessionDeletedError) removeSession(updated.id);
          else setUnsavedIds((ids) => new Set(ids).add(updated.id));
        });

      const summary = summarizeSession(updated);
      setSessions((prev) => prev.map((s) => (s.id === updated.id ? summary : s)));
      if (currentIdRef.current === updated.id) setCurrentSession(updated);
    },
    [store, releaseUnused, removeSession]
  );

  const updateCurrentSession = useCallback(
    (change: (session: Session) => Session, errorLabel: string): void =>
      updateSession(currentIdRef.current, change, errorLabel),
    [updateSession]
  );

  useEffect(() => {
    const loadData = async () => {
      try {
        const [loadedSessions, loadedFavorites] = await Promise.all([
          listSessions(),
          getAllFavoriteConfigs(),
        ]);

        setSessions(loadedSessions);
        setFavoriteConfigs(loadedFavorites);

        const currentSessionId = localStorage.getItem(CURRENT_SESSION_ID_KEY);
        if (currentSessionId) {
          const isListed = loadedSessions.some((s) => s.id === currentSessionId);
          const session = isListed
            ? await store.open(currentSessionId).catch((error: unknown) => {
                if (error instanceof SessionLockedError) return null;
                throw error;
              })
            : null;
          // Reading a large session takes a moment: the user may have left it meanwhile
          if (localStorage.getItem(CURRENT_SESSION_ID_KEY) === currentSessionId)
            showSession(session);
          else releaseUnused();
        }
      } catch (error) {
        console.error("Error loading data from IndexedDB:", error);
        setLoadError(error instanceof Error ? error.message : String(error));
      } finally {
        setIsLoading(false);
      }
    };

    loadData();
  }, [showSession, releaseUnused, store]);

  const createSession = useCallback(
    async (name?: string): Promise<void> => {
      const waiting = sessionsRef.current.find((s) => s.imageCount === 0 && s.name === UNTITLED);
      if (waiting && !name) {
        // The list may be older than what another tab did: a new session then
        const reopened = await store.open(waiting.id).catch(() => null);
        if (reopened && !reopened.images) {
          showSession(reopened);
          return;
        }
      }
      const now = new Date().toISOString();
      const session: Session = {
        id: newId(),
        name: name ?? UNTITLED,
        is_named: name !== undefined,
        created_at: now,
        updated_at: now,
        images: null,
        currentConfig: null,
        lastPreview: null,
        runs: [],
        next_run_number: 1,
        marks: {},
      };
      await store.add(session);
      setSessions((prev) => [...prev, summarizeSession(session)]);
      showSession(session);
    },
    [showSession, store]
  );

  const loadSession = useCallback(
    async (id: string): Promise<void> => {
      const session = await store.open(id);
      if (!session) {
        removeSession(id);
        throw new Error("This session no longer exists");
      }
      // Another tab may have changed it since the list was read
      const summary = summarizeSession(session);
      setSessions((prev) => prev.map((s) => (s.id === id ? summary : s)));
      showSession(session);
    },
    [showSession, removeSession, store]
  );

  const unsetCurrentSession = useCallback(() => showSession(null), [showSession]);

  const deleteSession = useCallback(
    async (id: string): Promise<void> => {
      await store.delete(id);
      removeSession(id);
      void retryUnsaved();
    },
    [removeSession, retryUnsaved, store]
  );

  const updateSessionConfig = useCallback(
    async (config: OpticalConfig): Promise<void> => {
      updateCurrentSession(
        (current) => ({ ...current, currentConfig: config }),
        "Failed to save session config:"
      );
    },
    [updateCurrentSession]
  );

  const updateSessionImages = useCallback(
    async (
      sessionId: string,
      changeOf: (images: ParsedImages | null) => DatasetChange
    ): Promise<string[]> => {
      const session = await store.open(sessionId);
      if (!session) throw new Error("This session no longer exists.");
      if (session.runs.length > 0 || analysisSessionIdRef.current === sessionId) {
        releaseUnused();
        throw new Error("The images of a session are fixed from its first run on.");
      }
      const change = changeOf(session.images);
      const { images, problems } = change;
      if (images?.images.length === session.images?.images.length) {
        releaseUnused();
        return problems;
      }
      updateSession(
        sessionId,
        (current) => {
          const taken = sessionsRef.current.filter((s) => s.id !== current.id).map((s) => s.name);
          const sameSize =
            String(images?.stats.shape.slice(1)) === String(current.images?.stats.shape.slice(1));
          return {
            ...current,
            images,
            currentConfig: configForImages(current.currentConfig, change),
            lastPreview: sameSize ? current.lastPreview : null,
            name: nameAfterChange(current, images?.image_info[0].source_file ?? null, taken),
          };
        },
        "Failed to save session images:"
      );
      return problems;
    },
    [store, releaseUnused, updateSession]
  );

  const updateSessionPreview = useCallback(
    async (sessionId: string, preview: CachedPreview): Promise<void> => {
      updateSession(
        sessionId,
        (current) => ({ ...current, lastPreview: preview }),
        "Failed to save session preview:"
      );
    },
    [updateSession]
  );

  const runAnalysis = useCallback(
    async (flags: SearchFlags, options: RunOptions): Promise<AnalysisRun> => {
      const session = currentIdRef.current && store.get(currentIdRef.current);
      if (!session) throw new Error("No current session");
      if (!session.images || !session.images.images) {
        throw new Error("Images not loaded in the current session");
      }
      if (!session.currentConfig) {
        throw new Error("Optical config not set up in the current session");
      }
      const parent = options.startRunId
        ? session.runs.find((r) => r.id === options.startRunId)
        : undefined;
      if (options.startRunId && !parent) {
        throw new Error("The run to start from no longer exists");
      }
      const config = parent ? seedFromRun(session.currentConfig, parent) : session.currentConfig;

      const jobId = newId();
      analysisJobIdRef.current = jobId;
      analysisSessionIdRef.current = session.id;
      try {
        const response = await searchPhase({
          images: session.images.images,
          config,
          ...flags,
          force: options.force ?? false,
          job_id: jobId,
        });

        const log = await options.collectLog?.();

        const run: AnalysisRun = {
          id: newId(),
          number: session.next_run_number,
          timestamp: new Date().toISOString(),
          parent_run_id: parent?.id,
          config,
          flags: { ...flags },
          response,
          log: log?.length ? log : undefined,
        };

        // Added to the latest state of the session: edits made during the run are kept
        updateSession(
          session.id,
          (latest) => ({
            ...latest,
            runs: [...latest.runs, run],
            next_run_number: run.number + 1,
          }),
          "Failed to save analysis run:"
        );

        return run;
      } finally {
        analysisJobIdRef.current = null;
        analysisSessionIdRef.current = null;
        releaseUnused();
      }
    },
    [store, releaseUnused, updateSession]
  );

  const cancelAnalysis = useCallback(async (): Promise<void> => {
    const jobId = analysisJobIdRef.current;
    if (jobId) await cancelJob(jobId);
  }, []);

  const deleteRuns = useCallback(
    (runIds: string[]): void => {
      if (analysisSessionIdRef.current === currentIdRef.current) return;
      const gone = new Set(runIds);
      updateCurrentSession(
        (current) => ({
          ...current,
          runs: current.runs.filter((run) => !gone.has(run.id)),
          marks: Object.fromEntries(Object.entries(current.marks).filter(([id]) => !gone.has(id))),
        }),
        "Failed to save after deleting runs:"
      );
      void retryUnsaved();
    },
    [updateCurrentSession, retryUnsaved]
  );

  const markRun = useCallback(
    (runId: string, mark: RunMark | null): void =>
      updateCurrentSession((current) => {
        const { [runId]: _before, ...marks } = current.marks;
        return { ...current, marks: mark ? { ...marks, [runId]: mark } : marks };
      }, "Failed to save the mark of a run:"),
    [updateCurrentSession]
  );

  const saveFavoriteConfig = useCallback(
    async (name: string, config: OpticalConfig): Promise<string> => {
      const favorite: FavoriteConfig = { id: newId(), name, config };
      await saveFavoriteConfigToDB(favorite);
      setFavoriteConfigs((prev) => [...prev, favorite]);
      return favorite.id;
    },
    []
  );

  const deleteFavoriteConfig = useCallback(async (id: string): Promise<void> => {
    await deleteFavoriteConfigFromDB(id);
    setFavoriteConfigs((prev) => prev.filter((f) => f.id !== id));
  }, []);

  const value: SessionContextType = {
    // Read-only state
    sessions,
    currentSession,
    favoriteConfigs,
    isLoading,
    loadError,
    isUnsaved: unsavedIds.size > 0,

    // Session management
    createSession,
    loadSession,
    unsetCurrentSession,
    deleteSession,

    // Session data updates
    updateSessionConfig,
    updateSessionImages,
    updateSessionPreview,

    // Analysis
    runAnalysis,
    cancelAnalysis,
    deleteRuns,
    markRun,

    // Favorites
    saveFavoriteConfig,
    deleteFavoriteConfig,
  };

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export const useSession = (): SessionContextType => {
  const context = useContext(SessionContext);
  if (!context) {
    throw new Error("useSession must be used within a SessionProvider");
  }
  return context;
};
