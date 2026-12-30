import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import postcss from "postcss";

const read = (path) => readFileSync(path, "utf8");
const theme = postcss.parse(read("src/theme.css"));
const tokens = new Map();
theme.walkDecls(/^--q-/, ({ prop, value }) => tokens.set(prop, value));

test("Studio styles use defined tokens and keep guest colors separate", () => {
  const styles = readdirSync("src/editor")
    .filter((name) => name.endsWith(".css"))
    .map((name) => "src/editor/" + name);
  for (const file of ["src/theme.css", "src/studio.css", ...styles]) {
    const source = read(file);
    for (const [, token] of source.matchAll(/var\((--[\w-]+)/g))
      assert.ok(tokens.has(token), file + " references " + token);
    assert.doesNotMatch(source, /\bInter\b|#275ef6|#2459ed/i);
    if (file.endsWith("theme.css")) continue;
    postcss.parse(source).walkDecls((decl) => {
      // Orbit's sample data and artwork have their own palette.
      if (
        file.endsWith("orbit.css") &&
        !decl.parent.selector.includes("data-tool")
      )
        return;
      assert.doesNotMatch(
        decl.value,
        /#[\da-f]{3,8}\b|\brgba?\(/i,
        file + " " + decl,
      );
    });
  }
});

function luminance(role) {
  let value = tokens.get("--q-" + role);
  const seen = new Set();
  while (value?.startsWith("var(")) {
    assert.ok(!seen.has(value), "circular token " + value);
    seen.add(value);
    value = tokens.get(value.slice(4, -1));
  }
  assert.match(value, /^#[\da-f]{6}$/i, role);
  return value
    .slice(1)
    .match(/../g)
    .reduce((sum, hex, i) => {
      const s = parseInt(hex, 16) / 255;
      const linear = s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      return sum + linear * [0.2126, 0.7152, 0.0722][i];
    }, 0);
}

test("Studio text, diff syntax and controls meet contrast thresholds", () => {
  assert.equal(tokens.get("--q-ultraviolet").toUpperCase(), "#A499FF");
  function check(ink, paper, minimum = 4.5) {
    const a = luminance(ink),
      b = luminance(paper);
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    assert.ok(ratio >= minimum, ink + " on " + paper + " = " + ratio);
  }
  for (const bg of ["surface", "field", "canvas", "selected", "hover"]) {
    for (const fg of ["text", "muted", "link"]) check(fg, bg);
    for (const fg of ["focus", "selection", "control"]) check(fg, bg, 3);
  }
  for (const bg of ["action", "action-hover"]) check("on-action", bg);
  for (const fg of ["on-inverse", "action", "syntax-light"])
    check(fg, "inverse");
  check("on-inverse", "selection");
  check("success", "surface");
  check("warning", "warning-bg");
  check("danger", "danger-bg");
  for (const bg of ["surface", "diff-add", "diff-remove"]) {
    for (const fg of [
      "text",
      "muted",
      "syntax-key",
      "syntax-string",
      "syntax-number",
    ])
      check(fg, bg);
  }
  for (const bg of ["word-add", "word-remove"]) check("text", bg);
});
