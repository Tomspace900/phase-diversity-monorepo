import React, {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  changeSetup,
  checkSetup,
  editField,
  type CheckedSetup,
  type FieldId,
  type SetupEdit,
} from "../lib/setupFields";
import type { OpticalConfig } from "../types/session";
import { useSession } from "./SessionContext";

interface SetupContextType {
  /** Setup of the open session with the texts being typed, null without a setup */
  check: CheckedSetup | null;
  /** Type in a field: only an accepted value reaches the setup */
  edit: (id: FieldId, text: string) => void;
  /** Change the setup without typing: a choice, a number of arms */
  change: (change: (config: OpticalConfig) => OpticalConfig) => void;
  /** Another setup (favorite, reset): the texts being typed are dropped */
  replace: (config: OpticalConfig) => void;
}

const SetupContext = createContext<SetupContextType | undefined>(undefined);

/**
 * Texts typed in Configure, in memory only. Above the routes: an invalid text is still there,
 * and still blocks the search, after a visit to another page.
 */
export const SetupProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { currentSession, updateSessionConfig } = useSession();
  const [typed, setTyped] = useState<SetupEdit | null>(null);

  const config = currentSession?.currentConfig ?? null;
  const shape = currentSession?.images?.stats.shape;
  const [sizeX, sizeY] = shape ? [shape[1], shape[2]] : [Infinity, Infinity];

  // The texts belong to one state of the setup: any change made elsewhere drops them
  const current = useMemo<SetupEdit | null>(
    () => config && (typed?.config === config ? typed : { config, texts: {} }),
    [config, typed]
  );

  // Two changes before the next render: the second one starts from the first
  const latest = useRef(current);
  useLayoutEffect(() => {
    latest.current = current;
  }, [current]);

  const apply = useCallback(
    (next: SetupEdit) => {
      const isChanged = next.config !== latest.current?.config;
      latest.current = next;
      setTyped(next);
      if (isChanged) void updateSessionConfig(next.config);
    },
    [updateSessionConfig]
  );

  const value = useMemo<SetupContextType>(
    () => ({
      check: current && checkSetup(current.config, current.texts, [sizeX, sizeY]),
      edit: (id, text) =>
        latest.current && apply(editField(latest.current, id, text, [sizeX, sizeY])),
      change: (change) => latest.current && apply(changeSetup(latest.current, change)),
      replace: (next) => apply({ config: next, texts: {} }),
    }),
    [current, apply, sizeX, sizeY]
  );

  return <SetupContext.Provider value={value}>{children}</SetupContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export const useSetup = (): SetupContextType => {
  const context = useContext(SetupContext);
  if (!context) throw new Error("useSetup must be used within a SetupProvider");
  return context;
};
