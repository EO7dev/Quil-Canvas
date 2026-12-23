import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import {
  closeSync,
  existsSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { hash, safe, authored } from "../src/engine/project/disk.ts";

export function reject(code) {
  throw Object.assign(Error(code), { reason: code });
}
function current(root, path) {
  if (!safe(path) || !authored.test(path)) reject("INVALID_PATH");
  const file = join(root, path),
    stat = lstatSync(file);
  if (
    !stat.isFile() ||
    stat.nlink !== 1 ||
    stat.size > 4194304 ||
    realpathSync(file) !== file
  )
    reject("OUTSIDE_ROOT");
  return { file, mode: stat.mode & 0o777, revision: hash(readFileSync(file)) };
}
function durable(file, data, mode = 0o600) {
  const fd = openSync(file, "wx", mode);
  try {
    writeFileSync(fd, data);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

function journal(root, state) {
  const dir = join(state, hash(root));
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (realpathSync(dir) !== dir) reject("INVALID_JOURNAL");
  const pending = join(dir, "pending.json");
  function settle(entry) {
    const revision = current(root, entry.path).revision;
    const outcome =
      revision === entry.before
        ? "unchanged"
        : revision === entry.after
          ? "saved"
          : null;
    // A process killed between staging and rename leaves a private candidate.
    // Reclaim only a complete, unmodified candidate belonging to this entry.
    const stage = join(
      dirname(join(root, entry.path)),
      ".quil-" + entry.change + ".tmp",
    );
    const st = lstatSync(stage, { throwIfNoEntry: false });
    if (st) {
      if (
        outcome === "saved" ||
        !st.isFile() ||
        st.nlink !== 1 ||
        st.size > 524288 ||
        realpathSync(stage) !== stage ||
        hash(readFileSync(stage)) !== entry.after
      )
        reject("RECOVERY_REQUIRED");
      unlinkSync(stage);
    }
    if (!outcome) reject("RECOVERY_REQUIRED");
    renameSync(pending, join(dir, entry.change + "-" + outcome + ".json"));
    return outcome;
  }
  return {
    pending,
    settle,
    recover() {
      if (!existsSync(pending)) return;
      const stat = lstatSync(pending);
      if (!stat.isFile() || stat.nlink !== 1 || stat.size > 32768)
        reject("RECOVERY_REQUIRED");
      let entry;
      try {
        entry = JSON.parse(readFileSync(pending, "utf8"));
      } catch {
        reject("RECOVERY_REQUIRED");
      }
      if (
        !entry ||
        typeof entry.change !== "string" ||
        !Number.isSafeInteger(entry.pid) ||
        entry.pid < 1 ||
        ![entry.before, entry.after].every(
          (value) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value),
        ) ||
        entry.before === entry.after
      )
        reject("RECOVERY_REQUIRED");
      if (!/^[0-9a-f-]{36}$/.test(entry.change) || entry.root !== hash(root))
        reject("RECOVERY_REQUIRED");
      try {
        process.kill(entry.pid, 0);
        reject("BUSY");
      } catch (e) {
        if (e.code !== "ESRCH") throw e;
      }
      const outcome = settle(entry);
      return { change: entry.change, outcome };
    },
  };
}

export function coordinator(
  registry,
  selected,
  {
    state = join(homedir(), ".quil", "transactions"),
    now = Date.now,
    checkpoint = () => {},
  } = {},
) {
  const held = new Map(),
    conflicts = [];
  function reset() {
    held.clear();
    conflicts.length = 0;
  }
  function lease() {
    const id = selected();
    if (!id) reject("SELECT_PROJECT");
    const l = registry.lease(id);
    if (!l.inputsCurrent()) reject("STALE_REVISION");
    return l;
  }
  async function refreshedLease() {
    const project = selected();
    try {
      return lease();
    } catch (error) {
      if (!project || (error.reason ?? error.fault?.code) !== "STALE_REVISION")
        throw error;
      const refreshed = await registry.port.rescan(project);
      if (!refreshed.ok) reject(refreshed.error.code);
      if (project !== selected()) reject("STALE_REVISION");
      return lease();
    }
  }
  function begin(path, revision) {
    const l = lease(),
      project = l.catalog.id;
    if (!l.authored.includes(path) || !safe(path) || !authored.test(path))
      reject("OUTSIDE_ROOT");
    const original = l.resolve(path);
    if (
      original.revision !== revision ||
      current(l.root, path).revision !== revision
    )
      reject("STALE_REVISION");
    for (const [key, item] of held) {
      if (item.expires <= now() || item.project !== project) held.delete(key);
      else if (item.path === path) reject("BUSY");
    }
    if (held.size >= 64) reject("BUSY");
    const item = {
      change: randomUUID(),
      project,
      path,
      revision,
      expires: now() + 300000,
    };
    held.set(item.change, {
      ...item,
      file: original.file,
      manifest: l.catalog.manifest,
    });
    return item;
  }
  async function submit(change, content, guard) {
    const item = held.get(change);
    held.delete(change);
    if (!item || item.project !== selected() || item.expires <= now())
      reject("STALE_CHANGE");
    try {
      if (
        typeof content !== "string" ||
        !content.isWellFormed() ||
        content.includes("\0") ||
        Buffer.byteLength(content) > 524288
      )
        reject("INVALID_PATCH");
      const after = hash(content);
      if (after === item.revision) reject("NO_CHANGE");
      const { path, project } = item;
      // A different coordinated write may have retired the index. Never rebase
      // the target. Recheck its original identity and revision after refresh.
      const l = await refreshedLease();
      const before = l.resolve(path);
      if (
        before.file !== item.file ||
        before.revision !== item.revision ||
        l.catalog.manifest !== item.manifest
      )
        reject("STALE_REVISION");
      // Studio visual edits supply an internal layout guard. Agent callers
      // cannot submit a function or obtain visual authorization. A failed
      // guard consumes the reservation before any journal or source write.
      if(guard)await guard();
      return await registry.trackWrite(project, () => {
        if (!l.inputsCurrent() || selected() !== project)
          reject("STALE_REVISION");
        const log = journal(l.root, state);
        if (existsSync(log.pending)) reject("RECOVERY_REQUIRED");
        const original = current(l.root, path);
        if (original.revision !== item.revision) reject("STALE_REVISION");
        const stage = join(dirname(original.file), ".quil-" + change + ".tmp");
        const entry = {
          root: hash(l.root),
          pid: process.pid,
          path,
          change,
          before: item.revision,
          after,
          at: now(),
        };
        durable(log.pending, JSON.stringify(entry));

        try {
          durable(stage, content, original.mode);

          checkpoint("staged");
          if (
            !l.inputsCurrent() ||
            current(l.root, path).revision !== item.revision ||
            realpathSync(stage) !== stage ||
            !lstatSync(stage).isFile() ||
            lstatSync(stage).nlink !== 1 ||
            hash(readFileSync(stage)) !== after
          )
            reject("STALE_REVISION");
          renameSync(stage, original.file);

          checkpoint("renamed");
          if (log.settle(entry) !== "saved") reject("RECOVERY_REQUIRED");
        } catch (error) {
          if (existsSync(log.pending)) {
            try {
              if (log.settle(entry) === "saved") reject("SAVED_RESPONSE_LOST");
            } catch (e) {
              reject(e.reason ?? "RECOVERY_REQUIRED");
            }
          }
          throw error;
        }
        return {
          state: "saved",
          path,
          receipt: {
            project,
            command: change,
            transaction: change,
            intent: "edit",
            before,
            after: { file: item.file, revision: after },
          },
          render: "unverified",
        };
      });
    } catch (e) {
      const reason = e.reason ?? e.fault?.code ?? "CHECK_DISK";
      conflicts.unshift({ change, path: item.path, reason });
      if (conflicts.length > 32) conflicts.pop();
      reject(reason);
    }
  }
  return {
    begin,
    submit,
    reset,
    lease,
    refreshedLease,
    cancel: (change) => held.delete(change),
    conflicts,
    recover: () => journal(lease().root, state).recover(),
  };
}
