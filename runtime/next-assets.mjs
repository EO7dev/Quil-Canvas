// Snapshot only public display assets. Never recursively copy a public folder.
import {
  constants,
  lstatSync,
  realpathSync,
  readdirSync,
  openSync,
  fstatSync,
  closeSync,
  readFileSync,
  mkdirSync,
  writeFileSync,
} from "node:fs";
import { join, dirname } from "node:path";
import { hash, safe } from "../src/engine/project/disk.ts";

export function nextAssets(root, destination, approved) {
  const entries = [];
  let bytes = 0,
    count = 0;
  function refuse() {
    throw Object.assign(
      Error("Public assets changed, linked, or exceed preview limits."),
      { code: "NEXT_CONFIG_UNSUPPORTED" },
    );
  }
  function walk(name, depth) {
    const path = join(root, name);
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (!stat && depth===0)return;
    if (
      !stat ||
      ++count > 4096 ||
      depth > 16 ||
      !safe(name) ||
      realpathSync(path) !== path
    )
      refuse();
    if (stat.isDirectory()) {
      for (const child of readdirSync(path).sort()) {
        if (!child.startsWith(".")) walk(name + "/" + child, depth + 1);
      }
      return;
    }
    if (!depth || !stat.isFile() || stat.nlink !== 1) refuse();
    if (!name.startsWith("public/") && !/\.(?:woff2?|ttf|otf|ico)$/i.test(name))return;
    if (!/\.(?:avif|png|webp|jpe?g|gif|ico|svg|woff2?|ttf|otf)$/i.test(name))
      return;
    if (stat.size > 16 * 1024 ** 2 || (bytes += stat.size) > 64 * 1024 ** 2)
      refuse();
    const fd = openSync(
      path,
      constants.O_RDONLY |
        (constants.O_NOFOLLOW ?? 0) |
        (constants.O_NONBLOCK ?? 0),
    );
    try {
      const matches = (s) =>
        s.isFile() &&
        s.nlink === 1 &&
        s.dev === stat.dev &&
        s.ino === stat.ino &&
        s.size === stat.size &&
        s.ctimeMs === stat.ctimeMs;
      if (!matches(fstatSync(fd))) refuse();
      const data = readFileSync(fd);
      if (
        !matches(lstatSync(path)) ||
        realpathSync(path) !== path ||
        data.length !== stat.size
      )
        refuse();
      const digest = hash(data);
      if (destination) {
        const expected = approved?.[entries.length];
        if (expected?.[0] !== name || expected[1] !== digest) refuse();
        const target = join(destination, name);
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, data, { flag: "wx" });
      }
      entries.push([name, digest]);
    } finally {
      closeSync(fd);
    }
  }
  for(const base of ["public","app","src","pages","fonts"])walk(base,0);
  if (destination && entries.length !== approved?.length) refuse();
  return entries;
}
