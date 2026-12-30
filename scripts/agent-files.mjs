import * as fs from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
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
export function ensure(ok, msg) {
  if (!ok) throw Error(msg);
}
function valid(path) {
  ensure(
    path.length <= 240 &&
      path
        .split("/")
        .every(
          (p) =>
            /^[a-zA-Z0-9_@()[\]-][a-zA-Z0-9_@.()[\]-]*$/.test(p) &&
            !p.endsWith(".") &&
            !/^(node_modules|dist|build|coverage|scripts|\.git|con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(
              p,
            ),
        ) &&
      /\.(?:[jt]sx?|css)$/.test(path) &&
      !/(^|\/)(?:[^/]*\.config|middleware|instrumentation|proxy|server)\./i.test(
        path,
      ),
    "Unsupported source path",
  );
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
function replace(root, p, old, next) {
  valid(p);
  let dir = root;
  for (const component of p.split("/").slice(0, -1)) {
    dir = join(dir, component);
    if (!fs.lstatSync(dir, { throwIfNoEntry: false })) fs.mkdirSync(dir);
    ensure(
      fs.lstatSync(dir).isDirectory() && fs.realpathSync(dir) === dir,
      "Unsafe directory",
    );
  }
  const target = join(root, p),
    temp = join(dir, ".quil-" + randomUUID());
  const check = () => {
    const stat = fs.lstatSync(target, { throwIfNoEntry: false });
    ensure(
      old ? stat?.isFile() && fs.readFileSync(target).equals(old) : !stat,
      "Source changed during merge",
    );
    return stat?.mode;
  };
  const mode = check();
  if (!next) return fs.unlinkSync(target);
  try {
    fs.writeFileSync(temp, next, { flag: "wx", mode });
    check();
    if (old) fs.renameSync(temp, target);
    else fs.linkSync(temp, target);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}
export function commit(root, before, after, active) {
  ensure(active() && digest(snapshot(root)) === digest(before), "Stale source");
  const done = [];
  try {
    for (const p of new Set([...after.keys(), ...before.keys()])) {
      if (after.has(p) && before.get(p)?.equals(after.get(p))) continue;
      ensure(active(), "Session expired");
      replace(root, p, before.get(p), after.get(p));
      done.push(p);
    }
    ensure(
      active() && digest(snapshot(root)) === digest(after),
      "Concurrent source change",
    );
  } catch (e) {
    let failed = false;
    for (const p of done.reverse())
      try {
        replace(root, p, after.get(p), before.get(p));
      } catch {
        failed = true;
      }
    ensure(
      !failed,
      "Rollback conflict. Inspect the session files before continuing.",
    );
    throw e;
  }
}
