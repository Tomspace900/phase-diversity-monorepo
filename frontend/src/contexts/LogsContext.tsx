import React, { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { connectLogsWebSocket } from "../api";
import { LogCapture } from "../lib/logCapture";

interface LogsContextType {
  /** Lines of the running analysis, stored with the run at its end */
  capture: LogCapture;
  /** Lines of the preview of Configure, stored with it */
  previewCapture: LogCapture;
}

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
  const [value] = useState(() => ({
    capture: new LogCapture(),
    previewCapture: new LogCapture(),
  }));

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
        value.capture.push(message);
        value.previewCapture.push(message);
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
  }, [value]);

  return <LogsContext.Provider value={value}>{children}</LogsContext.Provider>;
};
