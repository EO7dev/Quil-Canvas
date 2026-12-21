import { test } from "node:test";
import assert from "node:assert/strict";
import { projectModule, moduleIndex } from "../src/engine/runtime/modules.ts";
const unsupported = (e) =>
  e.fault?.code === "UNSUPPORTED" && !!e.fault.nextAction;
test("no guessing through composition cycles, global classes, collisions or missing exports", () => {
  for (const [css, json] of [
    [".a{composes:b}.b{composes:a}", { a: "A B", b: "B A" }],
    [":global(.a){padding:4px}", { a: "A" }],
    [".a{padding:6px}.b{padding:6px}", { a: "A", b: "A" }],
    [".a{padding:6px}", {}],
    ['.a{composes:b from "./x.module.css"}', { a: "A B" }],
  ]) {
    assert.throws(
      () => projectModule("m", new Map([["m", css]]), json),
      unsupported,
    );
  }
});
test("Lightning CSS and cross-module hash collisions require separate proof", () => {
  const sources = ["a", "b"].map((name) => ({
    file: name + ".module.css",
    text: ".card {padding: 8px}",
  }));
  const project = { sources, byPath: new Map(sources.map((s) => [s.file, s])) };
  const adapter = moduleIndex(project);
  adapter.configure({ css: { transformer: "lightningcss" } });
  assert.throws(adapter.snapshot, unsupported);
  const config = { css: { modules: {} } };
  const second = moduleIndex(project);
  second.configure(config);
  for (const { file } of sources)
    config.css.modules.getJSON(file, { card: "same" }, file);
  assert.throws(second.snapshot, unsupported);
});
