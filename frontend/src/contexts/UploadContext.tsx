import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { addFiles } from "../lib/dataset";
import { readImageFiles } from "../lib/readImageFiles";
import { useSession } from "./SessionContext";

interface UploadState {
  isReading: boolean;
  /** Files left out and refusals, in plain words */
  problems: string[];
}

const NEW_STATE: UploadState = { isReading: false, problems: [] };

interface UploadContextType {
  /** Of the open session */
  upload: UploadState;
  /** Read files, then add them to this session, even if the user left it meanwhile */
  read: (sessionId: string, chosen: File[]) => Promise<void>;
  setProblems: (sessionId: string, problems: string[]) => void;
}

const UploadContext = createContext<UploadContextType | undefined>(undefined);

/** Files being read, per session and in memory only. Above the routes: leaving Upload loses nothing. */
export const UploadProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { currentSession, updateSessionImages } = useSession();
  const [states, setStates] = useState<Record<string, UploadState>>({});

  const read = useCallback(
    async (sessionId: string, chosen: File[]): Promise<void> => {
      setStates((all) => ({ ...all, [sessionId]: { isReading: true, problems: [] } }));
      const { files, problems } = await readImageFiles(chosen);
      try {
        if (files.length > 0)
          problems.push(
            ...(await updateSessionImages(sessionId, (images) => addFiles(images, files)))
          );
      } catch (error) {
        problems.push(`Files not added. ${error instanceof Error ? error.message : String(error)}`);
      }
      setStates((all) => ({ ...all, [sessionId]: { isReading: false, problems } }));
    },
    [updateSessionImages]
  );

  const setProblems = useCallback(
    (sessionId: string, problems: string[]) =>
      setStates((all) => ({
        ...all,
        [sessionId]: { ...(all[sessionId] ?? NEW_STATE), problems },
      })),
    []
  );

  const upload = states[currentSession?.id ?? ""] ?? NEW_STATE;
  const value = useMemo(() => ({ upload, read, setProblems }), [upload, read, setProblems]);
  return <UploadContext.Provider value={value}>{children}</UploadContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export const useUpload = (): UploadContextType => {
  const context = useContext(UploadContext);
  if (!context) throw new Error("useUpload must be used within an UploadProvider");
  return context;
};
