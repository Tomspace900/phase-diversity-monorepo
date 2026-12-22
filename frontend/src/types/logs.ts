import type { LogCapture } from "../lib/logCapture";

export interface LogEntry {
  id: string;
  timestamp: string;
  message: string;
}

export interface LogsContextType {
  logs: LogEntry[];
  isOpen: boolean;
  unreadCount: number;
  wsConnected: boolean;
  /** Lines of the running analysis, stored with the run at its end */
  capture: LogCapture;
  toggleDrawer: () => void;
  openDrawer: () => void;
  closeDrawer: () => void;
  clearLogs: () => void;
}
