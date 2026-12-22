/** A session has no name before its first file, then the one of this file */
export const UNTITLED = "untitled";

/** "nominal3", then "nominal3 (2)" */
export const sessionName = (fileName: string, taken: string[]): string => {
  const base = fileName.replace(/\.[^.]+$/, "") || fileName;
  let name = base;
  for (let i = 2; taken.includes(name); i++) name = `${base} (${i})`;
  return name;
};
