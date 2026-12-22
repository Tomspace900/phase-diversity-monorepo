import React, { useEffect, useId, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/kit";
import { focusRing } from "@/components/kit/styles";
import { SessionCard } from "@/components/SessionCard";
import { useSearch } from "@/contexts/SearchContext";
import { useSession } from "@/contexts/SessionContext";
import { cn } from "@/lib/utils";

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
  const [query, setQuery] = useState("");
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const findId = useId();

  // The list closes the open session
  useEffect(() => {
    unsetCurrentSession();
  }, [unsetCurrentSession]);

  const found = useMemo(() => {
    const text = query.trim().toLowerCase();
    return sessions
      .filter(({ name }) => name.toLowerCase().includes(text))
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  }, [sessions, query]);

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

  const message = isLoading
    ? "Loading the sessions…"
    : sessions.length === 0
      ? "No session yet. A session keeps your images, their setup and the runs."
      : found.length === 0
        ? "No session with this name"
        : null;
  const problem =
    error ??
    (loadError && `The sessions of this browser could not be read: ${loadError}. Reload the page.`);

  return (
    <div className="flex min-h-full flex-col px-8 pt-8 pb-6 text-[14px] leading-[1.4]">
      <div className="mb-7 flex flex-wrap items-end gap-x-8 gap-y-2">
        <h2 className="font-display flex-1 text-[42px] leading-[44px] font-medium tracking-[-0.02em]">
          Sessions
        </h2>
        <div className="flex h-11 items-center gap-2.5 text-[13px]">
          <label htmlFor={findId}>Find</label>
          <input
            id={findId}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="session name"
            className={cn(
              "border-rule placeholder:text-muted-foreground h-7 w-[220px] border-b bg-transparent text-[14px]",
              focusRing
            )}
          />
        </div>
        <Button onClick={() => void go("/upload", createSession)} disabled={isLoading}>
          New session
        </Button>
      </div>

      {problem && (
        <p role="alert" className="text-error pb-6">
          {problem}
        </p>
      )}
      {message && !problem && <p>{message}</p>}

      <div className="grid grid-cols-[repeat(auto-fill,minmax(400px,1fr))] gap-x-8 gap-y-10">
        {found.map((session) => (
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

      <p className="text-muted-foreground mt-auto pt-8 text-[13px]">
        Stored in this browser only. Clearing its data deletes the sessions.
      </p>
    </div>
  );
};

export default SessionsPage;
