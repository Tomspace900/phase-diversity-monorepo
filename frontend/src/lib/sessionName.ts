import type { Session } from "../types/session";

/** Without a name typed by the user: no name before the first file, then the one of this file */
export const UNTITLED = "untitled";

/** "nominal3", then "nominal3 (2)" */
export const sessionName = (fileName: string, taken: string[]): string => {
  const base = fileName.replace(/\.[^.]+$/, "") || fileName;
  let name = base;
  for (let i = 2; taken.includes(name); i++) name = `${base} (${i})`;
  return name;
};

/** Name of a session after a change of its images. A name typed by the user never changes. */
export const nameAfterChange = (
  { name, is_named }: Pick<Session, "name" | "is_named">,
  firstFile: string | null,
  taken: string[]
): string => {
  if (is_named) return name;
  if (firstFile === null) return UNTITLED;
  return name === UNTITLED ? sessionName(firstFile, taken) : name;
};
