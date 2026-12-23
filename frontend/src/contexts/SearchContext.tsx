import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { describeFailure, type Failure } from "../lib/failure";
import { DEFAULT_FORM, type NewRunForm } from "../lib/newRun";
import type { OpticalConfig, SearchFlags } from "../types/session";
import { useLogs } from "./LogsContext";
import { useSession } from "./SessionContext";

/** What the user started, unchanged until the end of the run */
export interface Launch {
  sessionId: string;
  runNumber: number;
  /** Run it starts from, null = initial setup */
  startRunId: string | null;
  flags: SearchFlags;
  config: OpticalConfig | null;
}

/** A run that gave no result */
export interface Outcome extends Failure {
  launch: Launch;
  log: string[];
}

/** Displayed run, which is also the start of the next one */
export type OpenRun = { kind: "latest" } | { kind: "initial" } | { kind: "run"; id: string };

interface SearchState {
  openRun: OpenRun;
  form: NewRunForm;
  outcome: Outcome | null;
}

const NEW_STATE: SearchState = { openRun: { kind: "latest" }, form: DEFAULT_FORM, outcome: null };

interface SearchContextType extends SearchState {
  /** null = initial setup */
  openRunById: (id: string | null) => void;
  updateForm: (change: (form: NewRunForm) => NewRunForm) => void;
  /** The run being computed, of any session */
  running: Launch | null;
  start: (launch: Launch, force?: boolean) => Promise<void>;
  cancel: () => void;
  dismissOutcome: () => void;
  logOpen: boolean;
  setLogOpen: (open: boolean) => void;
}

const SearchContext = createContext<SearchContextType | undefined>(undefined);

/**
 * State of the Search page, per session and in memory only: opening a run never writes the
 * session. Above the routes, so that a run and its log survive a visit to another page.
 */
export const SearchProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { currentSession, runAnalysis, cancelAnalysis } = useSession();
  const { capture } = useLogs();
  const [states, setStates] = useState<Record<string, SearchState>>({});
  const [running, setRunning] = useState<Launch | null>(null);
  const [logOpen, setLogOpen] = useState(false);
  const isRunning = useRef(false);

  const sessionId = currentSession?.id ?? "";

  const patch = useCallback(
    (id: string, change: (state: SearchState) => Partial<SearchState>) =>
      setStates((all) => {
        const state = all[id] ?? NEW_STATE;
        return { ...all, [id]: { ...state, ...change(state) } };
      }),
    []
  );

  const openRunById = useCallback(
    (id: string | null) =>
      patch(sessionId, () => ({
        openRun: id === null ? { kind: "initial" } : { kind: "run", id },
        outcome: null,
      })),
    [patch, sessionId]
  );

  const updateForm = useCallback(
    (change: (form: NewRunForm) => NewRunForm) =>
      patch(sessionId, ({ form }) => ({ form: change(form), outcome: null })),
    [patch, sessionId]
  );

  const dismissOutcome = useCallback(
    () => patch(sessionId, () => ({ outcome: null })),
    [patch, sessionId]
  );

  const start = useCallback(
    async (launch: Launch, force = false): Promise<void> => {
      if (isRunning.current) return;
      isRunning.current = true;
      setRunning(launch);
      setLogOpen(true);
      patch(launch.sessionId, () => ({ outcome: null }));
      capture.start();
      try {
        const run = await runAnalysis(launch.flags, {
          startRunId: launch.startRunId,
          force,
          collectLog: capture.finish,
        });
        patch(launch.sessionId, () => ({ openRun: { kind: "run", id: run.id } }));
        // Without a result it stays open: it holds the message
        setLogOpen(false);
      } catch (error) {
        const log = await capture.finish();
        patch(launch.sessionId, () => ({
          outcome: { ...describeFailure(error, launch.runNumber), launch, log },
        }));
      } finally {
        isRunning.current = false;
        setRunning(null);
      }
    },
    [capture, patch, runAnalysis]
  );

  const cancel = useCallback(() => {
    cancelAnalysis().catch((error) => console.error("Cancel failed:", error));
  }, [cancelAnalysis]);

  const state = states[sessionId] ?? NEW_STATE;
  const value = useMemo(
    () => ({
      ...state,
      openRunById,
      updateForm,
      running,
      start,
      cancel,
      dismissOutcome,
      logOpen,
      setLogOpen,
    }),
    [state, openRunById, updateForm, running, start, cancel, dismissOutcome, logOpen]
  );

  return <SearchContext.Provider value={value}>{children}</SearchContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export const useSearch = (): SearchContextType => {
  const context = useContext(SearchContext);
  if (!context) throw new Error("useSearch must be used within a SearchProvider");
  return context;
};
