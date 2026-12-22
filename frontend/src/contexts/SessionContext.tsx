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
  IndexedDBError,
  deleteFavoriteConfig as deleteFavoriteConfigFromDB,
  getAllFavoriteConfigs,
  listSessions,
  saveFavoriteConfig as saveFavoriteConfigToDB,
} from "../lib/indexedDB";
import { configForImages, imageSources, type DatasetChange } from "../lib/dataset";
import { download } from "../lib/download";
import { newId } from "../lib/newId";
import { seedFromRun } from "../lib/runStart";
import { backupToBlob, readSessionFile, sessionToBlob } from "../lib/sessionFile";
import { sessionName, UNTITLED } from "../lib/sessionName";
import { SessionStore } from "../lib/sessionStore";
import { summarizeSession } from "../lib/sessionSummary";
import {
  type AnalysisRun,
  type CachedPreview,
  type FavoriteConfig,
  type OpticalConfig,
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
  /** The browser refused to store the last changes of the current session (no space left) */
  isUnsaved: boolean;

  // Session management
  /** Open a new session, without images: the one already waiting for its first file, if any */
  createSession: () => Promise<void>;
  loadSession: (id: string) => Promise<void>;
  unsetCurrentSession: () => void;
  deleteSession: (id: string) => Promise<void>;

  // Session data updates
  updateSessionConfig: (config: OpticalConfig) => Promise<void>;
  /** Replace the images; the defocus follows, and the first file gives its name to the session */
  updateSessionImages: (change: DatasetChange) => Promise<void>;
  /** For the session it was computed for, which may no longer be the open one */
  updateSessionPreview: (sessionId: string, preview: CachedPreview) => Promise<void>;

  // Analysis
  runAnalysis: (flags: SearchFlags, options: RunOptions) => Promise<AnalysisRun>;
  cancelAnalysis: () => Promise<void>;
  deleteRun: (runId: string) => Promise<void>;

  // Favorites
  /** Returns the id of the new favorite */
  saveFavoriteConfig: (name: string, config: OpticalConfig) => Promise<string>;
  deleteFavoriteConfig: (id: string) => Promise<void>;

  // Import/Export
  exportSession: (id: string) => Promise<void>;
  importSession: (file: File) => Promise<void>;
  exportAllSessions: () => Promise<void>;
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

  const showSession = useCallback(
    (session: Session | null): void => {
      currentIdRef.current = session?.id ?? null;
      store.release([currentIdRef.current, analysisSessionIdRef.current]);
      setCurrentSession(session);
      if (session) localStorage.setItem(CURRENT_SESSION_ID_KEY, session.id);
      else localStorage.removeItem(CURRENT_SESSION_ID_KEY);
    },
    [store]
  );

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
        .then(() =>
          setUnsavedIds((ids) =>
            ids.has(updated.id) ? new Set([...ids].filter((other) => other !== updated.id)) : ids
          )
        )
        .catch((err) => {
          console.error(errorLabel, err);
          setUnsavedIds((ids) => new Set(ids).add(updated.id));
        });

      const summary = summarizeSession(updated);
      setSessions((prev) => prev.map((s) => (s.id === updated.id ? summary : s)));
      if (currentIdRef.current === updated.id) setCurrentSession(updated);
    },
    [store]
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
          const session = isListed ? await store.open(currentSessionId) : null;
          // Reading a large session takes a moment: the user may have left it meanwhile
          if (localStorage.getItem(CURRENT_SESSION_ID_KEY) === currentSessionId)
            showSession(session);
        }
      } catch (error) {
        console.error("Error loading data from IndexedDB:", error);
        setLoadError(error instanceof Error ? error.message : String(error));
      } finally {
        setIsLoading(false);
      }
    };

    loadData();
  }, [showSession, store]);

  const createSession = useCallback(async (): Promise<void> => {
    const waiting = sessionsRef.current.find((s) => s.imageCount === 0 && s.runCount === 0);
    if (waiting) {
      showSession(await store.open(waiting.id));
      return;
    }
    const now = new Date().toISOString();
    const session: Session = {
      id: newId(),
      name: UNTITLED,
      created_at: now,
      updated_at: now,
      images: null,
      currentConfig: null,
      lastPreview: null,
      runs: [],
    };
    await store.add(session);
    setSessions((prev) => [...prev, summarizeSession(session)]);
    showSession(session);
  }, [showSession, store]);

  const loadSession = useCallback(
    async (id: string): Promise<void> => {
      const session = await store.open(id);
      if (!session) throw new Error("This session no longer exists");
      showSession(session);
    },
    [showSession, store]
  );

  const unsetCurrentSession = useCallback(() => showSession(null), [showSession]);

  const deleteSession = useCallback(
    async (id: string): Promise<void> => {
      await store.delete(id);
      setSessions((prev) => prev.filter((s) => s.id !== id));
      if (currentIdRef.current === id) showSession(null);
    },
    [showSession, store]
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
    async (change: DatasetChange): Promise<void> => {
      const { images } = change;
      updateCurrentSession((current) => {
        const taken = sessionsRef.current.filter((s) => s.id !== current.id).map((s) => s.name);
        const isNamed = current.name !== UNTITLED;
        const sameSize =
          String(images?.stats.shape.slice(1)) === String(current.images?.stats.shape.slice(1));
        return {
          ...current,
          images,
          currentConfig: configForImages(current.currentConfig, change),
          lastPreview: sameSize ? current.lastPreview : null,
          name: images
            ? isNamed
              ? current.name
              : sessionName(images.image_info[0].source_file, taken)
            : current.runs.length > 0
              ? current.name
              : UNTITLED,
        };
      }, "Failed to save session images:");
    },
    [updateCurrentSession]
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
          timestamp: new Date().toISOString(),
          parent_run_id: parent?.id,
          images: imageSources(session.images),
          config,
          flags: { ...flags },
          response,
          log: log?.length ? log : undefined,
        };

        // Added to the latest state of the session: edits made during the run are kept
        updateSession(
          session.id,
          (latest) => ({ ...latest, runs: [...latest.runs, run] }),
          "Failed to save analysis run:"
        );

        return run;
      } finally {
        analysisJobIdRef.current = null;
        analysisSessionIdRef.current = null;
      }
    },
    [store, updateSession]
  );

  const cancelAnalysis = useCallback(async (): Promise<void> => {
    const jobId = analysisJobIdRef.current;
    if (jobId) await cancelJob(jobId);
  }, []);

  const deleteRun = useCallback(
    async (runId: string): Promise<void> => {
      updateCurrentSession(
        (current) => ({ ...current, runs: current.runs.filter((r) => r.id !== runId) }),
        "Failed to save after deleting run:"
      );
    },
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

  const exportSession = useCallback(
    async (id: string): Promise<void> => {
      const session = await store.read(id);
      if (!session) return;
      download(
        sessionToBlob(session),
        `session_${session.name}_${new Date().toISOString()}.json`,
        "application/json"
      );
    },
    [store]
  );

  const importSession = useCallback(
    async (file: File): Promise<void> => {
      try {
        const session = await readSessionFile(file);
        const imported: Session = {
          ...session,
          id: newId(),
          name: `${session.name} (imported)`,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };

        await store.add(imported);
        setSessions((prev) => [...prev, summarizeSession(imported)]);
        showSession(imported);
      } catch (error) {
        console.error("Error importing session:", error);
        alert(
          error instanceof IndexedDBError
            ? "Failed to import session: the browser refused to store it (probably no space left)."
            : "Failed to import session. Please check the file format."
        );
      }
    },
    [showSession, store]
  );

  const exportAllSessions = useCallback(async (): Promise<void> => {
    async function* everySession(): AsyncGenerator<Session> {
      for (const { id } of sessions) {
        const session = await store.read(id);
        if (session) yield session;
      }
    }
    download(
      await backupToBlob(everySession(), favoriteConfigs),
      `phase_diversity_backup_${new Date().toISOString()}.json`,
      "application/json"
    );
  }, [sessions, favoriteConfigs, store]);

  const value: SessionContextType = {
    // Read-only state
    sessions,
    currentSession,
    favoriteConfigs,
    isLoading,
    loadError,
    isUnsaved: currentSession !== null && unsavedIds.has(currentSession.id),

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
    deleteRun,

    // Favorites
    saveFavoriteConfig,
    deleteFavoriteConfig,

    // Import/Export
    exportSession,
    importSession,
    exportAllSessions,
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
