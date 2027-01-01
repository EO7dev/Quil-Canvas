import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  rmSync,
  writeFileSync,
  linkSync,
  unlinkSync,
  renameSync,
  symlinkSync,
  realpathSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { nextSource } from "../runtime/next-source.mjs";

function setup(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "quil-snapshot-")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, "page.jsx"),
    stage = join(dir, "staged");
  writeFileSync(path, "original");
  writeFileSync(stage, "revision");
  return { path, stage, prior: join(dir, "prior") };
}
test("Next mirror observes the installed revision across both transaction gaps", async (t) => {
  const { path, stage, prior } = setup(t);
  const read = (key) => nextSource(path, key, performance.now() + 1500);
  const original = await read();
  assert.equal(original.text, "original");
  assert.deepEqual(await read(original.key), { key: original.key });
  renameSync(path, prior);
  const missing = read(original.key);
  linkSync(stage, path);
  const linked = read(original.key);
  // Neither read may consume the staged alias, even if it already has bytes.
  writeFileSync(stage, "published");
  unlinkSync(stage);
  for (const result of await Promise.all([missing, linked])) {
    assert.equal(result.text, "published");
    assert.notEqual(result.key, original.key);
  }
});
test("Next mirror rejects persistent disappearance, aliases, redirected paths and oversized sources", async (t) => {
  const { path, stage } = setup(t);
  const read = () => nextSource(path, undefined, performance.now() + 60);
  unlinkSync(path);
  await assert.rejects(read, /stabilize/);
  linkSync(stage, path);
  await assert.rejects(read, /stabilize/);
  unlinkSync(path);
  if (process.platform !== "win32") {
    symlinkSync(stage, path);
    await assert.rejects(read, /Unsafe/);
    unlinkSync(path);
  }
  writeFileSync(path, Buffer.alloc(4194305));
  await assert.rejects(read, /Unsafe/);
});
