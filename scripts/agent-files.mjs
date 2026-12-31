import * as fs from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import {commit as commitGroup,ensure,valid} from "../runtime/file-group.mjs";
import { createPatch } from "diff";
import { z } from "zod";
import { snapshot, digest } from "./visual-review.mjs";

export const route = z
  .string()
  .max(512)
  .regex(/^\/(?!\/)[^\\\s\x00-\x1f]*$/);
const selector = z.string().min(1).max(200);
export const state = z.strictObject({
  label: z.string().trim().min(1).max(64),
  route,
  steps: z
    .array(
      z.union([
        z.strictObject({ click: selector }),
        z.strictObject({ fill: selector, value: z.string().max(300) }),
      ]),
    )
    .max(8)
    .default([]),
  expect: selector.optional(),
});
const proposal = z.strictObject({
  name: z.string().trim().min(1).max(80),
  route,
  states: z.array(state).max(8).default([]),
  files: z
    .array(z.strictObject({ path: z.string(), content: z.string() }))
    .min(1)
    .max(24),
});
export {ensure};
export function commit(root,before,after,active){
  return commitGroup(root,before,after,active,snapshot)
}
export function changes(base, files) {
  let bytes = 0;
  const result = new Map(),
    known = new Set([...base.keys()].map((p) => p.toLowerCase()));
  for (const [p, b] of files) {
    if (base.get(p)?.equals(b)) continue;
    valid(p);
    ensure(base.has(p) || !known.has(p.toLowerCase()), "Ambiguous path");
    known.add(p.toLowerCase());
    ensure(
      !b.includes(0) &&
        Buffer.from(b.toString()).equals(b) &&
        (!base.has(p) ||
          Buffer.from(base.get(p).toString()).equals(base.get(p))),
      "Expected UTF-8 source",
    );
    bytes += b.length + (base.get(p)?.length || 0);
    result.set(p, b);
  }
  ensure(
    result.size &&
      result.size <= 24 &&
      bytes <= 512000 &&
      [...base.keys()].every((p) => files.has(p)),
    "Empty, deleted or oversized change set",
  );
  return result;
}
export function parse(raw, source) {
  ensure(
    typeof raw === "string" && Buffer.byteLength(raw) <= 200000,
    "Proposal size limit",
  );
  let value;
  try {
    value = proposal.parse(JSON.parse(raw));
  } catch {
    throw Error(
      "Invalid proposal. Check JSON, routes, files and state recipes.",
    );
  }
  const files = new Map(source),
    seen = new Set();
  for (const { path, content } of value.files) {
    valid(path);
    ensure(!seen.has(path), "Duplicate file");
    seen.add(path);
    files.set(path, Buffer.from(content));
  }
  ensure(
    new Set(value.states.map((x) => x.label)).size === value.states.length,
    "Duplicate state",
  );
  changes(source, files);
  return { ...value, files };
}
export function materialize(files) {
  const dir = fs.mkdtempSync(join(tmpdir(), "quil-agent-"));
  try {
    for (const [p, b] of files) {
      const target = join(dir, p);
      fs.mkdirSync(dirname(target), { recursive: true });
      fs.writeFileSync(target, b, { flag: "wx" });
    }
    return dir;
  } catch (e) {
    clean(dir);
    throw e;
  }
}
export const clean = (dir) =>
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
function combine(current, base, next, path) {
  ensure(current && base && current.length <= 512000, "Conflict in " + path);
  const dir = materialize(
    new Map([
      ["current", current],
      ["base", base],
      ["next", next],
    ]),
  );
  try {
    return execFileSync(
      "git",
      ["merge-file", "-p", "current", "base", "next"],
      { cwd: dir, timeout: 3000, maxBuffer: 512000 },
    );
  } catch {
    throw Error("Overlapping edits in " + path);
  } finally {
    clean(dir);
  }
}
export function plan(root, d) {
  const before = snapshot(root),
    after = new Map(before),
    files = [];
  for (const [path, next] of changes(d.base, d.files)) {
    const current = before.get(path),
      base = d.base.get(path);
    if (current?.equals(next)) continue;
    const merged = (base ? current?.equals(base) : !current)
      ? next
      : combine(current, base, next, path);
    after.set(path, merged);
    const diff = createPatch(
      path,
      current?.toString() ?? "",
      merged.toString(),
      "session",
      "draft",
      { timeout: 300, maxEditLength: 5000 },
    );
    ensure(diff, "Diff too complex");
    files.push({ path, diff });
  }
  changes(before, after);
  return {
    before,
    after,
    review: {
      id: d.id,
      token: [d.id, digest(before), digest(after), digest(d.files)].join("."),
      files,
    },
  };
}
