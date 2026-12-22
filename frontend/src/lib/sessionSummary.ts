/** What the list of sessions shows, without the images and the maps (tens of MB per run) */
import type { AnalysisRun, RunSummary, Session, SessionSummary } from "../types/session";
import { RUN_ARRAY_KEYS } from "./storedArrays";

export const summarizeRun = (run: AnalysisRun): RunSummary => {
  const results: Partial<AnalysisRun["response"]["results"]> = { ...run.response.results };
  for (const key of RUN_ARRAY_KEYS) delete results[key];
  return { ...run, response: { ...run.response, results } } as RunSummary;
};

export const summarizeSession = (session: Session): SessionSummary => ({
  id: session.id,
  name: session.name,
  created_at: session.created_at,
  updated_at: session.updated_at,
  currentConfig: session.currentConfig,
  imageStats: session.images?.stats ?? null,
  runCount: session.runs.length,
  lastRun: session.runs.length > 0 ? summarizeRun(session.runs[session.runs.length - 1]) : null,
});
