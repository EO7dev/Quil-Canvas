import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { store } from "../desktop/store.mjs";
import { edit, read } from "../src/engine/stylesheet.mjs";

const source = await readFile(
  new URL("../example/cards.css", import.meta.url),
  "utf8",
);
test("file persists, conflicting changes and invalid writes survive safely", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "quil-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, "cards.css");
  await writeFile(path, source);
  const file = store(path);
  const next = edit(
    source,
    "reserve",
    "width",
    read(source, "reserve").width === "300px" ? "310px" : "300px",
  );
  await file.save(source, next);
  assert.equal(await store(path).load(), next);
  await assert.rejects(file.save(source, source), /changed externally/);
  await assert.rejects(file.save(next, "invalid"));
  assert.equal(await file.load(), next);
});
