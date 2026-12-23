import React, { useState } from "react";
import { Field, Segmented, SelectField, TextButton } from "@/components/kit";
import { useSession } from "@/contexts/SessionContext";
import { useSetup } from "@/contexts/SetupContext";
import { adaptedText, applySetup, CUSTOM_SETUP, DEFAULT_SETUP, matchSetup } from "@/lib/favorites";
import type { Units } from "@/lib/setupFields";
import type { FavoriteConfig, OpticalConfig } from "@/types/session";

const UNITS: { value: Units; label: string }[] = [
  { value: "adapted", label: "nm, µm, mm" },
  { value: "metres", label: "meters" },
];

interface FavoritesBarProps {
  config: OpticalConfig;
  imageCount: number;
  refusedCount: number;
}

export const FavoritesBar: React.FC<FavoritesBarProps> = ({ config, imageCount, refusedCount }) => {
  const { favoriteConfigs, saveFavoriteConfig, deleteFavoriteConfig } = useSession();
  const { replace, units, setUnits } = useSetup();
  const [chosen, setChosen] = useState<string | null>(null);
  const [mode, setMode] = useState<"choose" | "name">("choose");
  // Stays the one asked about, whatever changes meanwhile in the setup
  const [toDelete, setToDelete] = useState<FavoriteConfig | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | undefined>();
  // About the setup it was applied to: any later change removes it
  const [notice, setNotice] = useState<{ config: OpticalConfig; saved: number[] } | null>(null);

  const favorites = [...favoriteConfigs].sort((a, b) => a.name.localeCompare(b.name));
  // A refused text is not in the setup: it already differs from the favorite
  const current =
    refusedCount > 0 ? CUSTOM_SETUP : matchSetup(config, favorites, imageCount, chosen);
  const favorite = favorites.find((f) => f.id === current);

  const apply = (id: string) => {
    const applied = applySetup(id, favorites, imageCount);
    if (!applied) return;
    setChosen(id);
    setNotice(applied.adaptedFrom ? { config: applied.config, saved: applied.adaptedFrom } : null);
    replace(applied.config);
  };

  const choose = () => {
    setMode("choose");
    setToDelete(null);
    setName("");
    setError(undefined);
  };

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed) return setError("name needed");
    if (favorites.some((f) => f.name === trimmed)) return setError("already used");
    try {
      setChosen(await saveFavoriteConfig(trimmed, config));
      choose();
    } catch {
      setError("refused by the browser, no space left?");
    }
  };

  const remove = async () => {
    if (!toDelete) return;
    try {
      await deleteFavoriteConfig(toDelete.id);
      choose();
    } catch {
      setError("Not deleted: the browser refused.");
    }
  };

  return (
    <div className="border-border shrink-0 border-b text-[13px]">
      <div className="flex min-h-12 flex-wrap items-center gap-x-5 px-4">
        {mode === "choose" && !toDelete && (
          <>
            <SelectField
              label="Favorite"
              value={current}
              options={[
                ...(current === CUSTOM_SETUP
                  ? [{ value: CUSTOM_SETUP, label: "Custom setup" }]
                  : []),
                { value: DEFAULT_SETUP, label: "Default setup" },
                ...favorites.map((f) => ({ value: f.id, label: f.name })),
              ]}
              onChange={apply}
              selectClassName="border-rule w-[200px]"
            />
            <TextButton onClick={() => setMode("name")} disabled={refusedCount > 0}>
              Save as favorite
            </TextButton>
            {favorite && (
              <TextButton variant="muted" onClick={() => setToDelete(favorite)}>
                Delete favorite
              </TextButton>
            )}
          </>
        )}
        {mode === "name" && (
          <>
            <Field
              label="Name"
              unit={false}
              value={name}
              onChange={(text) => {
                setName(text);
                setError(undefined);
              }}
              error={error}
              placeholder="favorite name"
              autoFocus
              onKeyDown={(e) => {
                if (e.key === "Enter") void save();
                if (e.key === "Escape") choose();
              }}
              inputClassName="w-[200px] text-left font-sans"
            />
            <TextButton onClick={() => void save()}>Save</TextButton>
            <TextButton variant="muted" onClick={choose}>
              Cancel
            </TextButton>
          </>
        )}
        {toDelete && (
          <>
            <span className="text-error min-w-0 truncate font-semibold">
              {error ?? `Delete ${toDelete.name} for good?`}
            </span>
            <TextButton onClick={() => void remove()}>Delete</TextButton>
            <TextButton onClick={choose}>Keep</TextButton>
          </>
        )}
        <div className="ml-auto flex h-12 items-center gap-5">
          <Segmented
            label="Units of lengths"
            options={UNITS}
            value={units}
            onChange={setUnits}
            className="h-6 w-[164px]"
          />
          <TextButton onClick={() => apply(DEFAULT_SETUP)}>Reset</TextButton>
        </div>
      </div>
      {notice?.config === config && (
        <p role="status" className="border-border border-t px-4 py-2">
          {adaptedText(notice.saved, imageCount, units)}
        </p>
      )}
    </div>
  );
};
