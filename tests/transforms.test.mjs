import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { decode, encode } from "@jridgewell/sourcemap-codec";
import MagicString from "magic-string";
import { verifySteps } from "../src/engine/runtime/trace.ts";
import { createMapper } from "../src/engine/mapping/index.ts";

const id = "/app/view.jsx";
const element = "<p>Title</p>";
const text = "const view = " + element;
const source = { text, file: "view.jsx" };
const span = { start: 13, end: 25 };
function makeStep(before, name) {
  const s = new MagicString(before);
  s.prepend("// " + name + "\n");
  const map = JSON.parse(
    s.generateMap({ hires: true, includeContent: true, source: id }).toString(),
  );
  return { before, after: s.toString(), map, name };
}
function trace(a, b) {
  return verifySteps(source, id, [a, b], b.after)(span);
}

test("require exact sources, columns and unambiguous ranges at every step", () => {
  const a = makeStep(text, "one"),
    b = makeStep(a.after, "two");
  assert.deepEqual(trace(a, b), [
    span,
    { start: 20, end: 32 },
    { start: 27, end: 39 },
  ]);
  for (const [change, reason] of [
    [{ sources: ["../app/view.jsx"] }, /identity/],
    [{ sources: ["https://example.com/view.jsx"] }, /identity/],
    [{ sourceRoot: "../outside" }, /identity/],
    [{ sourcesContent: ["old"] }, /stale/],
    [{ mappings: "^^^" }, /invalid map/],
    [{ mappings: "" }, /invalid map/],
    [{ sources: [id, id] }, /identity/],
  ]) {
    assert.throws(
      () => trace(a, { ...b, map: { ...b.map, ...change } }),
      reason,
    );
  }
  assert.throws(() => trace({ ...a, map: null }, b), /missing map/);
  assert.throws(() => trace(a, { ...b, before: "untracked" }), /unrecorded/);
  assert.throws(() => trace(a, { ...b, map: "{" }), SyntaxError);
  for (const replacement of [[15], [15, 0, 1, 14], [15, 0, 1, 40]]) {
    const decoded = decode(b.map.mappings);
    decoded[2][15] = replacement;
    assert.throws(
      () => trace(a, { ...b, map: { ...b.map, mappings: encode(decoded) } }),
      /non-contiguous|duplicate mapping|invalid origin/,
    );
  }
  assert.throws(
    () => trace(a, { ...b, after: b.after + ";const copy=" + element }),
    /ambiguous/,
  );
  assert.throws(
    () => trace(a, { ...b, after: b.after.replace("Title", "Other") }),
    /changed JSX/,
  );
  assert.throws(
    () =>
      trace(a, {
        ...b,
        after: b.after.replace("const view = ", "// comment   "),
      }),
    /boundary mismatch/,
  );
});

test("a missing map needs an exact, reproducible banner manifest", () => {
  const a = makeStep(text, "one"),
    b = makeStep(a.after, "two");
  const manifest = { ...b, map: null, banner: "// two\n" };
  assert.deepEqual(trace(a, manifest), trace(a, b));
  assert.throws(
    () => trace(a, { ...manifest, banner: "// two!\n" }),
    /conflicting banner/,
  );
  assert.throws(
    () => trace(a, { ...manifest, after: b.after + " " }),
    /conflicting banner/,
  );
  const mappings = decode(b.map.mappings);
  mappings[2].pop();
  assert.throws(
    () =>
      trace(a, { ...manifest, map: { ...b.map, mappings: encode(mappings) } }),
    /non-contiguous/,
  );
});

test("a build input cannot grant source authority or leave an old generation usable", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "quil-env-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, "view.jsx");
  await writeFile(file, text);
  for (const name of ["vite.config.ts", "package-lock.json", "theme.css"]) {
    const dependency = join(dir, name);
    await writeFile(dependency, "original");
    const { value: m } = await createMapper(dir, ["view.jsx"], [name]);
    assert.equal(m.plugin.transform("original", dependency), undefined);
    assert.equal(m.plugin.transform(text, "virtual:view.jsx"), undefined);
    assert.equal(m.plugin.transform(text, file + "?raw"), undefined);
    await writeFile(dependency, "new");
    assert.throws(
      () => m.plugin.transform(text, file.replaceAll("\\", "/")),
      /dependency changed/,
    );
    await writeFile(dependency, "original");
    assert.throws(
      () => m.plugin.transform(text, file.replaceAll("\\", "/")),
      /dependency changed/,
    );
    m.close();
  }
  assert.equal(
    (await createMapper(dir, ["view.jsx"], ["../theme.css"])).error.code,
    "OUTSIDE_ROOT",
  );
});

test("an identical hot replacement or changed plugin order invalidates old traces", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "quil-build-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, "view.jsx").replaceAll("\\", "/");
  await writeFile(path, text);
  for (const change of ["plugins", "hot"]) {
    const { value: mapper } = await createMapper(dir, ["view.jsx"]);
    const config = {
      plugins: [{ name: "jsx" }, { name: "trace" }],
      resolve: { alias: [] },
      css: {},
    };
    mapper.plugin.configResolved(config);
    mapper.plugin.transform(text, path);
    assert.ok(mapper.traceFor("view.jsx").generation);
    if (change === "hot") mapper.plugin.handleHotUpdate({ file: path });
    else config.plugins.reverse();
    assert.throws(() => mapper.traceFor("view.jsx"), /dependency changed/);
    mapper.close();
  }
});
