import { describe, expect, it } from "vitest";
import type { Session } from "../types/session";
import { makeSession } from "./__fixtures__/sessions";
import { backupToBlob, readSessionFile, sessionToBlob } from "./sessionFile";

describe("exported session", () => {
  it.each([[[]], [["r1"]], [["r1", "r2", "r3"]]])("is read back (runs: %j)", async (runIds) => {
    const session = { ...makeSession("a", runIds), name: 'Étoile "1"\n"runs":[' };
    expect(await readSessionFile(sessionToBlob(session))).toEqual(session);
  });

  it("is plain JSON, with one run per line", async () => {
    const session = makeSession("a", ["r1", "r2"]);
    const text = await sessionToBlob(session).text();
    expect(JSON.parse(text)).toEqual(session);
    expect(text.trim().split("\n")).toHaveLength(4);
  });

  it("refuses a truncated file or another JSON", async () => {
    const text = await sessionToBlob(makeSession("a", ["r1", "r2"])).text();
    const lines = text.split("\n").slice(0, 2).join("\n");
    await expect(readSessionFile(new Blob([lines]))).rejects.toThrow("incomplete");
    await expect(readSessionFile(new Blob(['{"id":"a"}']))).rejects.toThrow("Invalid");
  });
});

it("backup holds every session and favorite", async () => {
  const sessions = [makeSession("a", ["r1"]), makeSession("b")];
  async function* each(): AsyncGenerator<Session> {
    yield* sessions;
  }
  expect(JSON.parse(await (await backupToBlob(each(), [])).text())).toEqual({
    sessions,
    favoriteConfigs: [],
  });
});
