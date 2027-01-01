// The guarded writer briefly removes the public entry, then links the new
// inode before unlinking its staging name. A mirror poll is independent of
// the writer. Never read an alias or publish a partial revision.
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readFileSync,
  realpathSync,
} from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

function version(stat) {
  if (!stat.isFile() || stat.size > 4194304 || stat.nlink > 2)
    throw Error("Unsafe Next source");
  if (stat.nlink !== 1) return;
  return [stat.dev, stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs].join(":");
}
function sample(path, previous) {
  const before = lstatSync(path);
  if (realpathSync(path) !== path) throw Error("Unsafe Next source");
  const key = version(before);
  if (!key) return;
  if (key === previous) return { key };
  const fd = openSync(
    path,
    constants.O_RDONLY |
      (constants.O_NOFOLLOW ?? 0) |
      (constants.O_NONBLOCK ?? 0),
  );
  try {
    if (version(fstatSync(fd)) !== key) return;
    const bytes = readFileSync(fd);
    if (
      bytes.length !== before.size ||
      version(fstatSync(fd)) !== key ||
      version(lstatSync(path)) !== key ||
      realpathSync(path) !== path
    )
      return;
    return { key, text: bytes.toString("utf8") };
  } finally {
    closeSync(fd);
  }
}
export async function nextSource(path, previous, deadline) {
  for (;;) {
    try {
      const value = sample(path, previous);
      if (value) return value;
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    const remaining = deadline - performance.now();
    if (remaining <= 0) throw Error("Next source did not stabilize");
    await sleep(Math.min(25, remaining));
  }
}
