import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  writeFile,
  rename,
  rm,
  utimes,
  stat,
  chmod,
  realpath,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRegistry } from "../src/engine/project/registry.ts";
import { hash } from "../src/engine/project/disk.ts";
import { marker } from "../dist/sites.mjs";
import { locate } from "../runtime/visual.mjs";
import { journal, rootKey } from "../runtime/recovery.mjs";

async function folder(t) {
  const dir = await realpath(await mkdtemp(join(tmpdir(), "quil-perf-")));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}
function ok(result) {
  assert.equal(result.ok, true, JSON.stringify(result.error));
  return result.value;
}

test("warm rescans reconcile dropped events, equal-size edits and replacements", async (t) => {
  const dir = await folder(t);
  const r = createRegistry(),
    p = r.port;
  try {
    await writeFile(
      join(dir, "package.json"),
      JSON.stringify({
        name: "test",
        packageManager: "npm@11",
        dependencies: { react: "*", vite: "*" },
        scripts: { dev: "vite" },
      }),
    );
    const a = join(dir, "A.jsx"),
      b = join(dir, "B.jsx");
    await writeFile(a, "export default <a/>");
    await writeFile(b, "export default <b/>");
    const [{ id }] = ok(await p.discover(ok(await r.grant(dir))));
    ok(await p.selectWorkspace(id, "npm"));
    const rescan = async () => {
      ok(await p.rescan(id));
      return r.diagnostics(id);
    };
    const lease = r.lease(id),
      old = lease.resolve("A.jsx");
    lease.authored.length = 0;
    assert.equal(r.lease(id).authored.length, 2);
    assert.equal((await rescan()).reread, 0);
    assert.throws(() => lease.pathFor(old.file));
    const { mtime } = await stat(a);
    await writeFile(a, "export default <i/>");
    await utimes(a, mtime, mtime);
    assert.equal((await rescan()).reread, 1);
    assert.equal(
      r.lease(id).resolve("A.jsx").revision,
      hash("export default <i/>"),
    );
    await rename(b, join(dir, "C.jsx"));
    await writeFile(b, "export default <u/>");
    await rm(a);
    await rescan();
    assert.equal(r.lease(id).pathFor(old.file), undefined);
    assert.deepEqual(r.lease(id).authored.sort(), ["B.jsx", "C.jsx"]);
    let full = false;
    for (let i = 0; i < 16; i++) if ((await rescan()).reread === 2) full = true;
    assert.ok(full);
  } finally {
    await r.shutdown();
  }
});

test("JSX lookup checks exact source and site even with a reused revision", () => {
  const source = { file: "a.jsx", text: "<a/>", revision: hash("<a/>") };
  const site = marker(source, 0);
  const first = locate(source, site);
  assert.equal(locate({ ...source }, site), first);
  assert.throws(() => locate(source, randomUUID()));
  assert.equal(locate({ ...source, text: "<b/>" }, site).node.name.name, "b");
  assert.throws(() => locate({ ...source, text: " <b/>" }, site));
  for (let i = 0; i < 5; i++) {
    const other = { ...source, file: i + ".jsx" };
    locate(other, marker(other, 0));
  }
  assert.notEqual(locate(source, site), first);
});

test("warm receipt scans reject tampering, permission changes and replaced workspace roots", async (t) => {
  const dir = await folder(t),
    root = join(dir, "app"),
    state = join(dir, "state");
  await mkdir(root);
  const owner = {},
    log = () => journal(root, state, owner);
  const change = randomUUID(),
    original = "a",
    candidate = "b";
  const identity = { dev: "1", ino: "2", mode: 384, uid: 1, gid: 1 };
  const data = {
    version: 3,
    root: hash(root),
    workspace: rootKey(root),
    project: randomUUID(),
    file: randomUUID(),
    manifest: hash("m"),
    at: 1,
    path: "main.jsx",
    change,
    before: hash(original),
    after: hash(candidate),
    original,
    candidate,
    target: identity,
    stage: identity,
  };
  const raw = JSON.stringify({
    ...data,
    pid: process.pid,
    checksum: hash(JSON.stringify(data)),
  });
  const file = join(log().pending, "..", change + "-saved.json");
  await writeFile(file, raw, { mode: 0o600 });
  const scan = () => log().entries();
  assert.deepEqual(scan(), []);
  assert.deepEqual(scan(), []);
  await writeFile(file, raw.replace('"candidate":"b"', '"candidate":"c"'));
  assert.throws(scan, /RECOVERY_REQUIRED/);
  await writeFile(file, raw);
  if (process.platform !== "win32") {
    await chmod(file, 0o644);
    assert.throws(scan, /RECOVERY_REQUIRED/);
    await chmod(file, 0o600);
  }
  await rename(root, root + "-old");
  await mkdir(root);
  assert.throws(scan, /RECOVERY_REQUIRED/);
});
