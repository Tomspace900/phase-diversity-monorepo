import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { connectLogsWebSocket } from "../api";
import { LogCapture } from "../lib/logCapture";

interface LogsContextType {
  /** Lines of the running analysis, stored with the run at its end */
  capture: LogCapture;
  /** Lines of the preview of Configure, stored with it */
  previewCapture: LogCapture;
  /** The log stays open on every page, until it is hidden: remembered in the browser */
  logPinned: boolean;
  setLogPinned: (pinned: boolean) => void;
}

const PINNED_KEY = "log_pinned";

const LogsContext = createContext<LogsContextType | undefined>(undefined);

// eslint-disable-next-line react-refresh/only-export-components
export const useLogs = (): LogsContextType => {
  const context = useContext(LogsContext);
  if (!context) throw new Error("useLogs must be used within LogsProvider");
  return context;
};

const MAX_RETRY_MS = 30000;

/** Format of the backend: "2026-12-22 10:27:38,618|message" */
const messageOf = (raw: string): string =>
  raw
    .slice(raw.indexOf("|") + 1)
    // Only the end is trimmed: the core aligns its tables with leading spaces
    .trimEnd()
    // eslint-disable-next-line no-control-regex
    .replace(/\x1b\[[0-9;]*m/g, "");

export const LogsProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [captures] = useState(() => ({
    capture: new LogCapture(),
    previewCapture: new LogCapture(),
  }));
  const [logPinned, setPinned] = useState(() => localStorage.getItem(PINNED_KEY) === "true");

  const setLogPinned = useCallback((pinned: boolean) => {
    setPinned(pinned);
    try {
      localStorage.setItem(PINNED_KEY, String(pinned));
    } catch {
      // Not remembered, that is all
    }
  }, []);

  useEffect(() => {
    if (import.meta.env.VITE_NO_BACKEND) return;
    let socket: WebSocket;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    let isStopped = false;

    const connect = () => {
      socket = connectLogsWebSocket((raw) => {
        const message = messageOf(raw);
        if (!message.trim()) return;
        captures.capture.push(message);
        captures.previewCapture.push(message);
      });
      socket.addEventListener("open", () => (attempts = 0));
      socket.addEventListener("close", () => {
        if (isStopped) return;
        timer = setTimeout(connect, Math.min(1000 * 2 ** attempts, MAX_RETRY_MS));
        attempts++;
      });
    };
    connect();

    return () => {
      isStopped = true;
      clearTimeout(timer);
      socket.close();
    };
  }, [captures]);

  const value = useMemo(
    () => ({ ...captures, logPinned, setLogPinned }),
    [captures, logPinned, setLogPinned]
  );

  return <LogsContext.Provider value={value}>{children}</LogsContext.Provider>;
};
