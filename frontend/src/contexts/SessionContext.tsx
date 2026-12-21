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
  deleteSession as deleteSessionFromDB,
  getAllFavoriteConfigs,
  getAllSessions,
  saveFavoriteConfig as saveFavoriteConfigToDB,
  saveSession,
} from "../lib/indexedDB";
import {
  type AnalysisRun,
  type CachedPreview,
  type FavoriteConfig,
  type OpticalConfig,
  type ParsedImages,
  type SearchFlags,
  type Session,
} from "../types/session";

interface SessionContextType {
  // Read-only state
  sessions: Session[];
  currentSession: Session | null;
  favoriteConfigs: FavoriteConfig[];
  isLoading: boolean;
  isAnalysisLoading: boolean;

  // Session management
  createSession: () => Promise<Session>;
  loadSession: (id: string) => Promise<void>;
  unsetCurrentSession: () => void;
  deleteSession: (id: string) => Promise<void>;

  // Session data updates
  updateSessionConfig: (config: OpticalConfig) => Promise<void>;
  updateSessionImages: (images: ParsedImages) => Promise<void>;
  updateSessionPreview: (preview: CachedPreview | null) => Promise<void>;

  // Analysis
  runAnalysis: (flags: SearchFlags, options?: { force?: boolean }) => Promise<AnalysisRun>;
  cancelAnalysis: () => Promise<void>;
  continueFromRun: (runId: string) => Promise<void>;
  resetToInitialConfig: () => Promise<void>;
  deleteRun: (runId: string) => Promise<void>;

  // Favorites
  saveFavoriteConfig: (
    name: string,
    config: OpticalConfig,
    imageCount: number,
    description?: string
  ) => Promise<void>;
  loadFavoriteConfig: (id: string) => Promise<void>;
  deleteFavoriteConfig: (id: string) => Promise<void>;

  // Import/Export
  exportSession: (id: string) => void;
  importSession: (file: File) => Promise<void>;
  exportAllSessions: () => void;
}

const SessionContext = createContext<SessionContextType | undefined>(undefined);

const CURRENT_SESSION_ID_KEY = "current_session_id";

const generateUUID = (): string => {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};

export const SessionProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [currentSession, setCurrentSession] = useState<Session | null>(null);
  const [favoriteConfigs, setFavoriteConfigs] = useState<FavoriteConfig[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isAnalysisLoading, setIsAnalysisLoading] = useState(false);
  // Backend job id of the running analysis (to cancel it)
  const analysisJobIdRef = useRef<string | null>(null);

  // Latest committed state, read by async actions without side effects in state updaters
  const currentSessionRef = useRef<Session | null>(null);
  const sessionsRef = useRef<Session[]>([]);
  useEffect(() => {
    currentSessionRef.current = currentSession;
  }, [currentSession]);
  useEffect(() => {
    sessionsRef.current = sessions;
  }, [sessions]);
  const favoriteConfigsRef = useRef<FavoriteConfig[]>([]);
  useEffect(() => {
    favoriteConfigsRef.current = favoriteConfigs;
  }, [favoriteConfigs]);

  /**
   * Apply a change to the current session: React state + IndexedDB.
   * The new session is computed from the latest committed state (refs) OUTSIDE any
   * setState updater, so saveSession/setSessions never run inside an updater
   * (React calls updaters twice in StrictMode). The refs are advanced immediately
   * so that several updates in the same tick chain correctly.
   */
  const updateCurrentSession = useCallback(
    (change: (session: Session) => Session, errorLabel: string): void => {
      const current = currentSessionRef.current;
      if (!current) return;
      const updated: Session = { ...change(current), updated_at: new Date().toISOString() };
      currentSessionRef.current = updated;
      sessionsRef.current = sessionsRef.current.map((s) => (s.id === updated.id ? updated : s));

      saveSession(updated).catch((err) => {
        console.error(errorLabel, err);
      });
      setSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      setCurrentSession(updated);
    },
    []
  );

  useEffect(() => {
    const loadData = async () => {
      try {
        const [loadedSessions, loadedFavorites] = await Promise.all([
          getAllSessions(),
          getAllFavoriteConfigs(),
        ]);

        const validSessions = loadedSessions.filter((session) => {
          return session.images !== null || session.runs.length > 0;
        });

        setSessions(validSessions);
        setFavoriteConfigs(loadedFavorites);

        const currentSessionId = localStorage.getItem(CURRENT_SESSION_ID_KEY);
        if (currentSessionId) {
          const session = validSessions.find((s) => s.id === currentSessionId);
          if (session) {
            setCurrentSession(session);
          } else {
            setCurrentSession(null);
            localStorage.removeItem(CURRENT_SESSION_ID_KEY);
          }
        }
      } catch (error) {
        console.error("Error loading data from IndexedDB:", error);
        if (error instanceof IndexedDBError) {
          alert(`Failed to load data: ${error.message}. The app may not work correctly.`);
        } else {
          alert("Failed to load data. Please refresh the page.");
        }
      } finally {
        setIsLoading(false);
      }
    };

    loadData();
  }, []);

  useEffect(() => {
    if (currentSession) {
      localStorage.setItem(CURRENT_SESSION_ID_KEY, currentSession.id);
    }
  }, [currentSession]);

  const createSession = useCallback(async (): Promise<Session> => {
    const newSession: Session = {
      id: generateUUID(),
      name: `Session ${new Date().toLocaleString("fr-FR")}`,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      images: null,
      currentConfig: null,
      lastPreview: null,
      runs: [],
    };

    await saveSession(newSession);
    sessionsRef.current = [...sessionsRef.current, newSession];
    currentSessionRef.current = newSession;
    setSessions((prev) => [...prev, newSession]);
    setCurrentSession(newSession);

    return newSession;
  }, []);

  const loadSession = useCallback(async (id: string): Promise<void> => {
    const session = sessionsRef.current.find((s) => s.id === id);
    if (session) {
      currentSessionRef.current = session;
      setCurrentSession(session);
    }
  }, []);

  const unsetCurrentSession = useCallback(() => {
    currentSessionRef.current = null;
    setCurrentSession(null);
    localStorage.removeItem(CURRENT_SESSION_ID_KEY);
  }, []);

  const deleteSession = useCallback(async (id: string): Promise<void> => {
    await deleteSessionFromDB(id);
    sessionsRef.current = sessionsRef.current.filter((s) => s.id !== id);
    setSessions((prev) => prev.filter((s) => s.id !== id));
    if (currentSessionRef.current?.id === id) {
      currentSessionRef.current = null;
      localStorage.removeItem(CURRENT_SESSION_ID_KEY);
      setCurrentSession(null);
    }
  }, []);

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
    async (images: ParsedImages): Promise<void> => {
      updateCurrentSession((current) => ({ ...current, images }), "Failed to save session images:");
    },
    [updateCurrentSession]
  );

  const updateSessionPreview = useCallback(
    async (preview: CachedPreview | null): Promise<void> => {
      updateCurrentSession(
        (current) => ({ ...current, lastPreview: preview }),
        "Failed to save session preview:"
      );
    },
    [updateCurrentSession]
  );

  const runAnalysis = useCallback(
    async (flags: SearchFlags, options?: { force?: boolean }): Promise<AnalysisRun> => {
      const session = currentSessionRef.current;
      if (!session) throw new Error("No current session");
      if (!session.images || !session.images.images) {
        throw new Error("Images not loaded in the current session");
      }
      if (!session.currentConfig) {
        throw new Error("Optical config not set up in the current session");
      }
      const { continued_from_run_id, ...config } = session.currentConfig;
      // Parent = the run whose results seed this one (not the run currently displayed)
      const parentRunId = config.initial_phase !== undefined ? continued_from_run_id : undefined;

      const jobId = generateUUID();
      analysisJobIdRef.current = jobId;
      setIsAnalysisLoading(true);
      try {
        const response = await searchPhase({
          images: session.images.images,
          config,
          ...flags,
          force: options?.force ?? false,
          job_id: jobId,
        });

        const run: AnalysisRun = {
          id: generateUUID(),
          timestamp: new Date().toISOString(),
          parent_run_id: parentRunId,
          config,
          flags: { ...flags },
          response,
        };

        // Append to the latest state of the session (edits made during the run are kept)
        const updated_at = new Date().toISOString();
        const appendRun = (s: Session): Session =>
          s.id === session.id ? { ...s, runs: [...s.runs, run], updated_at } : s;

        const latest = sessionsRef.current.find((s) => s.id === session.id);
        sessionsRef.current = sessionsRef.current.map(appendRun);
        if (currentSessionRef.current) {
          currentSessionRef.current = appendRun(currentSessionRef.current);
        }
        if (latest) {
          saveSession(appendRun(latest)).catch((err) => {
            console.error("Failed to save analysis run:", err);
          });
        }
        setSessions((prev) => prev.map(appendRun));
        setCurrentSession((current) => (current ? appendRun(current) : current));

        return run;
      } finally {
        analysisJobIdRef.current = null;
        setIsAnalysisLoading(false);
      }
    },
    []
  );

  const cancelAnalysis = useCallback(async (): Promise<void> => {
    const jobId = analysisJobIdRef.current;
    if (jobId) await cancelJob(jobId);
  }, []);

  const continueFromRun = useCallback(
    async (runId: string): Promise<void> => {
      updateCurrentSession((current) => {
        const run = current.runs.find((r) => r.id === runId);
        if (!run) return current;
        const newConfig: OpticalConfig = {
          ...(current.currentConfig as OpticalConfig),
          continued_from_run_id: run.id,
          initial_phase: run.response.results.phase,
          // Runs from before Lot 3 have no fingerprint: their (non-reproducible) basis cannot
          // be matched, so the backend refuses to continue them
          initial_basis_fingerprint: run.response.config_info.basis_fingerprint ?? "none",
          initial_illum: run.response.results.illum,
          initial_defoc_z: run.response.results.defoc_z,
          initial_optax_x: run.response.results.optax_x,
          initial_optax_y: run.response.results.optax_y,
          initial_focscale: run.response.results.focscale,
          initial_object_fwhm_pix: run.response.results.object_fwhm_pix,
          initial_amplitude: run.response.results.amplitude,
          initial_background: run.response.results.background,
        };
        return { ...current, currentConfig: newConfig };
      }, "Failed to save continued run config:");
    },
    [updateCurrentSession]
  );

  const resetToInitialConfig = useCallback(async (): Promise<void> => {
    updateCurrentSession((current) => {
      const cleanConfig: OpticalConfig = {
        ...(current.currentConfig as OpticalConfig),
        continued_from_run_id: undefined,
        initial_phase: undefined,
        initial_basis_fingerprint: undefined,
        initial_illum: undefined,
        initial_defoc_z: undefined,
        initial_optax_x: undefined,
        initial_optax_y: undefined,
        initial_focscale: undefined,
        initial_object_fwhm_pix: undefined,
        initial_amplitude: undefined,
        initial_background: undefined,
      };
      return { ...current, currentConfig: cleanConfig };
    }, "Failed to save reset config:");
  }, [updateCurrentSession]);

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
    async (
      name: string,
      config: OpticalConfig,
      imageCount: number,
      description?: string
    ): Promise<void> => {
      const favorite: FavoriteConfig = {
        id: generateUUID(),
        name,
        description,
        config: { ...config },
        imageCount,
        created_at: new Date().toISOString(),
      };

      await saveFavoriteConfigToDB(favorite);
      setFavoriteConfigs((prev) => [...prev, favorite]);
    },
    []
  );

  const loadFavoriteConfig = useCallback(
    async (id: string): Promise<void> => {
      const favorite = favoriteConfigsRef.current.find((f) => f.id === id);
      if (!favorite) return;
      updateCurrentSession((current) => {
        const currentImageCount = current.images?.images.length ?? 0;
        const configToApply = { ...favorite.config };

        // Adjust defoc_z array if image count doesn't match
        if (currentImageCount !== favorite.imageCount) {
          const currentDefocZ = configToApply.defoc_z;

          if (currentImageCount > favorite.imageCount) {
            // More images now - pad with last value or 0
            const lastValue =
              currentDefocZ.length > 0 ? currentDefocZ[currentDefocZ.length - 1] : 0;
            configToApply.defoc_z = [
              ...currentDefocZ,
              ...Array(currentImageCount - favorite.imageCount).fill(lastValue),
            ];
          } else {
            // Fewer images now - truncate
            configToApply.defoc_z = currentDefocZ.slice(0, currentImageCount);
          }
        }

        return { ...current, currentConfig: configToApply };
      }, "Failed to save loaded favorite config:");
    },
    [updateCurrentSession]
  );

  const deleteFavoriteConfig = useCallback(async (id: string): Promise<void> => {
    await deleteFavoriteConfigFromDB(id);
    setFavoriteConfigs((prev) => prev.filter((f) => f.id !== id));
  }, []);

  const exportSession = useCallback(
    (id: string) => {
      const session = sessions.find((s) => s.id === id);
      if (!session) return;

      const dataStr = JSON.stringify(session, null, 2);
      const blob = new Blob([dataStr], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `session_${session.name}_${new Date().toISOString()}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    },
    [sessions]
  );

  const importSession = useCallback(async (file: File): Promise<void> => {
    try {
      const text = await file.text();
      const session: Session = JSON.parse(text);

      if (!session.id || !session.images || !session.currentConfig) {
        throw new Error("Invalid session file format");
      }

      const imported: Session = {
        ...session,
        id: generateUUID(),
        name: `${session.name} (imported)`,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      await saveSession(imported);
      sessionsRef.current = [...sessionsRef.current, imported];
      currentSessionRef.current = imported;
      setSessions((prev) => [...prev, imported]);
      setCurrentSession(imported);
    } catch (error) {
      console.error("Error importing session:", error);
      alert("Failed to import session. Please check the file format.");
    }
  }, []);

  const exportAllSessions = useCallback(() => {
    const dataStr = JSON.stringify({ sessions, favoriteConfigs }, null, 2);
    const blob = new Blob([dataStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `phase_diversity_backup_${new Date().toISOString()}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, [sessions, favoriteConfigs]);

  const value: SessionContextType = {
    // Read-only state
    sessions,
    currentSession,
    favoriteConfigs,
    isLoading,
    isAnalysisLoading,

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
    continueFromRun,
    resetToInitialConfig,
    deleteRun,

    // Favorites
    saveFavoriteConfig,
    loadFavoriteConfig,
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
