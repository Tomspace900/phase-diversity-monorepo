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
  changeUnits,
  checkSetup,
  editField,
  fillDefocus,
  type CheckedSetup,
  type FieldId,
  type SetupEdit,
  type Units,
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
  /** The defocus of every image at once */
  fillDefocus: (defocus: number[]) => void;
  /** Another setup (favorite, reset): the texts being typed are dropped */
  replace: (config: OpticalConfig) => void;
  /** Units of the lengths, for every session: a choice of display, never stored with a setup */
  units: Units;
  setUnits: (units: Units) => void;
}

const UNITS_KEY = "length_units";

const storedUnits = (): Units =>
  localStorage.getItem(UNITS_KEY) === "metres" ? "metres" : "adapted";

const SetupContext = createContext<SetupContextType | undefined>(undefined);

/**
 * Texts typed in Configure, in memory only. Above the routes: an invalid text is still there,
 * and still blocks the search, after a visit to another page.
 */
export const SetupProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { currentSession, updateSessionConfig } = useSession();
  const [units, setUnits] = useState<Units>(storedUnits);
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
      check: current && checkSetup(current.config, current.texts, [sizeX, sizeY], units),
      edit: (id, text) =>
        latest.current && apply(editField(latest.current, id, text, [sizeX, sizeY], units)),
      change: (change) => latest.current && apply(changeSetup(latest.current, change)),
      fillDefocus: (defocus) => latest.current && apply(fillDefocus(latest.current, defocus)),
      replace: (next) => apply({ config: next, texts: {} }),
      units,
      setUnits: (next) => {
        if (latest.current) apply(changeUnits(latest.current, units, next));
        setUnits(next);
        try {
          localStorage.setItem(UNITS_KEY, next);
        } catch {
          // Not remembered, that is all
        }
      },
    }),
    [current, apply, sizeX, sizeY, units]
  );

  return <SetupContext.Provider value={value}>{children}</SetupContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export const useSetup = (): SetupContextType => {
  const context = useContext(SetupContext);
  if (!context) throw new Error("useSetup must be used within a SetupProvider");
  return context;
};
