/** Errors of a run in plain words, with the full message of the backend or of the core */
import { ApiError } from "../api";

export type FailureKind = "confirm" | "basis" | "cancelled" | "failed";

export interface Failure {
  kind: FailureKind;
  title: string;
  /** Full text, never shortened */
  message: string;
}

export const describeFailure = (error: unknown, runNumber: number): Failure => {
  const run = `Run ${runNumber}`;
  const failed = (title: string, message: string): Failure => ({ kind: "failed", title, message });

  if (!(error instanceof ApiError)) {
    // fetch() rejects with a TypeError when no server answers
    if (error instanceof TypeError)
      return failed(
        "No answer from the server",
        "Check that phase-diversity-app is still running, then start the run again."
      );
    return failed(`${run} failed`, error instanceof Error ? error.message : String(error));
  }

  const message = error.detail || error.message;
  if (error.code === "confirmation_required")
    return {
      kind: "confirm",
      title: "The core asks for a confirmation",
      message: error.warnings.join("\n\n") || message,
    };
  if (error.code === "basis_mismatch")
    return { kind: "basis", title: `${run} cannot start from this run`, message };
  if (error.code === "cancelled")
    return { kind: "cancelled", title: `${run} cancelled`, message: "" };
  if (error.code === "memory_limit" || error.code === "out_of_memory")
    return failed("Not enough memory", message);
  if (error.status === 422) return failed("Value refused by the server", message);
  if (error.status === 400) return failed(`${run} refused`, message);
  // Proxy without a backend behind it
  if ([502, 503, 504].includes(error.status) || (error.status === 500 && !error.detail))
    return failed(
      "No answer from the server",
      "Check that phase-diversity-app is still running, then start the run again."
    );
  return failed(`${run} failed`, message);
};
