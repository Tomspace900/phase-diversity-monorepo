/**
 * Exported sessions: plain JSON, with one run per line. A session of 20 runs is larger than the
 * longest string of a browser (512 MB in Chromium), so it is written and read run by run.
 */
import type { AnalysisRun, FavoriteConfig, Session } from "../types/session";

const RUNS_START = '"runs":[';

const jsonPart = (text: string): Blob => new Blob([text]);

export const sessionToBlob = ({ runs, ...rest }: Session): Blob => {
  const parts = [jsonPart(`${JSON.stringify(rest).slice(0, -1)},${RUNS_START}\n`)];
  runs.forEach((run, i) =>
    parts.push(jsonPart(`${JSON.stringify(run)}${i < runs.length - 1 ? "," : ""}\n`))
  );
  parts.push(jsonPart("]}\n"));
  return new Blob(parts, { type: "application/json" });
};

/** Backup of everything: { sessions, favoriteConfigs }, read one session at a time */
export const backupToBlob = async (
  sessions: AsyncIterable<Session>,
  favoriteConfigs: FavoriteConfig[]
): Promise<Blob> => {
  const parts = [jsonPart('{"sessions":[\n')];
  for await (const session of sessions) {
    if (parts.length > 1) parts.push(jsonPart(","));
    parts.push(sessionToBlob(session));
  }
  parts.push(jsonPart(`],"favoriteConfigs":${JSON.stringify(favoriteConfigs)}}\n`));
  return new Blob(parts, { type: "application/json" });
};

async function* linesOf(file: Blob): AsyncGenerator<string> {
  const reader = file.stream().getReader();
  const decoder = new TextDecoder();
  let line = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      const pieces = decoder.decode(value, { stream: !done }).split("\n");
      line += pieces[0];
      for (const piece of pieces.slice(1)) {
        yield line;
        line = piece;
      }
      if (done) break;
    }
    if (line) yield line;
  } finally {
    await reader.cancel();
  }
}

/** Session of a file written by sessionToBlob */
export const readSessionFile = async (file: Blob): Promise<Session> => {
  let session: Session | null = null;
  const runs: AnalysisRun[] = [];
  for await (const line of linesOf(file)) {
    if (!session) {
      if (!line.endsWith(RUNS_START)) throw new Error("Invalid session file format");
      session = JSON.parse(`${line}]}`) as Session;
    } else if (line.startsWith("{")) {
      runs.push(JSON.parse(line.endsWith(",") ? line.slice(0, -1) : line));
    } else if (line === "]}") {
      return { ...session, runs };
    }
  }
  throw new Error("The session file is incomplete");
};
