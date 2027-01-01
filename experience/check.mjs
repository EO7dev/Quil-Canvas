// Run from any directory. Restrict checks to this collection and its entry point.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = file => readFileSync(join(root, file), "utf8");
const files = ["AGENTS.md", ...readdirSync(join(root, "experience"), { recursive: true })
  .filter(name => name.endsWith(".md"))
  .map(name => "experience/" + name.replaceAll("\\", "/"))];
const index = read("experience/MEMORY.md");
const ids = new Set();
const edges = new Map();
let links = 0;
for (const file of files) {
  const body = read(file);
  assert(!/chatgpt\.com\/|libfile_|\/workspace\/scratch\//i.test(body), file);
  const targets = [];
  for (const [, href] of body.matchAll(/\]\(([^)]+)\)/g)) {
    if (/^https:\/\//.test(href)) continue;
    const target = resolve(root, dirname(file), href.split("#")[0]);
    const path = relative(root, target).replaceAll("\\", "/");
    assert(!path.startsWith("..") && statSync(target, { throwIfNoEntry: false })?.isFile(),
      file + " has missing target " + href);
    targets.push(path);
    links++;
  }
  edges.set(file, targets);
  if (!file.startsWith("experience/experiences/")) continue;
  const id = file.split("/").pop().match(/^(E\d{3})-/)?.[1];
  assert(id && !ids.has(id) && body.startsWith("# " + id + " "), file);
  ids.add(id);
  assert(index.includes("](" + file.slice("experience/".length) + ")"), file);
  assert(body.includes("Retrieval cues") && body.includes("## Evidence"), file);
  assert(/\*\*(Observed|Verified|Inferred|Unresolved|Superseded)\*\*/.test(body), file);
  assert(targets.some(t => t !== file && t.startsWith("experience/experiences/")), file);
  assert(body.includes("https://github.com/EO7dev/Quil-Canvas/"), file);
}
const reachable = new Set(["experience/README.md"]);
for (const file of reachable) {
  for (const target of edges.get(file) ?? []) reachable.add(target);
}
for (const file of files.slice(1)) assert(reachable.has(file), "Unreachable " + file);
assert(ids.size >= 30);
console.log(ids.size, "accounts,", links, "local links checked across", files.length, "Markdown files");
