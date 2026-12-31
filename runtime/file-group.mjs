import * as fs from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
export function ensure(ok, msg) {
  if (!ok) throw Error(msg);
}
export function valid(path) {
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
      old
        ? stat?.isFile() &&
            stat.nlink === 1 &&
            fs.readFileSync(target).equals(old)
        : !stat,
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
export function commit(root, before, after, active, read) {
  ensure(active() && isDeepStrictEqual(read(root), before), "Stale source");
  const done = [];
  try {
    for (const p of new Set([...after.keys(), ...before.keys()])) {
      if (after.has(p) && before.get(p)?.equals(after.get(p))) continue;
      ensure(active(), "Session expired");
      replace(root, p, before.get(p), after.get(p));
      done.push(p);
    }
    ensure(
      active() && isDeepStrictEqual(read(root), after),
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
