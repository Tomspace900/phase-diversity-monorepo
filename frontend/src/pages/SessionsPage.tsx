import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Field, TextButton } from "@/components/kit";
import { SessionCard } from "@/components/SessionCard";
import { useSearch } from "@/contexts/SearchContext";
import { useSession } from "@/contexts/SessionContext";

const SessionsPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    sessions,
    isLoading,
    loadError,
    loadSession,
    createSession,
    deleteSession,
    unsetCurrentSession,
  } = useSession();
  const { running } = useSearch();
  const [isNaming, setIsNaming] = useState(false);
  const [name, setName] = useState("");
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // The list closes the open session
  useEffect(() => {
    unsetCurrentSession();
  }, [unsetCurrentSession]);

  const latestFirst = useMemo(
    () => [...sessions].sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
    [sessions]
  );

  const go = async (path: string, open: () => Promise<void>) => {
    if (openingId) return;
    setError(null);
    try {
      await open();
      navigate(path);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      setOpeningId(null);
    }
  };

  const typedName = name.trim();
  const nameError = sessions.some((s) => s.name === typedName) ? "already used" : undefined;
  const create = () => {
    if (!nameError) void go("/upload", () => createSession(typedName || undefined));
  };
  const stopNaming = () => {
    setIsNaming(false);
    setName("");
  };

  const message = isLoading
    ? "Loading the sessions…"
    : sessions.length === 0
      ? "No session yet. A session keeps your images, their setup and the runs."
      : null;
  const problem =
    error ??
    (loadError && `The sessions of this browser could not be read: ${loadError}. Reload the page.`);

  return (
    <div className="flex h-full flex-col px-8 pt-8 pb-6 text-[14px] leading-[1.4]">
      <div className="mb-7 flex shrink-0 flex-wrap items-end gap-x-8 gap-y-2">
        <h2 className="font-display flex-1 text-[42px] leading-[44px] font-medium tracking-[-0.02em]">
          Sessions
        </h2>
        {isNaming ? (
          <form
            className="flex flex-wrap items-center gap-5"
            onSubmit={(e) => {
              e.preventDefault();
              create();
            }}
            onKeyDown={(e) => e.key === "Escape" && stopNaming()}
          >
            <Field
              label="Name"
              unit={false}
              value={name}
              onChange={setName}
              error={nameError}
              placeholder="empty: name of the first file"
              autoFocus
              inputClassName="border-rule h-7 w-[240px] text-left font-sans text-[14px]"
            />
            <Button type="submit" disabled={!!nameError}>
              Create session
            </Button>
            <TextButton variant="muted" onClick={stopNaming}>
              Cancel
            </TextButton>
          </form>
        ) : (
          <Button onClick={() => setIsNaming(true)} disabled={isLoading}>
            New session
          </Button>
        )}
      </div>

      {problem && (
        <p role="alert" className="text-error pb-6">
          {problem}
        </p>
      )}
      {message && !problem && <p>{message}</p>}

      <div className="-mx-8 grid min-h-0 flex-1 auto-rows-max grid-cols-[repeat(auto-fill,minmax(400px,1fr))] gap-x-8 gap-y-10 overflow-y-auto px-8 py-1">
        {latestFirst.map((session) => (
          <SessionCard
            key={session.id}
            session={session}
            runningRun={running?.sessionId === session.id ? running.runNumber : null}
            isOpening={openingId === session.id}
            onOpen={(path) => {
              setOpeningId(session.id);
              void go(path, () => loadSession(session.id));
            }}
            onDelete={() => deleteSession(session.id)}
          />
        ))}
      </div>

      <p className="text-muted-foreground shrink-0 pt-6 text-[13px]">
        Stored in this browser only. Clearing its data deletes the sessions.
      </p>
    </div>
  );
};

export default SessionsPage;
