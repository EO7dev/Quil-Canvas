import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  writeFile,
  symlink,
  rm,
  mkdir,
  readFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createMapper } from "../src/engine/mapping/index.ts";

async function setup(t) {
  const parent = await mkdtemp(join(tmpdir(), "quil-mapping-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const dir = join(parent, "app");
  await mkdir(dir);
  await writeFile(join(parent, "outside.tsx"), "<div/>");
  return dir;
}
test("source boundary rejects escapes, non-files, generated code and invalid input", async (t) => {
  const dir = await setup(t);
  await mkdir(join(dir, "dir.js"));
  await writeFile(join(dir, "bad.tsx"), Buffer.from([255]));
  const cases = [
    ["../outside.tsx", "OUTSIDE_ROOT"],
    [join(dir, "file.tsx"), "OUTSIDE_ROOT"],
    ["node_modules/pkg/index.js", "OUTSIDE_ROOT"],
    ["dist/app.js", "OUTSIDE_ROOT"],
    ["dir.js", "OUTSIDE_ROOT"],
    ["app.generated.js", "UNSUPPORTED"],
    ["style.module.css", "UNSUPPORTED"],
    ["bad.tsx", "UNSUPPORTED"],
    ["missing.tsx", "STALE_REVISION"],
  ];
  for (const [file, code] of cases) {
    const result = await createMapper(dir, [file]);
    assert.equal(result.ok, false, file);
    assert.equal(result.error.code, code, file);
    assert.ok(result.error.nextAction);
  }
  for (const wrong of [undefined, 42, [42], ["main.js", "main.js"]]) {
    assert.equal((await createMapper(dir, wrong)).error.code, "INVALID_INPUT");
  }
  assert.equal(
    (await createMapper(join(dir, "missing"), ["foo.js"])).error.code,
    "PROJECT_INVALID",
  );
  const empty = await createMapper(dir, []);
  assert.equal(empty.error.code, "INVALID_INPUT");
});
test("symlink swap cannot redirect a mapping to an external file", async (t) => {
  const dir = await setup(t);
  const file = join(dir, "view.tsx");
  await writeFile(file, "<div/>");
  const result = await createMapper(dir, ["view.tsx"]);
  assert.equal(result.ok, true);
  await rm(file);
  await symlink(join(dir, "../outside.tsx"), file);
  const swapped = await createMapper(dir, ["view.tsx"]);
  assert.equal(swapped.error.code, "OUTSIDE_ROOT");
  assert.throws(
    () => result.value.plugin.transform("<div/>", file.replaceAll("\\", "/")),
    /outside/,
  );
  assert.equal(await readFile(join(dir, "../outside.tsx"), "utf8"), "<div/>");
});
test("no site is fabricated for virtual modules, rewritten input or missing provenance", async (t) => {
  const dir = await setup(t);
  const file = join(dir, "view.tsx");
  await writeFile(file, "<div/>");
  const {
    value: { plugin },
  } = await createMapper(dir, ["view.tsx"]);
  assert.equal(plugin.apply, "serve");
  assert.equal(plugin.transform("<div/>", "virtual:generated"), undefined);
  assert.equal(
    plugin.transform("<div>other</div>", file.replaceAll("\\", "/")),
    undefined,
  );
});

test("bridge rejection and timeout yield actionable failures even if the page replies late", async () => {
  const { bridgeReply } = await import("../src/engine/runtime/bridge.ts");
  const { attempt } = await import("../src/engine/mapping/result.ts");
  const late = Promise.withResolvers();
  const result = await attempt("inspection", () =>
    bridgeReply(late.promise, 10),
  );
  assert.equal(result.error.code, "TIMEOUT");
  assert.equal(result.error.retryable, true);
  late.reject(new Error("late rejection"));
  const closed = await attempt("inspection", () =>
    bridgeReply(Promise.reject(new Error("closed"))),
  );
  assert.equal(closed.error.code, "BRIDGE_UNAVAILABLE");
  assert.ok(closed.error.nextAction);
});
