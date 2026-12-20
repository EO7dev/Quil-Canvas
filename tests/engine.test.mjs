import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import { edit, read } from "../src/engine/stylesheet.mjs";
import { resize } from "../src/engine/geometry.mjs";
const source = await readFile(
  new URL("../example/cards.css", import.meta.url),
  "utf8",
);
test("alignment touches only one declaration", () => {
  const css = edit(source, "operating", "justify-self", "end");
  assert.deepEqual(read(css, "reserve"), read(source, "reserve"));
  assert.equal(
    css,
    source.replace(/(#operating\s*\{[^}]*justify-self:\s*)\w+/, "$1end"),
  );
});
test("no movement or parent controls", () => {
  for (const prop of [
    "left",
    "right",
    "transform",
    "translate",
    "position",
    "order",
    "grid-column",
    "margin",
    "align-self",
    "display",
    "constructor",
  ]) {
    assert.throws(() => edit(source, "operating", prop, "0px"));
  }
  for (const v of ["stretch", "end; order:0", "auto"])
    assert.throws(() => edit(source, "operating", "justify-self", v));
});
test("invalid targets and styles fail closed", () => {
  for (const css of [
    source + source,
    source + "#new {}",
    source.replace("width:", "width: 300px;width:"),
    source.replace("width:", "position:"),
    source + '@import "bad";',
  ])
    assert.throws(() => read(css, "operating"));
  assert.throws(() => edit(source, "missing", "width", "314px"));
  for (const v of ["361px", "100%", "0px", "300px!important"])
    assert.throws(() => edit(source, "reserve", "width", v));
});
test("resizing respects zoom, edge direction and fixed tracks", () => {
  assert.equal(resize(260, 20, 0.5, "start"), 300);
  assert.equal(resize(260, 20, 0.5, "center"), 340);
  assert.equal(resize(260, 20, 0.5, "end"), 220);
  assert.equal(resize(260, 1000, 0.5, "start"), 360);
  assert.equal(resize(260, -1000, 0.5, "start"), 216);
  assert.throws(() => resize(260, 10, 0, "end"));
});
