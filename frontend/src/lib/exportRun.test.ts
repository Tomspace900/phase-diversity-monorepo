import { expect, it, vi } from "vitest";
import { makeFullRun, makeSession } from "./__fixtures__/sessions";
import { download } from "./download";
import { exportRunJSON } from "./exportRun";

vi.mock("./download", () => ({ download: vi.fn() }));

it("names the images of the run, not those of the session now", () => {
  const run = makeFullRun("r1");
  run.images = [{ file_id: "old", source_file: "old.fits", source_hdu_index: 3 }];
  exportRunJSON(run, makeSession("a"));
  const [content] = vi.mocked(download).mock.calls[0];
  expect(JSON.parse(String(content)).source_files).toEqual([{ file: "old.fits", hdu: 3 }]);
});
